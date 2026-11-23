import type {
	Device,
	DhcpLease,
	FirmwareInfo,
	LanStatus,
	LteStatus,
	Result,
	RouterSnapshot,
	SmsMessage,
	SystemStats,
	WanStatus,
	WifiBand,
} from '../../types';
import { getRouterConfig, type RouterConfig } from '../config';
import {
	ACT,
	attr,
	buildActBody,
	escapeActAttr,
	firstRecord,
	numberAttr,
	parseActResponse,
	recordsOf,
	unescapeActAttr,
	type Act,
	type ActResponse,
} from './act';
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
	getMockIpv4,
	getMockLeases,
	getMockSms,
	getMockSnapshot,
	mockDeleteSms,
	mockMarkSmsRead,
	mockReboot,
	mockSendSms,
	mockSendUssd,
	mockSetWifi,
	resetMockState,
} from './mock';

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:90.0) Gecko/20100101 Firefox/90.0';

const RET_OK = 0;
const RET_BAD_REQUEST = 71234;
const RET_WRONG_PASSWORD = 71233;

const NETWORK_TYPES: Record<string, string> = {
	'0': 'No Service',
	'1': 'GSM',
	'2': 'WCDMA',
	'3': '4G LTE',
	'4': 'TD-SCDMA',
	'5': 'CDMA 1x',
	'6': 'CDMA 1x Ev-Do',
	'7': '4G+ LTE',
	'8': '5G NR',
};

const SIM_STATUSES: Record<string, string> = {
	'0': 'No SIM card detected or SIM card error',
	'1': 'No SIM card detected',
	'2': 'SIM card error',
	'3': 'SIM card prepared',
	'4': 'SIM locked',
	'5': 'SIM unlocked. Authentication succeeded',
	'6': 'PIN locked',
	'7': 'SIM card locked permanently',
	'8': 'Suspension of transmission',
	'9': 'Unopened',
};

// The MB115 reports 4 for an established LTE link. The previous check for 1
// marked a live connection as offline.
const LTE_CONNECTED_STATUS = '4';

const WIFI_TARGETS: Record<string, { oid: string; stack: string }> = {
	'host-2g': { oid: 'LAN_WLAN', stack: '1,1,0,0,0,0' },
	'host-5g': { oid: 'LAN_WLAN', stack: '1,2,0,0,0,0' },
	'guest-2g': { oid: 'LAN_WLAN_MSSIDENTRY', stack: '1,1,1,0,0,0' },
	'guest-5g': { oid: 'LAN_WLAN_MSSIDENTRY', stack: '1,2,1,0,0,0' },
};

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

function normalizeMac(value: string | undefined): string {
	return (value ?? '').trim().replace(/-/g, ':').toUpperCase();
}

function mapConnection(value: string | undefined): Device['connection'] {
	switch (value) {
		case '0':
			return 'wired';
		case '1':
			return 'host-2g';
		case '2':
			return 'guest-2g';
		case '3':
			return 'host-5g';
		case '4':
			return 'guest-5g';
		default:
			return 'unknown';
	}
}

function bandFromValue(value: string | undefined): '2.4GHz' | '5GHz' {
	return value && value.includes('5') ? '5GHz' : '2.4GHz';
}

function parseRet(text: string): number | undefined {
	try {
		const json = JSON.parse(text) as { ret?: unknown };
		if (typeof json.ret === 'number') return json.ret;
	} catch {
		// fall through to the JS variable format
	}
	const match = text.match(/\$\.ret=(\d+)/);
	return match ? Number(match[1]) : undefined;
}

function parseAuthTimes(text: string): Record<string, number> {
	const details: Record<string, number> = {};
	const attempts = text.match(/currAuthTimes=(\d+)/);
	const forbid = text.match(/currForbidTime=(\d+)/);
	if (attempts) details.currAuthTimes = Number(attempts[1]);
	if (forbid) details.currForbidTime = Number(forbid[1]);
	return details;
}

