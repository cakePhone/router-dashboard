import type {
	CloudAccountStatus,
	CloudBindStatus,
	CloudBootstrap,
	Device,
	DhcpConfiguration,
	DhcpLease,
	DhcpReservation,
	FirewallSettings,
	FirmwareInfo,
	GuestWifiConfiguration,
	Ipv6WanStatus,
	LanStatus,
	LteSettings,
	LteStatus,
	Result,
	RouterSnapshot,
	ServingCell,
	SmsMessage,
	SystemStats,
	WanStatus,
	WifiBand,
	WifiConfiguration,
} from '../../types';
import { getRouterConfig, type RouterConfig } from '../config';
import {
	ACT,
	actErrorCode,
	buildActBody,
	parseActResponse,
	recordsOf,
	type Act,
	type ActResponse,
} from './act';
import { MercusysApi, type DeviceTrafficStat, type SmsOperationTarget } from './api';
import { CapabilityGate } from './capability-gate';
import {
	aesDecrypt,
	aesEncrypt,
	createSessionKeys,
	loginSignature,
	md5Hex,
	requestSignature,
	type SessionKeys,
} from './crypto';
import {
	RouterAuthError,
	RouterConfigError,
	RouterError,
	RouterNetworkError,
	RouterProtocolError,
	RouterTimeoutError,
	toApiError,
} from './errors';
import {
	getMockCloudStatus,
	getMockDhcpConfiguration,
	getMockFirewallSettings,
	getMockIpv4,
	getMockLeases,
	getMockLteSettings,
	getMockReservations,
	getMockSms,
	getMockSnapshot,
	getMockWifiConfiguration,
	mockDeleteReservation,
	mockDeleteSms,
	mockMarkSmsRead,
	mockReboot,
	mockSaveReservation,
	mockSendSms,
	mockSendUssd,
	mockSetDhcpConfiguration,
	mockSetFirewallSettings,
	mockSetLteSettings,
	mockSetReservationEnabled,
	mockSetWifi,
	mockSetWifiConfiguration,
	resetMockState,
} from './mock';
import {
	WIFI_TARGETS,
	looksLikeHtml,
	normalizeMac,
	parseAuthTimes,
	parseParm,
	parseRet,
	validatePhoneNumber,
	validateSmsMessage,
} from './protocol';

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:90.0) Gecko/20100101 Firefox/90.0';

interface RouterSession {
	keys: SessionKeys;
	hash: string;
	nn: string;
	ee: string;
	seq: number;
	cookie: string;
	token: string;
	authorizedAt: number;
}

interface StatusBundle {
	wan: WanStatus;
	lan: LanStatus;
	wifi: WifiBand[];
	devices: Device[];
	system: SystemStats;
}

export type RouterFetchInit = RequestInit & { tls?: { rejectUnauthorized?: boolean } };
export type RouterFetch = (input: string, init?: RouterFetchInit) => Promise<Response>;

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function defaultLte(): LteStatus {
	return {
		enabled: false,
		connected: false,
		networkType: '0',
		networkTypeLabel: 'No Service',
		signalLevel: 0,
		isp: '',
		simStatus: '0',
		simStatusLabel: 'No SIM card detected or SIM card error',
		roaming: false,
		unreadSms: 0,
	};
}

export class RouterClient {
	private readonly config: RouterConfig;
	private readonly fetchImpl: RouterFetch;
	private readonly api: MercusysApi;
	private readonly priorityApi: MercusysApi;
	private session: RouterSession | null = null;
	private loginPromise: Promise<void> | null = null;
	private queueActive = false;
	private readonly priorityQueue: Array<() => void> = [];
	private readonly normalQueue: Array<() => void> = [];
	private snapshotCache: { at: number; snapshot: RouterSnapshot } | null = null;
	private snapshotPromise: Promise<RouterSnapshot> | null = null;
	private authFailure: { at: number; error: RouterError } | null = null;
	private capabilities = new CapabilityGate();
	private slowCache: {
		at: number;
		expiresAt: number;
		firmware?: FirmwareInfo;
		ipv6?: Ipv6WanStatus | null;
		servingCell?: ServingCell | null;
		ethernetPorts?: number;
	} | null = null;
	private deviceStatsCache: { at: number; stats: DeviceTrafficStat[] } | null = null;
	private smsCache: { at: number; messages: SmsMessage[] } | null = null;

	constructor(
		config: RouterConfig = getRouterConfig(),
		fetchImpl: RouterFetch = fetch as RouterFetch,
	) {
		this.config = config;
		this.fetchImpl = fetchImpl;
		this.api = new MercusysApi({ act: (acts) => this.act(acts) });
		this.priorityApi = new MercusysApi({ act: (acts) => this.act(acts, true) });
	}

	get mode(): RouterConfig['mode'] {
		return this.config.mode;
	}

	get routerHost(): string {
		try {
			return new URL(this.config.host).host;
		} catch {
			return this.config.host;
		}
	}

