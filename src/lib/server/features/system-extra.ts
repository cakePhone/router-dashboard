import type {
	SystemExtraData,
	SystemLedScheduleInput,
	SystemLedState,
	SystemLocalManagementInput,
	SystemLogSettingsInput,
	SystemLogState,
	SystemManagementState,
	SystemRemoteManagementInput,
} from '../../components/system/types';
import { ACT, DEFAULT_STACK, firstRecord, type Act, type ActRecord } from '../router/act';
import type { RouterClient } from '../router/client';
import { RouterError, RouterProtocolError, toApiError } from '../router/errors';
import { isValidIpv4, isValidMac, normalizeMac } from '../router/protocol';

const LED_DEFAULT_START = 22 * 60;
const LED_DEFAULT_END = 6 * 60;
const ALLOWED_FACILITIES = new Set([1, 16, 17, 18, 19, 20, 21, 22, 23]);

function recordAttr(record: ActRecord | undefined, key: string, fallback = ''): string {
	if (!record) return fallback;
	if (key in record && record[key] !== undefined) return record[key];
	const lower = key.toLowerCase();
	for (const candidate of Object.keys(record)) {
		if (candidate.toLowerCase() === lower && record[candidate] !== undefined) {
			return record[candidate];
		}
	}
	return fallback;
}

function recordNumber(
	record: ActRecord | undefined,
	key: string,
	fallback?: number,
): number | undefined {
	const raw = recordAttr(record, key).trim();
	if (!raw) return fallback;
	const parsed = Number(raw);
	return Number.isFinite(parsed) ? parsed : fallback;
}

function recordBool(record: ActRecord | undefined, key: string): boolean {
	const raw = recordAttr(record, key).trim().toLowerCase();
	return raw === '1' || raw === 'true' || raw === 'on';
}

function pad2(value: string | number): string {
	return String(value).padStart(2, '0');
}