function parseParm(text: string): { nn: string; ee: string; seq: number } | undefined {
	try {
		const json = JSON.parse(text) as {
			nn?: string;
			ee?: string;
			seq?: string | number;
			ret?: number;
		};
		if (
			json.nn &&
			json.ee &&
			json.seq !== undefined &&
			(json.ret === undefined || json.ret === RET_OK)
		) {
			return { nn: json.nn, ee: json.ee, seq: Number(json.seq) };
		}
	} catch {
		// fall through to the JS variable format
	}

	const nn = text.match(/var nn="([^"]+)"/)?.[1];
	const ee = text.match(/var ee="([^"]+)"/)?.[1];
	const seq = text.match(/var seq="([^"]+)"/)?.[1];
	if (nn && ee && seq) return { nn, ee, seq: Number(seq) };
	return undefined;
}

function looksLikeHtml(text: string): boolean {
	const start = text.trimStart();
	return start.startsWith('<') || /<html|<title>/i.test(start.slice(0, 300));
}

function normalizeDate(value: string | undefined): string {
	if (!value) return new Date().toISOString();
	const trimmed = value.trim();
	const iso = trimmed.includes('T') ? trimmed : trimmed.replace(' ', 'T');
	const date = new Date(iso);
	return Number.isNaN(date.getTime()) ? trimmed : date.toISOString();
}

function formatLeaseTime(value: string | undefined): string {
	if (!value || !/^\d+$/.test(value)) return 'Permanent';
	let seconds = Number(value);
	const days = Math.floor(seconds / 86_400);
	seconds %= 86_400;
	const hours = Math.floor(seconds / 3600);
	seconds %= 3600;
	const minutes = Math.floor(seconds / 60);
	if (days > 0) return `${days}d ${hours}h ${minutes}m`;
	if (hours > 0) return `${hours}h ${minutes}m`;
	return `${minutes}m`;
}

function defaultLte(): LteStatus {
	return {
		enabled: false,
		connected: false,
		networkType: '0',
		networkTypeLabel: NETWORK_TYPES['0'],
		signalLevel: 0,
		isp: '',
		simStatus: '0',
		simStatusLabel: SIM_STATUSES['0'],
		roaming: false,
		unreadSms: 0,
	};
}

export class RouterClient {
	private readonly config: RouterConfig;
	private readonly fetchImpl: RouterFetch;
	private session: RouterSession | null = null;
	private loginPromise: Promise<void> | null = null;
	private queue: Promise<void> = Promise.resolve();
	private snapshotCache: { at: number; snapshot: RouterSnapshot } | null = null;
	private snapshotPromise: Promise<RouterSnapshot> | null = null;
	private authFailure: { at: number; error: RouterError } | null = null;
	private statsSupported = true;
	private usageSupported = true;