	/**
	 * Execute a raw act batch for feature modules that own their endpoint
	 * payloads. Mock callers must return demo data without calling this.
	 */
	async actBatch(acts: Act[]): Promise<ActResponse> {
		if (this.isMock()) {
			throw new RouterError('This feature requires a live router connection.', 'unsupported');
		}
		return this.act(acts);
	}

	private assertLive(): void {
		if (this.config.mode === 'unconfigured') throw new RouterConfigError();
	}

	private isMock(): boolean {
		return this.config.mode === 'mock';
	}

	private captureCookies(response: Response): void {
		const headerBag = response.headers as Headers & { getSetCookie?: () => string[] };
		let setCookies = typeof headerBag.getSetCookie === 'function' ? headerBag.getSetCookie() : [];
		if (!setCookies.length) {
			const header = response.headers.get('set-cookie');
			if (header) setCookies = [header];
		}
		if (!setCookies.length) return;

		const pairs = setCookies
			.map((cookie) => cookie.split(';')[0])
			.filter((pair) => !pair.endsWith('=deleted'));

		if (!this.session) return;
		this.session.cookie = pairs.join('; ');
	}

	private async request(path: string, init: RequestInit = {}): Promise<Response> {
		const headers = new Headers(init.headers);
		headers.set('Referer', `${this.config.host}/`);
		headers.set('User-Agent', USER_AGENT);
		headers.set('Accept', '*/*');
		if (this.session?.cookie) headers.set('Cookie', this.session.cookie);
		if (this.session?.token) headers.set('TokenID', this.session.token);

		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);