function formatHourClock(record: ActRecord | undefined): string | undefined {
	if (!record) return undefined;
	const year = recordAttr(record, 'year');
	const month = recordAttr(record, 'month');
	const day = recordAttr(record, 'day');
	const hours = recordAttr(record, 'hours');
	const minutes = recordAttr(record, 'minutes');
	const seconds = recordAttr(record, 'seconds');
	if (!year || !month || !day || !hours || !minutes || !seconds) return undefined;
	return `${year}-${pad2(month)}-${pad2(day)} ${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
}

function isValidIpv6(value: string): boolean {
	if (!value.includes(':')) return false;
	if (!/^[0-9A-Fa-f:.]+$/.test(value)) return false;
	if (value.includes(':::')) return false;
	const parts = value.split('::');
	if (parts.length > 2) return false;
	const groups = parts.flatMap((part) => (part === '' ? [] : part.split(':')));
	if (parts.length === 1 && groups.length !== 8) return false;
	if (parts.length === 2 && groups.length > 7) return false;
	return groups.every(
		(group) =>
			(group.length > 0 && group.length <= 4 && /^[0-9A-Fa-f]+$/.test(group)) || isValidIpv4(group),
	);
}

function normalizeHostRule(value: string, label: string): string {
	const trimmed = value.trim();
	if (!trimmed) return '';
	if (/[\r\n\0]/.test(trimmed)) {
		throw new RouterError(`${label} contains unsupported characters.`, 'unsupported');
	}
	const candidate = /^([0-9A-Fa-f]{2}-){5}[0-9A-Fa-f]{2}$/.test(trimmed)
		? trimmed.replace(/-/g, ':')
		: trimmed;
	if (isValidIpv4(candidate)) return candidate;
	if (isValidMac(candidate)) return normalizeMac(candidate);
	if (isValidIpv6(candidate)) return candidate;
	throw new RouterError(`Enter a valid ${label} IPv4, IPv6 or MAC address.`, 'unsupported');
}

function validatePort(value: number, defaultPort: number, label: string): number {
	if (!Number.isInteger(value)) {
		throw new RouterError(`${label} must be a whole number.`, 'unsupported');
	}
	if (value !== defaultPort && (value < 1024 || value > 65535)) {
		throw new RouterError(
			`${label} must be ${defaultPort} or between 1024 and 65535.`,
			'unsupported',
		);
	}
	return value;
}

function validateSeverity(value: number, label: string): number {
	if (!Number.isInteger(value) || value < 0 || value > 7) {
		throw new RouterError(`${label} must be between 0 (emergency) and 7 (debug).`, 'unsupported');
	}
	return value;
}

/* -------------------------------------------------------------------------- */
/* Live readers                                                                */
/* -------------------------------------------------------------------------- */

async function readLed(client: RouterClient): Promise<SystemLedState> {
	const response = await client.actBatch([
		{ type: ACT.GET, oid: 'LED_SCHEDULE_CFG' },
		{ type: ACT.GET, oid: 'LED_BUTTON' },
		{
			type: ACT.GET,
			oid: 'HOUR',
			attrs: ['year', 'month', 'day', 'hours', 'minutes', 'seconds'],
		},
		{ type: ACT.GET, oid: 'TIME', attrs: ['sysMode'] },
	]);
	const schedule = firstRecord(response, '0');
	const button = firstRecord(response, '1');
	const hour = firstRecord(response, '2');
	const time = firstRecord(response, '3');

	if (!schedule && !button) {
		throw new RouterProtocolError('The router did not return LED settings.');
	}

	return {
		available: true,
		enabled: recordBool(button, 'enable'),
		nightMode: recordBool(schedule, 'enable'),
		startTime: recordNumber(schedule, 'startTime', LED_DEFAULT_START) ?? LED_DEFAULT_START,
		endTime: recordNumber(schedule, 'endTime', LED_DEFAULT_END) ?? LED_DEFAULT_END,
		timeMode: recordAttr(time, 'sysMode') === '12' ? '12' : '24',
		currentTime: formatHourClock(hour),
	};
}

async function readManagement(client: RouterClient): Promise<SystemManagementState> {
	const [networkResult, telnetResult] = await Promise.allSettled([
		client.actBatch([
			{ type: ACT.GET, oid: 'HTTP_CFG' },
			{ type: ACT.GET, oid: 'APP_CFG' },
		]),
		client.actBatch([{ type: ACT.GET, oid: 'TELNET_CFG' }]),
	]);

	if (networkResult.status === 'rejected') throw networkResult.reason;
	const response = networkResult.value;
	const http = firstRecord(response, '0');
	const app = firstRecord(response, '1');
	if (!http) {
		throw new RouterProtocolError('The router did not return management settings.');
	}

	let telnetEnabled: boolean | undefined;
	if (telnetResult.status === 'fulfilled') {
		const telnet = firstRecord(telnetResult.value, '0');
		if (telnet) telnetEnabled = recordBool(telnet, 'enableTelnet');
	}

	const httpsLocalEnabled = recordBool(http, 'httpsLocalEnabled');
	const httpsRemoteEnabled = recordBool(http, 'httpsRemoteEnabled');
	const httpRemoteEnabled = recordBool(http, 'httpRemoteEnabled');
	const remoteEnabled = httpRemoteEnabled || httpsRemoteEnabled;
	const remotePort = httpsRemoteEnabled
		? (recordNumber(http, 'httpsRemotePort', recordNumber(http, 'httpRemotePort', 443)) ?? 443)
		: (recordNumber(http, 'httpRemotePort', recordNumber(http, 'httpsRemotePort', 80)) ?? 80);

	return {
		available: true,
		localHttpPort: recordNumber(http, 'httpLocalPort', 80) ?? 80,
		localHttpsPort: recordNumber(http, 'httpsLocalPort', 443) ?? 443,
		localHttpsEnabled: httpsLocalEnabled,
		localHost: recordAttr(app, 'localHost'),
		remoteEnabled,
		remoteHttpsEnabled: httpsRemoteEnabled,
		remotePort,
		remoteHost: recordAttr(app, 'remoteHost'),
		telnetEnabled,
	};
}

async function readLogs(client: RouterClient): Promise<SystemLogState> {
	const response = await client.actBatch([{ type: ACT.GET, oid: 'SYSLOG_CFG' }]);
	const record = firstRecord(response, '0');
	if (!record) {
		throw new RouterProtocolError('The router did not return system log settings.');
	}
	const facility = recordNumber(record, 'facility', 1) ?? 1;
	return {
		available: true,
		logToLocal: recordBool(record, 'logToLocal'),
		localSeverity: recordNumber(record, 'localSeverity', 6) ?? 6,
		logToRemote: recordBool(record, 'logToRemote'),
		remoteSeverity: recordNumber(record, 'remoteSeverity', 6) ?? 6,
		serverIP: recordAttr(record, 'serverIP'),
		serverPort: recordNumber(record, 'serverPort', 514) ?? 514,
		facility: ALLOWED_FACILITIES.has(facility) ? facility : 1,
	};
}

/* -------------------------------------------------------------------------- */
/* Mock state                                                                  */
/* -------------------------------------------------------------------------- */

interface MockSystemState {
	led: Omit<SystemLedState, 'available' | 'error'>;
	management: Omit<SystemManagementState, 'available' | 'error'>;
	logs: Omit<SystemLogState, 'available' | 'error'>;
}

const MOCK_KEY = Symbol.for('router-dashboard.system-extra-mock');

function mockClock(): string {
	const now = new Date();
	return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())} ${pad2(
		now.getHours(),
	)}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`;
}