	constructor(
		config: RouterConfig = getRouterConfig(),
		fetchImpl: RouterFetch = fetch as RouterFetch,
	) {
		this.config = config;
		this.fetchImpl = fetchImpl;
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

		if (ret === RET_OK) return;

		if (ret === RET_WRONG_PASSWORD) {
			throw new RouterAuthError('The router rejected the password.', {
				ret,
				details: parseAuthTimes(text),
			});
		}

		if (ret === RET_BAD_REQUEST) {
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
				if (error instanceof RouterAuthError && error.ret === RET_WRONG_PASSWORD) {
					this.authFailure = { at: Date.now(), error };
				}
				throw error;
			}
		})().finally(() => {
			this.loginPromise = null;
		});

		return this.loginPromise;
	}

	private enqueue<T>(task: () => Promise<T>): Promise<T> {
		const run = this.queue.then(task, task);
		this.queue = run.then(
			() => undefined,
			() => undefined,
		);
		return run;
	}

	private act(acts: Act[]): Promise<ActResponse> {
		return this.enqueue(() => this.actInternal(acts));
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
		if (ret !== undefined && ret !== RET_OK) {
			throw new RouterProtocolError('The router rejected the act request.', { ret });
		}

		return parseActResponse(decrypted);
	}

	async getFirmware(): Promise<FirmwareInfo> {
		if (this.isMock()) return getMockSnapshot(this.config.host).firmware;

		const response = await this.act([
			{
				type: ACT.GET,
				oid: 'IGD_DEV_INFO',
				attrs: ['hardwareVersion', 'modelName', 'softwareVersion'],
			},
		]);
		const record = firstRecord(response);
		if (!record) throw new RouterProtocolError('Firmware information was not reported.');

		return {
			hardwareVersion: attr(record, 'hardwareVersion'),
			model: attr(record, 'modelName', 'Mercusys MB115-4G'),
			softwareVersion: attr(record, 'softwareVersion'),
		};
	}

	private async getStatus(): Promise<StatusBundle> {
		const response = await this.act([
			{
				type: ACT.GS,
				oid: 'LAN_IP_INTF',
				attrs: ['X_TP_MACAddress', 'IPInterfaceIPAddress', 'IPInterfaceSubnetMask'],
			},
			{
				type: ACT.GS,
				oid: 'WAN_IP_CONN',
				attrs: [
					'enable',
					'MACAddress',
					'externalIPAddress',
					'defaultGateway',
					'name',
					'connectionStatus',
					'X_TP_IfName',
				],
			},
			{ type: ACT.GL, oid: 'LAN_WLAN', attrs: ['enable', 'X_TP_Band'] },
			{ type: ACT.GL, oid: 'LAN_WLAN_GUESTNET', attrs: ['enable', 'name'] },
			{
				type: ACT.GL,
				oid: 'LAN_HOST_ENTRY',
				attrs: ['IPAddress', 'MACAddress', 'hostName', 'X_TP_ConnType', 'active'],
			},
			{
				type: ACT.GS,
				oid: 'LAN_WLAN_ASSOC_DEV',
				attrs: ['associatedDeviceMACAddress', 'X_TP_TotalPacketsSent', 'X_TP_TotalPacketsReceived'],
			},
		]);

		const lanRecord = firstRecord(response, '0');
		const lan: LanStatus = {
			mac: normalizeMac(attr(lanRecord, 'X_TP_MACAddress')) || undefined,
			ipv4: attr(lanRecord, 'IPInterfaceIPAddress') || undefined,
			netmask: attr(lanRecord, 'IPInterfaceSubnetMask') || undefined,
		};

		const wanRecords = recordsOf(response, '1');
		const wanRecord = wanRecords.find((record) => attr(record, 'enable') === '1') ?? wanRecords[0];
		const wanIp = attr(wanRecord, 'externalIPAddress');
		const wan: WanStatus = {
			connected:
				attr(wanRecord, 'connectionStatus') === 'Connected' || (!!wanIp && wanIp !== '0.0.0.0'),
			ipv4: wanIp && wanIp !== '0.0.0.0' ? wanIp : undefined,
			gateway: attr(wanRecord, 'defaultGateway') || undefined,
			dns: [],
			mac: normalizeMac(attr(wanRecord, 'MACAddress')) || undefined,
			connectionType: attr(wanRecord, 'name') || undefined,
		};

		const wifi: WifiBand[] = [];
		const hostRecords = recordsOf(response, '2');
		hostRecords.forEach((record, index) => {
			const band = bandFromValue(attr(record, 'X_TP_Band')) ?? (index === 1 ? '5GHz' : '2.4GHz');
			wifi.push({
				id: band === '5GHz' ? 'host-5g' : 'host-2g',
				band,
				guest: false,
				enabled: attr(record, 'enable') === '1',
				clients: 0,
			});
		});

		const guestRecords = recordsOf(response, '3');
		guestRecords.forEach((record, index) => {
			const band: '2.4GHz' | '5GHz' = index === 1 ? '5GHz' : '2.4GHz';
			wifi.push({
				id: band === '5GHz' ? 'guest-5g' : 'guest-2g',
				band,
				guest: true,
				enabled: attr(record, 'enable') === '1',
				ssid: attr(record, 'name') || undefined,
				clients: 0,
			});
		});

		const devices = new Map<string, Device>();
		for (const record of recordsOf(response, '4')) {
			if (attr(record, 'active') !== '1') continue;
			const mac = normalizeMac(attr(record, 'MACAddress'));
			if (!mac) continue;
			devices.set(mac, {
				mac,
				ip: attr(record, 'IPAddress', '0.0.0.0'),
				hostname: attr(record, 'hostName'),
				connection: mapConnection(attr(record, 'X_TP_ConnType')),
				active: true,
			});
		}

		for (const record of recordsOf(response, '5')) {
			const mac = normalizeMac(attr(record, 'associatedDeviceMACAddress'));
			if (!mac) continue;
			const existing = devices.get(mac);
			if (existing) {
				existing.packetsSent = numberAttr(record, 'X_TP_TotalPacketsSent');
				existing.packetsReceived = numberAttr(record, 'X_TP_TotalPacketsReceived');
			} else {
				devices.set(mac, {
					mac,
					ip: '0.0.0.0',
					hostname: '',
					connection: 'host-2g',
					active: true,
					packetsSent: numberAttr(record, 'X_TP_TotalPacketsSent'),
					packetsReceived: numberAttr(record, 'X_TP_TotalPacketsReceived'),
				});
			}
		}

		const deviceList = Array.from(devices.values());

		if (this.statsSupported) {
			try {
				const stats = await this.act([{ type: ACT.GL, oid: 'STAT_ENTRY' }]);
				for (const record of recordsOf(stats, '0')) {
					const mac = normalizeMac(attr(record, 'macAddress'));
					const device = devices.get(mac);
					if (!device) continue;
					device.downSpeed = numberAttr(record, 'currBytesRx');
					device.upSpeed = numberAttr(record, 'currBytesTx');
					const rx = numberAttr(record, 'totalBytesRx') ?? 0;
					const tx = numberAttr(record, 'totalBytesTx') ?? 0;
					device.trafficUsage = rx + tx;
				}
			} catch {
				this.statsSupported = false;
			}
		}

		const system: SystemStats = {};
		if (this.usageSupported) {
			try {
				const usage = await this.act([
					{ type: ACT.GET, oid: 'DAILY_PROC_STAT', attrs: ['CPUUsage'] },
					{ type: ACT.GET, oid: 'DAILY_MEM_STAT', attrs: ['total', 'free'] },
				]);

				const cpuRecord = firstRecord(usage, '0');
				const cpuValue = attr(cpuRecord, 'CPUUsage').split(',')[0];
				const cpu = Number(cpuValue);
				if (Number.isFinite(cpu)) system.cpuUsage = cpu / 100;

				const memoryRecord = firstRecord(usage, '1');
				const total = numberAttr(memoryRecord, 'total');
				const free = numberAttr(memoryRecord, 'free');
				if (total && free !== undefined) {
					system.memoryTotalBytes = total;
					system.memoryFreeBytes = free;
					system.memoryUsage = (total - free) / total;
				}
			} catch {
				this.usageSupported = false;
			}
		}

		const wifiWithClients = wifi.map((band) => ({
			...band,
			clients: deviceList.filter((device) => device.connection === band.id).length,
		}));

		return { wan, lan, wifi: wifiWithClients, devices: deviceList, system };
	}

	async getIpv4Status(): Promise<{ wan: WanStatus; lan: LanStatus }> {
		if (this.isMock()) return getMockIpv4();

		const response = await this.act([
			{
				type: ACT.GS,
				oid: 'LAN_IP_INTF',
				attrs: ['X_TP_MACAddress', 'IPInterfaceIPAddress', 'IPInterfaceSubnetMask'],
			},
			{
				type: ACT.GET,
				oid: 'LAN_HOST_CFG',
				stack: '1,0,0,0,0,0',
				attrs: ['DHCPServerEnable'],
			},
			{
				type: ACT.GS,
				oid: 'WAN_IP_CONN',
				attrs: [
					'enable',
					'MACAddress',
					'externalIPAddress',
					'defaultGateway',
					'name',
					'subnetMask',
					'DNSServers',
				],
			},
		]);

		const lanRecord = firstRecord(response, '0');
		const dhcpRecord = firstRecord(response, '1');
		const wanRecords = recordsOf(response, '2');
		const wanRecord = wanRecords.find((record) => attr(record, 'enable') === '1') ?? wanRecords[0];
		const wanIp = attr(wanRecord, 'externalIPAddress');
		const dns = attr(wanRecord, 'DNSServers')
			.split(',')
			.map((value) => value.trim())
			.filter(Boolean);

		return {
			lan: {
				mac: normalizeMac(attr(lanRecord, 'X_TP_MACAddress')) || undefined,
				ipv4: attr(lanRecord, 'IPInterfaceIPAddress') || undefined,
				netmask: attr(lanRecord, 'IPInterfaceSubnetMask') || undefined,
				dhcpEnabled: attr(dhcpRecord, 'DHCPServerEnable') === '1',
			},
			wan: {
				connected:
					attr(wanRecord, 'connectionStatus') === 'Connected' || (!!wanIp && wanIp !== '0.0.0.0'),
				ipv4: wanIp && wanIp !== '0.0.0.0' ? wanIp : undefined,
				gateway: attr(wanRecord, 'defaultGateway') || undefined,
				netmask: attr(wanRecord, 'subnetMask') || undefined,
				dns,
				mac: normalizeMac(attr(wanRecord, 'MACAddress')) || undefined,
				connectionType: attr(wanRecord, 'name') || undefined,
			},
		};
	}

	async getDhcpLeases(): Promise<DhcpLease[]> {
		if (this.isMock()) return getMockLeases();

		const response = await this.act([
			{
				type: ACT.GL,
				oid: 'LAN_HOST_ENTRY',
				attrs: ['IPAddress', 'MACAddress', 'hostName', 'leaseTimeRemaining'],
			},
		]);

		return recordsOf(response, '0')
			.map((record) => ({
				mac: normalizeMac(attr(record, 'MACAddress')),
				ip: attr(record, 'IPAddress'),
				hostname: attr(record, 'hostName') || 'unknown',
				leaseTime: formatLeaseTime(attr(record, 'leaseTimeRemaining')),
			}))
			.filter((lease) => lease.mac && lease.ip);
	}

	async getLteStatus(): Promise<LteStatus> {
		if (this.isMock()) return getMockSnapshot(this.config.host).lte;

		const response = await this.act([
			{
				type: ACT.GET,
				oid: 'WAN_LTE_LINK_CFG',
				stack: '2,1,0,0,0,0',
				attrs: ['enable', 'connectStatus', 'networkType', 'roamingStatus', 'simStatus'],
			},
			{
				type: ACT.GET,
				oid: 'WAN_LTE_INTF_CFG',
				stack: '2,0,0,0,0,0',
				attrs: [
					'dataLimit',
					'enablePaymentDay',
					'curStatistics',
					'totalStatistics',
					'enableDataLimit',
					'limitation',
					'curRxSpeed',
					'curTxSpeed',
				],
			},
			{
				type: ACT.GET,
				oid: 'LTE_NET_STATUS',
				stack: '2,1,0,0,0,0',
				attrs: [
					'smsUnreadCount',
					'ussdStatus',
					'smsSendResult',
					'sigLevel',
					'rfInfoRsrp',
					'rfInfoRsrq',
					'rfInfoSnr',
				],
			},
			{
				type: ACT.GET,
				oid: 'LTE_PROF_STAT',
				stack: '2,1,0,0,0,0',
				attrs: ['spn', 'ispName'],
			},
		]);

		const link = firstRecord(response, '0');
		const intf = firstRecord(response, '1');
		const net = firstRecord(response, '2');
		const profile = firstRecord(response, '3');

		if (!link) throw new RouterProtocolError('LTE status was not reported.');

		const networkType = attr(link, 'networkType', '0');
		const simStatus = attr(link, 'simStatus', '0');
		const limitation = attr(intf, 'limitation');
		const dataLimit = attr(intf, 'dataLimit');
		const limitRaw = limitation || dataLimit || undefined;
		const limitNumber = limitRaw ? Number(limitRaw) : undefined;

		return {
			enabled: attr(link, 'enable') === '1',
			connected: attr(link, 'connectStatus') === LTE_CONNECTED_STATUS,
			networkType,
			networkTypeLabel: NETWORK_TYPES[networkType] ?? 'Unknown',
			signalLevel: Math.max(0, Math.min(5, numberAttr(net, 'sigLevel') ?? 0)),
			rsrp: numberAttr(net, 'rfInfoRsrp'),
			rsrq: numberAttr(net, 'rfInfoRsrq'),
			snr: numberAttr(net, 'rfInfoSnr'),
			isp: attr(profile, 'ispName') || attr(profile, 'spn'),
			simStatus,
			simStatusLabel: SIM_STATUSES[simStatus] ?? 'Unknown',
			roaming: attr(link, 'roamingStatus') === '1',
			unreadSms: numberAttr(net, 'smsUnreadCount') ?? 0,
			dataUsedBytes: numberAttr(intf, 'totalStatistics'),
			dataLimitBytes:
				limitNumber !== undefined && Number.isFinite(limitNumber) && limitNumber > 1_000_000
					? limitNumber
					: undefined,
			dataLimitRaw: limitRaw,
			rxSpeedBps: numberAttr(intf, 'curRxSpeed'),
			txSpeedBps: numberAttr(intf, 'curTxSpeed'),
		};
	}

	async getSms(): Promise<SmsMessage[]> {
		if (this.isMock()) return getMockSms();

		const response = await this.act([
			{ type: ACT.SET, oid: 'LTE_SMS_RECVMSGBOX', attrs: ['PageNumber=1'] },
			{
				type: ACT.GL,
				oid: 'LTE_SMS_RECVMSGENTRY',
				attrs: ['index', 'from', 'content', 'receivedTime', 'unread'],
			},
		]);

		return recordsOf(response, '1').map((record, index) => ({
			id: index + 1,
			from: attr(record, 'from') || 'Unknown',
			content: unescapeActAttr(attr(record, 'content')),
			receivedAt: normalizeDate(attr(record, 'receivedTime')),
			unread: attr(record, 'unread') === '1',
		}));
	}

	async sendSms(phone: string, message: string): Promise<void> {
		const normalized = phone.replace(/[\s()-]/g, '');
		if (!/^\+?\d{6,15}$/.test(normalized)) {
			throw new RouterError('Invalid phone number.', 'unsupported', {
				hint: 'Use digits and an optional leading +.',
			});
		}
		if (!message.trim() || message.length > 480) {
			throw new RouterError('Invalid message.', 'unsupported', {
				hint: 'The message must be between 1 and 480 characters.',
			});
		}

		if (this.isMock()) {
			mockSendSms(phone, message);
			return;
		}

		await this.act([
			{
				type: ACT.SET,
				oid: 'LTE_SMS_SENDNEWMSG',
				attrs: ['index=1', `to=${normalized}`, `textContent=${escapeActAttr(message)}`],
			},
		]);
		this.invalidateSnapshot();
	}

	async markSmsRead(id: number): Promise<void> {
		if (!Number.isInteger(id) || id < 1)
			throw new RouterError('Invalid message id.', 'unsupported');

		if (this.isMock()) {
			mockMarkSmsRead(id);
			return;
		}

		await this.act([
			{
				type: ACT.SET,
				oid: 'LTE_SMS_RECVMSGENTRY',
				stack: `${id},0,0,0,0,0`,
				attrs: ['unread=0'],
			},
		]);
		this.invalidateSnapshot();
	}

	async deleteSms(id: number): Promise<void> {
		if (!Number.isInteger(id) || id < 1)
			throw new RouterError('Invalid message id.', 'unsupported');

		if (this.isMock()) {
			mockDeleteSms(id);
			return;
		}

		await this.act([
			{
				type: ACT.DEL,
				oid: 'LTE_SMS_RECVMSGENTRY',
				stack: `${id},0,0,0,0,0`,
			},
		]);
		this.invalidateSnapshot();
	}

	async sendUssd(command: string): Promise<string> {
		if (!command.trim() || command.length > 180) {
			throw new RouterError('Invalid USSD command.', 'unsupported', {
				hint: 'The command must be between 1 and 180 characters.',
			});
		}

		if (this.isMock()) return mockSendUssd(command);

		await this.act([
			{
				type: ACT.SET,
				oid: 'LTE_USSD',
				attrs: ['action=1', `reqContent=${escapeActAttr(command)}`],
			},
		]);

		for (let attempt = 0; attempt < 15; attempt += 1) {
			await sleep(1000);
			const response = await this.act([
				{
					type: ACT.GET,
					oid: 'LTE_USSD',
					attrs: ['sessionStatus', 'sendResult', 'response', 'ussdStatus'],
				},
			]);
			const record = firstRecord(response);
			const status = attr(record, 'ussdStatus', '0');

			if (status === '1') return unescapeActAttr(attr(record, 'response'));
			if (status === '2') {
				throw new RouterError('The network rejected the USSD request.', 'unsupported');
			}
		}

		throw new RouterTimeoutError('The USSD response timed out.');
	}

	async setWifiEnabled(id: string, enabled: boolean): Promise<void> {
		const target = WIFI_TARGETS[id];
		if (!target) throw new RouterError('Unknown Wi-Fi band.', 'unsupported');

		if (this.isMock()) {
			mockSetWifi(id, enabled);
			return;
		}

		await this.act([
			{
				type: ACT.SET,
				oid: target.oid,
				stack: target.stack,
				attrs: [`enable=${enabled ? 1 : 0}`],
			},
		]);
		this.invalidateSnapshot();
	}

	async reboot(): Promise<void> {
		if (this.isMock()) {
			mockReboot();
			return;
		}

		await this.act([{ type: ACT.OP, oid: 'ACT_REBOOT' }]);
		this.session = null;
		this.invalidateSnapshot();
	}

	resetSession(): void {
		if (this.isMock()) {
			resetMockState();
			this.invalidateSnapshot();
			return;
		}
		this.session = null;
		this.authFailure = null;
		this.invalidateSnapshot();
	}

	private invalidateSnapshot(): void {
		this.snapshotCache = null;
	}

	private async buildSnapshot(): Promise<RouterSnapshot> {
		const warnings: string[] = [];

		// Status is required and authorizes the session first. Running the other
		// queries only after it succeeds avoids a burst of login attempts when the
		// password is wrong.
		const status = await this.getStatus();
		const [firmwareResult, lteResult, smsResult] = await Promise.allSettled([
			this.getFirmware(),
			this.getLteStatus(),
			this.getSms(),
		]);

		if (firmwareResult.status === 'rejected') warnings.push('Firmware information is unavailable.');
		if (lteResult.status === 'rejected') warnings.push('LTE status is unavailable.');
		if (smsResult.status === 'rejected') warnings.push('The SMS inbox is unavailable.');

		const messages = smsResult.status === 'fulfilled' ? smsResult.value : [];
		const unread = messages.filter((message) => message.unread).length;
		const lte = lteResult.status === 'fulfilled' ? lteResult.value : defaultLte();

		return {
			mode: 'live',
			fetchedAt: new Date().toISOString(),
			routerHost: this.routerHost,
			firmware:
				firmwareResult.status === 'fulfilled'
					? firmwareResult.value
					: {
							hardwareVersion: '',
							model: 'Mercusys MB115-4G',
							softwareVersion: '',
						},
			wan: status.wan,
			lan: status.lan,
			lte: { ...lte, unreadSms: unread },
			devices: status.devices,
			wifi: status.wifi,
			sms: { unread, latest: messages.slice(0, 3) },
			system: status.system,
			warnings,
		};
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