		try {
			const response = await this.fetchImpl(`${this.config.host}/${path}`, {
				...init,
				headers,
				signal: controller.signal,
				tls: { rejectUnauthorized: this.config.verifyTls },
			});
			this.captureCookies(response);
			return response;
		} catch (error) {
			if (error instanceof RouterError) throw error;
			if (controller.signal.aborted) {
				throw new RouterTimeoutError(undefined, { cause: error });
			}
			throw new RouterNetworkError(undefined, { cause: error });
		} finally {
			clearTimeout(timer);
		}
	}

	private async postCgi(path: string, body?: BodyInit, headers?: HeadersInit): Promise<Response> {
		let lastError: unknown;

		for (let attempt = 0; attempt < 3; attempt += 1) {
			const response = await this.request(path, { method: 'POST', body, headers });

			if (response.status === 500 || response.status === 406) {
				lastError = new RouterProtocolError(`The router returned HTTP ${response.status}.`, {
					ret: response.status,
				});
				await sleep(100);
				continue;
			}

			if (response.status === 403) {
				throw new RouterAuthError('The router rejected the request (403).', { ret: 403 });
			}

			if (response.status !== 200) {
				throw new RouterProtocolError(`The router returned HTTP ${response.status}.`, {
					ret: response.status,
				});
			}

			return response;
		}

		throw lastError instanceof Error
			? lastError
			: new RouterProtocolError('The router kept returning server errors.');
	}

	private async getParm(): Promise<{ nn: string; ee: string; seq: number }> {
		const response = await this.postCgi('cgi/getParm');
		const text = await response.text();
		const parm = parseParm(text);

		if (!parm || !Number.isFinite(parm.seq)) {
			throw new RouterProtocolError('Could not read the router RSA parameters.');
		}

		return parm;
	}

	private async login(): Promise<void> {
		const parm = await this.getParm();
		const keys = createSessionKeys();
		const hash = md5Hex(this.config.username + this.config.password);

		this.session = {
			keys,
			hash,
			nn: parm.nn,
			ee: parm.ee,
			seq: parm.seq,
			cookie: '',
			token: '',
			authorizedAt: 0,
		};

		const data = aesEncrypt(keys, `${this.config.username}\n${this.config.password}`);
		const sign = loginSignature(keys, hash, parm.seq, data.length, parm.nn, parm.ee);
		const params = new URLSearchParams({
			data,
			sign,
			Action: '1',
			LoginStatus: '0',
			isMobile: '0',
			_: String(Date.now()),
		});

		const response = await this.postCgi(`cgi/login?${params.toString()}`);
		const text = await response.text();
		const ret = parseRet(text);

		if (ret === 0) return;

		if (ret === 71233) {
			throw new RouterAuthError('The router rejected the password.', {
				ret,
				details: parseAuthTimes(text),
			});
		}

		if (ret === 71234) {
			throw new RouterProtocolError('The router rejected the login request as malformed (71234).', {
				ret,
			});
		}

		throw new RouterAuthError('The router rejected the login.', { ret });
	}

	private async fetchToken(): Promise<void> {
		const response = await this.request(`?_=${Date.now()}`);
		if (response.status !== 200) {
			throw new RouterAuthError('The router did not return the authenticated shell.', {
				ret: response.status,
			});
		}

		const html = await response.text();
		const token = html.match(/var token="([^"]+)"/)?.[1];

		if (!token || !this.session) {
			throw new RouterAuthError('The router did not return a session token.');
		}

		this.session.token = token;
		this.session.authorizedAt = Date.now();
	}

	private async authorize(force = false): Promise<void> {
		if (this.isMock()) return;
		this.assertLive();

		if (
			!force &&
			this.session?.token &&
			Date.now() - this.session.authorizedAt < this.config.sessionTtlMs
		) {
			return;
		}

		// Do not burn the router's login-attempt budget on every polling cycle.
		// A wrong password is cached for the router's lockout window.
		if (!force && this.authFailure && Date.now() - this.authFailure.at < 120_000) {
			throw this.authFailure.error;
		}

		if (this.loginPromise) return this.loginPromise;

		this.loginPromise = (async () => {
			this.session = null;
			try {
				await this.login();
				await this.fetchToken();
				this.authFailure = null;
			} catch (error) {
				this.session = null;
				if (error instanceof RouterAuthError && error.ret === 71233) {
					this.authFailure = { at: Date.now(), error };
				}
				throw error;
			}
		})().finally(() => {
			this.loginPromise = null;
		});

		return this.loginPromise;
	}

	private enqueue<T>(task: () => Promise<T>, priority = false): Promise<T> {
		return new Promise<T>((resolve, reject) => {
			const start = () => {
				this.queueActive = true;
				let result: Promise<T>;
				try {
					result = Promise.resolve(task());
				} catch (error) {
					result = Promise.reject(error);
				}
				result
					.then(
						(value) => resolve(value),
						(error) => reject(error),
					)
					.finally(() => {
						this.queueActive = false;
						this.drainQueue();
					});
			};
			(priority ? this.priorityQueue : this.normalQueue).push(start);
			this.drainQueue();
		});
	}

	private drainQueue(): void {
		if (this.queueActive) return;
		const next = this.priorityQueue.shift() ?? this.normalQueue.shift();
		if (next) next();
	}

	private act(acts: Act[], priority = false): Promise<ActResponse> {
		return this.enqueue(() => this.actInternal(acts), priority);
	}

	private async actInternal(acts: Act[], retried = false): Promise<ActResponse> {
		await this.authorize();
		const session = this.session;
		if (!session) throw new RouterAuthError('No router session is available.');

		const payload = buildActBody(acts);
		const data = aesEncrypt(session.keys, payload);
		const sign = requestSignature(session.hash, session.seq, data.length, session.nn, session.ee);

		let response: Response;
		try {
			response = await this.postCgi('cgi_gdpr', `sign=${sign}\r\ndata=${data}\r\n`, {
				'Content-Type': 'application/x-www-form-urlencoded',
			});
		} catch (error) {
			if (error instanceof RouterAuthError && !retried) {
				this.session = null;
				await this.authorize(true);
				return this.actInternal(acts, true);
			}
			throw error;
		}

		const text = await response.text();

		if (looksLikeHtml(text)) {
			if (!retried) {
				this.session = null;
				await this.authorize(true);
				return this.actInternal(acts, true);
			}
			throw new RouterAuthError('The router session expired.');
		}

		if (!text.trim()) return {};

		let decrypted: string;
		try {
			decrypted = aesDecrypt(session.keys, text);
		} catch (error) {
			throw new RouterProtocolError('Could not decrypt the router response.', { cause: error });
		}

		const ret = parseRet(decrypted);
		if (ret !== undefined && ret !== 0) {
			throw new RouterProtocolError('The router rejected the act request.', { ret });
		}
		const actError = actErrorCode(decrypted);
		if (actError !== undefined) {
			throw new RouterProtocolError(`The router rejected the act request (code ${actError}).`, {
				ret: actError,
			});
		}

		return parseActResponse(decrypted, { stacks: true });
	}

	async getFirmware(): Promise<FirmwareInfo> {
		if (this.isMock()) return getMockSnapshot(this.config.host).firmware;
		return this.api.getFirmware();
	}

	private async getStatus(): Promise<StatusBundle> {
		const bundle = await this.api.getStatusBundle();
		const devices = bundle.devices;
		let stats: DeviceTrafficStat[] | null = null;
		const now = Date.now();
		if (this.deviceStatsCache && now - this.deviceStatsCache.at < 15_000) {
			stats = this.deviceStatsCache.stats;
		} else if (this.capabilities.canAttempt('deviceStats')) {
			try {
				stats = await this.api.getDeviceTrafficStats();
				this.deviceStatsCache = { at: Date.now(), stats };
				this.capabilities.markSupported('deviceStats');
			} catch {
				this.capabilities.markUnsupported('deviceStats');
			}
		}

		if (stats) {
			const byMac = new Map(stats.map((stat) => [stat.mac, stat]));
			for (const device of devices) {
				const stat = byMac.get(normalizeMac(device.mac));
				if (!stat) continue;
				device.downSpeed = stat.rxSpeed;
				device.upSpeed = stat.txSpeed;
				device.trafficUsage = stat.totalBytes;
			}
		}

		return { ...bundle, devices, system: {} };
	}

	async getIpv4Status(): Promise<{ wan: WanStatus; lan: LanStatus }> {
		if (this.isMock()) return getMockIpv4();
		return this.api.getIpv4Status();
	}

	async getIpv6Status(): Promise<Ipv6WanStatus | null> {
		if (this.isMock()) return getMockSnapshot(this.config.host).ipv6 ?? null;
		if (!this.capabilities.canAttempt('ipv6')) return null;
		try {
			const ipv6 = await this.api.getIpv6Status();
			this.capabilities.markSupported('ipv6');
			return ipv6;
		} catch {
			this.capabilities.markUnsupported('ipv6');
			return null;
		}
	}

	async getDhcpLeases(): Promise<DhcpLease[]> {
		if (this.isMock()) return getMockLeases();
		return this.api.getDhcpLeases();
	}

	async getDhcpReservations(): Promise<DhcpReservation[]> {
		if (this.isMock()) return getMockReservations();
		return this.api.getDhcpReservations();
	}

	async getWifiConfiguration(): Promise<{
		host: WifiConfiguration;
		guest: GuestWifiConfiguration | null;
	}> {
		if (this.isMock()) return getMockWifiConfiguration();
		return this.api.getWifiConfiguration();
	}

	async setWifiConfiguration(input: {
		kind: 'host' | 'guest';
		enabled: boolean;
		ssid: string;
		password?: string;
		hideSsid: boolean;
		autoChannel?: boolean;
		channel?: number;
	}): Promise<void> {
		if (this.isMock()) {
			mockSetWifiConfiguration(input);
			this.invalidateSnapshot();
			return;
		}
		await this.api.setWifiConfiguration(input);
		this.invalidateSnapshot();
	}

	async getDhcpConfiguration(): Promise<DhcpConfiguration> {
		if (this.isMock()) return getMockDhcpConfiguration();
		return this.api.getDhcpConfiguration();
	}

	async setDhcpConfiguration(input: DhcpConfiguration): Promise<void> {
		if (this.isMock()) {
			mockSetDhcpConfiguration(input);
			this.invalidateSnapshot();
			return;
		}
		await this.api.setDhcpConfiguration(input);
		this.invalidateSnapshot();
	}

	async addDhcpReservation(input: { mac: string; ip: string; enabled: boolean }): Promise<void> {
		if (this.isMock()) {
			const mac = normalizeMac(input.mac);
			const reservations = getMockReservations();
			if (reservations.some((item) => normalizeMac(item.mac) === mac)) {
				throw new RouterError('A reservation for this MAC address already exists.', 'unsupported');
			}
			if (reservations.some((item) => item.ip === input.ip)) {
				throw new RouterError(
					`${input.ip} is already reserved for another MAC address.`,
					'unsupported',
				);
			}
			mockSaveReservation(undefined, input);
			this.invalidateSnapshot();
			return;
		}
		await this.api.addDhcpReservation(input);
		this.invalidateSnapshot();
	}

	async updateDhcpReservation(
		originalMac: string,
		input: { mac: string; ip: string; enabled: boolean },
	): Promise<void> {
		if (this.isMock()) {
			const mac = normalizeMac(input.mac);
			const original = normalizeMac(originalMac);
			const others = getMockReservations().filter((item) => normalizeMac(item.mac) !== original);
			if (mac !== original && others.some((item) => normalizeMac(item.mac) === mac)) {
				throw new RouterError('A reservation for this MAC address already exists.', 'unsupported');
			}
			if (others.some((item) => item.ip === input.ip)) {
				throw new RouterError(
					`${input.ip} is already reserved for another MAC address.`,
					'unsupported',
				);
			}
			mockSaveReservation(originalMac, input);
			this.invalidateSnapshot();
			return;
		}
		await this.api.updateDhcpReservation(originalMac, {
			mac: input.mac,
			ip: input.ip,
			enabled: input.enabled,
		});
		this.invalidateSnapshot();
	}

	async setDhcpReservationEnabled(mac: string, enabled: boolean): Promise<void> {
		if (this.isMock()) {
			mockSetReservationEnabled(mac, enabled);
			this.invalidateSnapshot();
			return;
		}
		await this.api.setDhcpReservationEnabled(mac, enabled);
		this.invalidateSnapshot();
	}

	async deleteDhcpReservation(mac: string): Promise<void> {
		if (this.isMock()) {
			mockDeleteReservation(mac);
			this.invalidateSnapshot();
			return;
		}
		await this.api.deleteDhcpReservation(mac);
		this.invalidateSnapshot();
	}

	async getLteSettings(): Promise<LteSettings> {
		if (this.isMock()) return getMockLteSettings();
		return this.api.getLteSettings();
	}

	async setLteSettings(patch: Partial<LteSettings>): Promise<void> {
		if (this.isMock()) {
			mockSetLteSettings(patch);
			this.invalidateSnapshot();
			return;
		}
		await this.api.setLteSettings(patch);
		this.invalidateSnapshot();
	}

	async getFirewallSettings(): Promise<FirewallSettings> {
		if (this.isMock()) return getMockFirewallSettings();
		return this.api.getFirewallSettings();
	}

	async setFirewallSettings(input: FirewallSettings): Promise<void> {
		if (this.isMock()) {
			mockSetFirewallSettings(input);
			this.invalidateSnapshot();
			return;
		}
		await this.api.setFirewallSettings(input);
		this.invalidateSnapshot();
	}

	async getCloudStatus(): Promise<CloudAccountStatus> {
		if (this.isMock()) return getMockCloudStatus();
		return this.api.getCloudStatus();
	}

	async getCloudBootstrap(): Promise<CloudBootstrap | null> {
		if (this.isMock()) return null;
		await this.authorize();
		const session = this.session;
		if (!session) throw new RouterAuthError('No router session is available.');
		const response = await this.request(`cgi/getTokenc?_=${Date.now()}`);
		if (response.status !== 200) {
			throw new RouterAuthError('The router did not provide a cloud token.', {
				ret: response.status,
			});
		}
		const raw = await response.text();
		let text = raw;
		try {
			text = aesDecrypt(session.keys, raw);
		} catch {
			// Some firmware versions return plaintext for this endpoint.
		}
		const token =
			text.match(/\bToken\s*=\s*["']([^"']+)["']/)?.[1] ??
			text.match(/\bToken\s*=\s*([^;\s]+)/)?.[1];
		const rawOrigin =
			text.match(/\bEwebURL\s*=\s*["']([^"']+)["']/)?.[1] ??
			text.match(/\bEwebURL\s*=\s*([^;\s]+)/)?.[1];
		if (!token || !rawOrigin || /[\s\r\n]/.test(token)) {
			throw new RouterProtocolError('The router cloud token response was incomplete.');
		}
		let cloudOrigin: string;
		try {
			const parsed = new URL(rawOrigin);
			if (parsed.protocol !== 'https:') throw new Error('insecure cloud origin');
			cloudOrigin = parsed.origin;
		} catch {
			throw new RouterProtocolError('The router returned an invalid cloud address.');
		}
		let model = this.slowCache?.firmware?.model;
		if (!model) {
			try {
				model = (await this.api.getFirmware()).model;
			} catch {
				model = 'MB115-4G';
			}
		}
		return {
			cloudOrigin,
			deviceToken: token,
			model: model || 'MB115-4G',
		};
	}

	async verifyCloudBind(email: string, token: string): Promise<CloudBindStatus> {
		if (this.isMock()) {
			throw new RouterError('Mercusys ID requires a live router connection.', 'unsupported');
		}
		await this.authorize();
		const session = this.session;
		if (!session) throw new RouterAuthError('No router session is available.');
		const data = aesEncrypt(session.keys, `${email}&${token}`);
		const sign = requestSignature(session.hash, session.seq, data.length, session.nn, session.ee);
		const response = await this.request(
			`cgi/getBindStatus?data=${encodeURIComponent(data)}&sign=${encodeURIComponent(sign)}`,
		);
		const text = await response.text();
		let payload: Record<string, unknown>;
		try {
			payload = JSON.parse(text) as Record<string, unknown>;
		} catch {
			throw new RouterProtocolError('The router returned an unexpected bind-status response.');
		}
		const ret = Number(payload.ret ?? 0);
		if (Number.isFinite(ret) && ret !== 0) {
			throw new RouterProtocolError(`The router rejected the bind-status request (code ${ret}).`, {
				ret,
			});
		}
		return {
			bindStatus: Number(payload.BindStatus ?? 0),
			role: Number(payload.Role ?? 0),
			ret: Number.isFinite(ret) ? ret : 0,
		};
	}

	async bindCloudAccount(email: string, token: string): Promise<void> {
		if (this.isMock()) {
			throw new RouterError('Mercusys ID requires a live router connection.', 'unsupported');
		}
		if (!this.config.username || !this.config.password) {
			throw new RouterConfigError();
		}
		const parm = await this.getParm();
		const keys = createSessionKeys();
		const hash = md5Hex(this.config.username + this.config.password);
		const data = aesEncrypt(
			keys,
			`${this.config.username}\n${this.config.password}\n${email}\n${token}`,
		);
		const sign = loginSignature(keys, hash, parm.seq, data.length, parm.nn, parm.ee);
		const params = new URLSearchParams({
			data,
			sign,
			Action: '4',
			LoginStatus: '0',
			isMobile: '0',
			_: String(Date.now()),
		});
		const response = await this.fetchImpl(`${this.config.host}/cgi/login?${params}`, {
			method: 'POST',
			headers: {
				Referer: `${this.config.host}/`,
				'User-Agent': USER_AGENT,
				Accept: '*/*',
			},
			tls: { rejectUnauthorized: this.config.verifyTls },
		});
		const text = await response.text();
		const ret = parseRet(text);
		if (ret !== 0) {
			if (ret === 71233) {
				throw new RouterAuthError('The router rejected the local admin password while binding.', {
					ret,
					details: parseAuthTimes(text),
				});
			}
			throw new RouterProtocolError('The router rejected Mercusys ID binding.', {
				ret: ret ?? response.status,
			});
		}
		this.session = null;
		this.clearCaches();
		this.authFailure = null;
		this.invalidateSnapshot();
	}

	async activateCloudLogin(email: string, token: string): Promise<void> {
		if (this.isMock()) {
			throw new RouterError('Mercusys ID requires a live router connection.', 'unsupported');
		}
		await this.authorize();
		const session = this.session;
		if (!session) throw new RouterAuthError('No router session is available.');
		const data = aesEncrypt(session.keys, `${email}\n${token}`);
		const sign = requestSignature(session.hash, session.seq, data.length, session.nn, session.ee);
		const response = await this.request(
			`cgi/login?Action=5&data=${encodeURIComponent(data)}&sign=${encodeURIComponent(sign)}&LoginStatus=0`,
		);
		const text = await response.text();
		const ret = parseRet(text);
		if (ret !== 0) {
			throw new RouterAuthError('The router rejected Mercusys ID login.', {
				ret: ret ?? response.status,
			});
		}
		try {
			await this.fetchToken();
		} catch {
			this.session = null;
		}
		this.invalidateSnapshot();
	}

	async unbindCloudAccount(): Promise<void> {
		if (this.isMock()) {
			throw new RouterError('Mercusys ID requires a live router connection.', 'unsupported');
		}
		const status = await this.getCloudStatus();
		const action = status.role === 1 ? 1 : status.role === 2 ? 6 : 1;
		await this.act([
			{
				type: ACT.SET,
				oid: 'CURRENT_USER_INFO',
				attrs: [`action=${action}`, 'status=0'],
			},
		]);
		for (let attempt = 0; attempt < 10; attempt += 1) {
			await sleep(1000);
			const response = await this.act([{ type: ACT.GET, oid: 'CURRENT_USER_INFO' }]);
			const slot = response['0'];
			const record = Array.isArray(slot) ? slot[0] : slot;
			const currentStatus = Number(record?.status ?? 0);
			const loginStatus = Number(record?.loginStatus ?? 0);
			if (currentStatus === 6 || currentStatus === 10) {
				this.session = null;
				this.clearCaches();
				this.invalidateSnapshot();
				return;
			}
			if (loginStatus >= 20_000) {
				throw new RouterError(`Mercusys ID unbind failed (code ${loginStatus}).`, 'unsupported');
			}
		}
		throw new RouterError('The router did not confirm Mercusys ID unbind in time.', 'timeout');
	}

	async getLteStatus(): Promise<LteStatus> {
		if (this.isMock()) return getMockSnapshot(this.config.host).lte;
		return this.api.getLteStatus();
	}

	async getServingCell(): Promise<ServingCell | null> {
		if (this.isMock()) return getMockSnapshot(this.config.host).servingCell ?? null;
		if (!this.capabilities.canAttempt('servingCell')) return null;

		let cell: ServingCell | null;
		try {
			cell = await this.api.getLteServingCell();
			this.capabilities.markSupported('servingCell');
		} catch {
			this.capabilities.markUnsupported('servingCell');
			return null;
		}
		if (!cell) return null;

		if (this.capabilities.canAttempt('cellIdentity')) {
			try {
				const lock = await this.api.getCellLockInfo();
				if (!lock.locked && lock.earfcn === cell.arfcn) {
					if (lock.pci !== undefined) cell.pci = lock.pci;
					if (lock.cellId !== undefined) cell.cellId = lock.cellId;
				}
				this.capabilities.markSupported('cellIdentity');
			} catch {
				this.capabilities.markUnsupported('cellIdentity');
			}
		}
		return cell;
	}

	async getSms(): Promise<SmsMessage[]> {
		if (this.isMock()) return getMockSms();
		return this.api.getSms();
	}

	async sendSms(phone: string, message: string): Promise<void> {
		let normalized: string;
		let body: string;
		try {
			normalized = validatePhoneNumber(phone);
			body = validateSmsMessage(message);
		} catch (error) {
			throw new RouterError(
				error instanceof Error ? error.message : 'Invalid SMS input.',
				'unsupported',
				{
					hint: 'Use digits and an optional leading + for the number, and 1-480 characters for the message.',
				},
			);
		}

		if (this.isMock()) {
			mockSendSms(phone, body);
			return;
		}

		await this.api.sendSms(normalized, body);
		this.invalidateSnapshot();
	}

	async markSmsRead(id: number, target?: SmsOperationTarget): Promise<void> {
		if (!Number.isInteger(id) || id < 1)
			throw new RouterError('Invalid message id.', 'unsupported');

		if (this.isMock()) {
			mockMarkSmsRead(id);
			return;
		}

		await this.api.markSmsRead(id, target);
		this.invalidateSnapshot();
	}

	async deleteSms(id: number, target?: SmsOperationTarget): Promise<void> {
		if (!Number.isInteger(id) || id < 1)
			throw new RouterError('Invalid message id.', 'unsupported');

		if (this.isMock()) {
			mockDeleteSms(id);
			return;
		}

		await this.api.deleteSms(id, target);
		this.invalidateSnapshot();
	}

	async sendUssd(command: string): Promise<string> {
		if (!command.trim() || command.length > 180) {
			throw new RouterError('Invalid USSD command.', 'unsupported', {
				hint: 'The command must be between 1 and 180 characters.',
			});
		}

		if (this.isMock()) return mockSendUssd(command);

		await this.api.startUssd(command);

		for (let attempt = 0; attempt < 15; attempt += 1) {
			await sleep(1000);
			const result = await this.api.pollUssd();
			if (result.ussdStatus === '1') return result.response;
			if (result.ussdStatus === '2') {
				throw new RouterError('The network rejected the USSD request.', 'unsupported');
			}
		}

		throw new RouterTimeoutError('The USSD response timed out.');
	}

	async setWifiEnabled(id: string, enabled: boolean): Promise<void> {
		if (!WIFI_TARGETS[id]) throw new RouterError('Unknown Wi-Fi band.', 'unsupported');

		if (this.isMock()) {
			mockSetWifi(id, enabled);
			return;
		}

		await this.api.setWifiEnabled(id, enabled);
		this.invalidateSnapshot();
	}

	async reboot(): Promise<void> {
		if (this.isMock()) {
			mockReboot();
			this.invalidateSnapshot();
			return;
		}

		await this.api.reboot();
		this.session = null;
		this.clearCaches();
		this.invalidateSnapshot();
	}

	resetSession(): void {
		this.capabilities.reset();
		if (this.isMock()) {
			resetMockState();
			this.invalidateSnapshot();
			return;
		}
		this.session = null;
		this.authFailure = null;
		this.clearCaches();
		this.invalidateSnapshot();
	}

	private invalidateSnapshot(): void {
		this.snapshotCache = null;
	}

	private clearCaches(): void {
		this.slowCache = null;
		this.deviceStatsCache = null;
		this.smsCache = null;
	}

	private async buildSnapshot(): Promise<RouterSnapshot> {
		const warnings: string[] = [];

		// Status is required and authorizes the session first. Running the other
		// queries only after it succeeds avoids a burst of login attempts when the
		// password is wrong.
		const status = await this.getStatus();

		const slowTtlMs = 60_000;
		const useSlowCache = this.slowCache && Date.now() < this.slowCache.expiresAt;
		const smsPromise: Promise<SmsMessage[]> = (() => {
			const now = Date.now();
			if (this.smsCache && now - this.smsCache.at < 30_000) {
				return Promise.resolve(this.smsCache.messages);
			}
			return this.getSms().then((messages) => {
				this.smsCache = { at: Date.now(), messages };
				return messages;
			});
		})();
		const [lteResult, smsResult] = await Promise.allSettled([this.getLteStatus(), smsPromise]);

		let firmwareInfo = this.slowCache?.firmware;
		let ipv6Info = this.slowCache?.ipv6;
		let servingCellInfo = this.slowCache?.servingCell;
		let ethernetPorts = this.slowCache?.ethernetPorts;

		if (!useSlowCache) {
			const [firmwareResult, ipv6Result, cellResult, portsResult] = await Promise.allSettled([
				this.getFirmware(),
				this.getIpv6Status(),
				this.getServingCell(),
				this.api.getEthernetPorts(),
			]);
			if (firmwareResult.status === 'fulfilled') firmwareInfo = firmwareResult.value;
			if (ipv6Result.status === 'fulfilled') ipv6Info = ipv6Result.value;
			if (cellResult.status === 'fulfilled') servingCellInfo = cellResult.value;
			if (portsResult.status === 'fulfilled') ethernetPorts = portsResult.value;
			const cachedAt = Date.now();
			let expiresAt = cachedAt + slowTtlMs;
			for (const capability of ['ipv6', 'servingCell']) {
				const remaining = this.capabilities.cooldownRemainingMs(capability);
				if (remaining > 0) expiresAt = Math.min(expiresAt, cachedAt + remaining);
			}
			this.slowCache = {
				at: cachedAt,
				expiresAt,
				firmware: firmwareInfo,
				ipv6: ipv6Info,
				servingCell: servingCellInfo,
				ethernetPorts,
			};
		}

		if (!firmwareInfo) warnings.push('Firmware information is unavailable.');
		if (lteResult.status === 'rejected') warnings.push('LTE status is unavailable.');
		if (smsResult.status === 'rejected') warnings.push('The SMS inbox is unavailable.');

		const messages = smsResult.status === 'fulfilled' ? smsResult.value : [];
		const unread = messages.filter((message) => message.unread).length;
		const lte = lteResult.status === 'fulfilled' ? lteResult.value : defaultLte();

		const firmware: FirmwareInfo = firmwareInfo
			? { ...firmwareInfo, ethernetPorts: ethernetPorts ?? firmwareInfo.ethernetPorts }
			: {
					hardwareVersion: '',
					model: 'Mercusys MB115-4G',
					softwareVersion: '',
					ethernetPorts,
				};

		return {
			mode: 'live',
			fetchedAt: new Date().toISOString(),
			routerHost: this.routerHost,
			firmware,
			wan: status.wan,
			lan: status.lan,
			lte: { ...lte, unreadSms: unread },
			ipv6: ipv6Info ?? undefined,
			servingCell: servingCellInfo,
			devices: status.devices,
			wifi: status.wifi,
			sms: { unread, latest: messages.slice(0, 3) },
			system: status.system,
			warnings,
		};
	}

	private applyCachedThroughput(lte: LteStatus): void {
		if (!this.snapshotCache) return;
		const cached = this.snapshotCache;
		this.snapshotCache = {
			// Keep the full-snapshot timestamp so cached context still expires
			// on its normal TTL even when throughput updates every second.
			at: cached.at,
			snapshot: {
				...cached.snapshot,
				fetchedAt: new Date().toISOString(),
				lte,
			},
		};
	}

	/** Lightweight single-act LTE status poll for 1s throughput samples. */
	async getThroughputSafe(): Promise<Result<LteStatus>> {
		try {
			if (this.isMock()) {
				const lte = getMockSnapshot(this.config.host).lte;
				this.applyCachedThroughput(lte);
				return { ok: true, data: lte };
			}
			this.assertLive();
			const lte = await this.priorityApi.getLteStatus();
			this.applyCachedThroughput(lte);
			return { ok: true, data: lte };
		} catch (error) {
			return { ok: false, error: toApiError(error) };
		}
	}

	/**
	 * Telemetry sample using a lightweight LTE poll and the latest cached
	 * snapshot context, avoiding a full multi-query snapshot every second.
	 */
	async getTelemetrySampleSafe(): Promise<Result<RouterSnapshot>> {
		try {
			if (this.isMock()) return { ok: true, data: getMockSnapshot(this.config.host) };
			const throughput = await this.getThroughputSafe();
			if (!throughput.ok) return { ok: false, error: throughput.error };
			if (this.snapshotCache) return { ok: true, data: this.snapshotCache.snapshot };

			// Record the first throughput sample without waiting for a slow full
			// snapshot. The timestamp 0 makes the next regular snapshot refresh
			// rebuild full context when a page or API asks for it.
			const lte = throughput.data;
			const snapshot: RouterSnapshot = {
				mode: 'live',
				fetchedAt: new Date().toISOString(),
				routerHost: this.routerHost,
				firmware: { hardwareVersion: '', model: 'Mercusys MB115-4G', softwareVersion: '' },
				wan: { connected: lte.connected, ipv4: '', dns: [] },
				lan: {},
				lte,
				devices: [],
				wifi: [],
				sms: { unread: lte.unreadSms ?? 0, latest: [] },
				system: {},
				warnings: ['Router details are still loading.'],
			};
			this.snapshotCache = { at: 0, snapshot };
			return { ok: true, data: snapshot };
		} catch (error) {
			return { ok: false, error: toApiError(error) };
		}
	}

	async getSnapshot(): Promise<RouterSnapshot> {
		if (this.isMock()) return getMockSnapshot(this.config.host);
		this.assertLive();

		if (this.snapshotCache && Date.now() - this.snapshotCache.at < this.config.snapshotTtlMs) {
			return this.snapshotCache.snapshot;
		}

		if (this.snapshotPromise) return this.snapshotPromise;

		this.snapshotPromise = this.buildSnapshot()
			.then((snapshot) => {
				this.snapshotCache = { at: Date.now(), snapshot };
				return snapshot;
			})
			.finally(() => {
				this.snapshotPromise = null;
			});

		return this.snapshotPromise;
	}

	async getSnapshotSafe(): Promise<Result<RouterSnapshot>> {
		try {
			return { ok: true, data: await this.getSnapshot() };
		} catch (error) {
			return { ok: false, error: toApiError(error) };
		}
	}

	/** Raw OID inventory exposed for capability checks and probes. */
	async readRawOid(
		oid: string,
		attrs?: string[],
		stack?: string,
	): Promise<Record<string, string>[]> {
		if (this.isMock()) return [];
		const response = await this.act([{ type: ACT.GET, oid, attrs, stack }]);
		const records = recordsOf(response, '0');
		return records.map((record) => ({ ...record }));
	}
}

const CLIENT_KEY = Symbol.for('router-dashboard.router-client');

type GlobalWithClient = typeof globalThis & { [CLIENT_KEY]?: RouterClient };

export function getRouterClient(): RouterClient {
	const globalState = globalThis as GlobalWithClient;
	if (!globalState[CLIENT_KEY]) {
		globalState[CLIENT_KEY] = new RouterClient(getRouterConfig());
	}
	return globalState[CLIENT_KEY];
}

export function resetRouterClient(): void {
	(globalThis as GlobalWithClient)[CLIENT_KEY] = undefined;
}