function createMockState(): MockSystemState {
	return {
		led: {
			enabled: true,
			nightMode: false,
			startTime: LED_DEFAULT_START,
			endTime: LED_DEFAULT_END,
			timeMode: '24',
		},
		management: {
			localHttpPort: 80,
			localHttpsPort: 443,
			localHttpsEnabled: false,
			localHost: '',
			remoteEnabled: false,
			remoteHttpsEnabled: true,
			remotePort: 443,
			remoteHost: '',
			telnetEnabled: false,
		},
		logs: {
			logToLocal: true,
			localSeverity: 6,
			logToRemote: false,
			remoteSeverity: 5,
			serverIP: '',
			serverPort: 514,
			facility: 16,
		},
	};
}

function mockState(): MockSystemState {
	const globalState = globalThis as typeof globalThis & { [MOCK_KEY]?: MockSystemState };
	if (!globalState[MOCK_KEY]) globalState[MOCK_KEY] = createMockState();
	return globalState[MOCK_KEY];
}

function getMockExtra(): SystemExtraData {
	const state = mockState();
	return {
		led: { ...state.led, currentTime: mockClock(), available: true },
		management: { ...state.management, available: true },
		logs: { ...state.logs, available: true },
	};
}

/* -------------------------------------------------------------------------- */
/* Public load                                                                 */
/* -------------------------------------------------------------------------- */

async function safeRead<T extends { available: boolean; error?: string }>(
	read: () => Promise<T>,
	fallback: T,
): Promise<T> {
	try {
		return await read();
	} catch (error) {
		return { ...fallback, available: false, error: toApiError(error).message };
	}
}

export async function getSystemExtra(client: RouterClient): Promise<SystemExtraData> {
	if (client.mode === 'mock') return getMockExtra();

	const [led, management, logs] = await Promise.all([
		safeRead(() => readLed(client), {
			available: false,
			enabled: false,
			nightMode: false,
			startTime: LED_DEFAULT_START,
			endTime: LED_DEFAULT_END,
			timeMode: '24',
		} satisfies SystemLedState),
		safeRead(() => readManagement(client), {
			available: false,
			localHttpPort: 80,
			localHttpsPort: 443,
			localHttpsEnabled: false,
			localHost: '',
			remoteEnabled: false,
			remoteHttpsEnabled: false,
			remotePort: 80,
			remoteHost: '',
		} satisfies SystemManagementState),
		safeRead(() => readLogs(client), {
			available: false,
			logToLocal: false,
			localSeverity: 6,
			logToRemote: false,
			remoteSeverity: 6,
			serverIP: '',
			serverPort: 514,
			facility: 1,
		} satisfies SystemLogState),
	]);

	return { led, management, logs };
}

/* -------------------------------------------------------------------------- */
/* Mutations                                                                   */
/* -------------------------------------------------------------------------- */

export async function setLedEnabled(client: RouterClient, enabled: boolean): Promise<void> {
	if (client.mode === 'mock') {
		mockState().led.enabled = enabled;
		return;
	}
	await client.actBatch([
		{ type: ACT.SET, oid: 'LED_BUTTON', attrs: [`enable=${enabled ? 1 : 0}`] },
	]);
}

export async function saveLedSchedule(
	client: RouterClient,
	input: SystemLedScheduleInput,
): Promise<void> {
	if (
		!Number.isInteger(input.startTime) ||
		!Number.isInteger(input.endTime) ||
		input.startTime < 0 ||
		input.startTime > 1439 ||
		input.endTime < 0 ||
		input.endTime > 1439
	) {
		throw new RouterError('Night mode times must be between 00:00 and 23:59.', 'unsupported');
	}

	if (client.mode === 'mock') {
		const state = mockState().led;
		state.enabled = true;
		state.nightMode = input.nightMode;
		state.startTime = input.startTime;
		state.endTime = input.endTime;
		return;
	}

	// Mirrors ledSchedule.htm: Save also re-enables the LED button and resets
	// oldLedScheduleSwitchStatus to 2.
	await client.actBatch([
		{ type: ACT.SET, oid: 'LED_BUTTON', attrs: ['enable=1'] },
		{
			type: ACT.SET,
			oid: 'LED_SCHEDULE_CFG',
			attrs: [
				`enable=${input.nightMode ? 1 : 0}`,
				'oldLedScheduleSwitchStatus=2',
				`startTime=${input.startTime}`,
				`endTime=${input.endTime}`,
			],
		},
	]);
}

export async function saveLocalManagement(
	client: RouterClient,
	input: SystemLocalManagementInput,
): Promise<void> {
	const httpPort = validatePort(input.localHttpPort, 80, 'Local HTTP port');
	const httpsPort = validatePort(input.localHttpsPort, 443, 'Local HTTPS port');
	if (httpPort === httpsPort) {
		throw new RouterError('Local HTTP and HTTPS ports must be different.', 'unsupported');
	}
	const localHost = normalizeHostRule(input.localHost, 'local management allow-list');

	if (client.mode === 'mock') {
		const state = mockState().management;
		state.localHttpPort = httpPort;
		state.localHttpsPort = httpsPort;
		state.localHttpsEnabled = input.localHttpsEnabled;
		state.localHost = localHost;
		return;
	}

	await client.actBatch([
		{ type: ACT.SET, oid: 'APP_CFG', attrs: [`localHost=${localHost}`] },
		{
			type: ACT.SET,
			oid: 'HTTP_CFG',
			attrs: [
				`httpLocalPort=${httpPort}`,
				`httpsLocalPort=${httpsPort}`,
				`httpsLocalEnabled=${input.localHttpsEnabled ? 1 : 0}`,
			],
		},
	]);
}

export async function saveRemoteManagement(
	client: RouterClient,
	input: SystemRemoteManagementInput,
): Promise<void> {
	const remotePort = input.remoteEnabled
		? validatePort(
				input.remotePort,
				input.remoteHttpsEnabled ? 443 : 80,
				input.remoteHttpsEnabled ? 'Remote HTTPS port' : 'Remote HTTP port',
			)
		: input.remotePort;
	const remoteHost = input.remoteEnabled
		? normalizeHostRule(input.remoteHost, 'remote management allow-list')
		: input.remoteHost.trim();

	if (client.mode === 'mock') {
		const state = mockState().management;
		state.remoteEnabled = input.remoteEnabled;
		state.remoteHttpsEnabled = input.remoteEnabled ? input.remoteHttpsEnabled : false;
		if (input.remoteEnabled) state.remotePort = remotePort;
		if (input.remoteEnabled) state.remoteHost = remoteHost;
		return;
	}

	const acts: Act[] = [];
	if (input.remoteEnabled) {
		acts.push({ type: ACT.SET, oid: 'APP_CFG', attrs: [`remoteHost=${remoteHost}`] });
		acts.push({
			type: ACT.SET,
			oid: 'HTTP_CFG',
			attrs: [
				'httpRemoteEnabled=1',
				`httpsRemoteEnabled=${input.remoteHttpsEnabled ? 1 : 0}`,
				input.remoteHttpsEnabled ? `httpsRemotePort=${remotePort}` : `httpRemotePort=${remotePort}`,
			],
		});
	} else {
		acts.push({
			type: ACT.SET,
			oid: 'HTTP_CFG',
			attrs: ['httpRemoteEnabled=0', 'httpsRemoteEnabled=0'],
		});
	}
	await client.actBatch(acts);
}

export async function setTelnetEnabled(client: RouterClient, enabled: boolean): Promise<void> {
	if (client.mode === 'mock') {
		mockState().management.telnetEnabled = enabled;
		return;
	}
	await client.actBatch([
		{
			type: ACT.SET,
			oid: 'TELNET_CFG',
			stack: DEFAULT_STACK,
			attrs: [`enableTelnet=${enabled ? 1 : 0}`],
		},
	]);
}

export async function saveLogSettings(
	client: RouterClient,
	input: SystemLogSettingsInput,
): Promise<void> {
	const localSeverity = validateSeverity(input.localSeverity, 'Local minimum level');
	const remoteSeverity = validateSeverity(input.remoteSeverity, 'Remote minimum level');
	if (!ALLOWED_FACILITIES.has(input.facility)) {
		throw new RouterError('Select a valid syslog facility.', 'unsupported');
	}
	const serverIP = input.serverIP.trim();
	if (serverIP && !isValidIpv4(serverIP)) {
		throw new RouterError('Enter a valid syslog server IPv4 address.', 'unsupported');
	}
	if (input.logToRemote && !serverIP) {
		throw new RouterError('Enter the remote syslog server IP address.', 'unsupported');
	}
	if (!Number.isInteger(input.serverPort) || input.serverPort < 1 || input.serverPort > 65535) {
		throw new RouterError('Syslog server port must be between 1 and 65535.', 'unsupported');
	}

	if (client.mode === 'mock') {
		const state = mockState().logs;
		state.logToLocal = input.logToLocal;
		state.localSeverity = localSeverity;
		state.logToRemote = input.logToRemote;
		state.remoteSeverity = remoteSeverity;
		state.serverIP = serverIP;
		state.serverPort = input.serverPort;
		state.facility = input.facility;
		return;
	}

	await client.actBatch([
		{
			type: ACT.SET,
			oid: 'SYSLOG_CFG',
			attrs: [
				`logToLocal=${input.logToLocal ? 1 : 0}`,
				`logToRemote=${input.logToRemote ? 1 : 0}`,
				`localSeverity=${localSeverity}`,
				`remoteSeverity=${remoteSeverity}`,
				`serverIP=${serverIP}`,
				`serverPort=${input.serverPort}`,
				`facility=${input.facility}`,
			],
		},
	]);
}
