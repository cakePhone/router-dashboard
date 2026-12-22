import type { RouterClient } from '../router/client';
import {
	ACT,
	attr,
	escapeActAttr,
	firstRecord,
	recordsOf,
	type Act,
	type ActRecord,
} from '../router/act';
import { RouterError } from '../router/errors';

const HOST_STACK = '1,1,0,0,0,0';
const GUEST_VAP_STACK = '1,1,1,0,0,0';
const STACK_PATTERN = /^\d+(?:,\d+){5}$/;

export const SCHEDULE_DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
export type ScheduleDay = (typeof SCHEDULE_DAYS)[number];

const DAY_LABELS: Record<ScheduleDay, string> = {
	sun: 'Sun',
	mon: 'Mon',
	tue: 'Tue',
	wed: 'Wed',
	thu: 'Thu',
	fri: 'Fri',
	sat: 'Sat',
};

const MASK_FULL = 2 ** 24 - 1;

export interface WpsInfo {
	available: boolean;
	enabled: boolean;
	setupLocked: boolean;
	setupLockTime?: number;
	state?: string;
	error?: string;
}

export interface AdvancedRadioSettings {
	available: boolean;
	beaconInterval: number;
	rtsThreshold: number;
	fragmentThreshold: number;
	dtimInterval: number;
	groupKeyUpdateInterval: number;
	wmm: boolean;
	shortGi: boolean;
	isolateClients: boolean;
	error?: string;
}

export interface Option {
	value: string;
	label: string;
}

export interface RadioSettings {
	available: boolean;
	standard: string;
	standardOptions: Option[];
	bandwidth: string;
	bandwidthOptions: Option[];
	transmitPower: string;
	powerOptions: Option[];
	security: string;
	securityOptions: Option[];
	encryption: string;
	currentSecurityLabel: string;
	hasPassword: boolean;
	error?: string;
}

export interface GuestAccessSettings {
	available: boolean;
	lanAccess: boolean;
	usbAccess: boolean;
	eachOtherAccess: boolean;
	isolateClients: boolean;
	guestName?: string;
	error?: string;
}

export interface ScheduleItem {
	stack: string;
	start: number;
	end: number;
	everyday: boolean;
	days: ScheduleDay[];
	label: string;
}

export interface WirelessSchedule {
	available: boolean;
	enabled: boolean;
	items: ScheduleItem[];
	maxItems: number;
	error?: string;
}

export interface WifiExtraData {
	mode: RouterClient['mode'];
	wps: WpsInfo;
	advanced: AdvancedRadioSettings;
	radio: RadioSettings;
	guestAccess: GuestAccessSettings;
	schedule: WirelessSchedule;
}

export interface AdvancedSettingsInput {
	beaconInterval: number;
	rtsThreshold: number;
	fragmentThreshold: number;
	dtimInterval: number;
	groupKeyUpdateInterval: number;
	wmm: boolean;
	shortGi: boolean;
	isolateClients: boolean;
}

export interface RadioSettingsInput {
	standard: string;
	bandwidth: string;
	transmitPower: string;
	security: string;
	encryption: string;
	password: string;
}

export interface GuestAccessInput {
	lanAccess: boolean;
	usbAccess: boolean;
	eachOtherAccess: boolean;
}

export interface ScheduleInput {
	start: number;
	end: number;
	everyday: boolean;
	days: ScheduleDay[];
	stack?: string;
}

interface MockScheduleItem {
	stack: string;
	start: number;
	end: number;
	everyday: boolean;
	days: ScheduleDay[];
}

interface MockWifiExtraState {
	wps: { enabled: boolean; setupLocked: boolean; setupLockTime: number };
	advanced: Omit<AdvancedRadioSettings, 'available' | 'error'>;
	radio: {
		standard: string;
		bandwidth: string;
		transmitPower: string;
		security: string;
		encryption: string;
		password: string;
	};
	guestAccess: {
		lanAccess: boolean;
		usbAccess: boolean;
		eachOtherAccess: boolean;
		isolateClients: boolean;
	};
	schedule: {
		enabled: boolean;
		items: MockScheduleItem[];
	};
}

const MOCK_KEY = Symbol.for('router-dashboard.wifi-extra.mock');

function createMockState(): MockWifiExtraState {
	return {
		wps: { enabled: false, setupLocked: false, setupLockTime: 0 },
		advanced: {
			beaconInterval: 100,
			rtsThreshold: 2346,
			fragmentThreshold: 2346,
			dtimInterval: 1,
			groupKeyUpdateInterval: 0,
			wmm: true,
			shortGi: true,
			isolateClients: false,
		},
		radio: {
			standard: 'n',
			bandwidth: 'Auto',
			transmitPower: '100',
			security: 'wpa2-psk',
			encryption: 'aes',
			password: 'demo-wifi-pass',
		},
		guestAccess: {
			lanAccess: false,
			usbAccess: false,
			eachOtherAccess: false,
			isolateClients: true,
		},
		schedule: {
			enabled: false,
			items: [
				{
					stack: 'mock-1',
					start: 44,
					end: 12,
					everyday: false,
					days: ['mon', 'tue', 'wed', 'thu', 'fri'],
				},
			],
		},
	};
}

function mockState(): MockWifiExtraState {
	const globalState = globalThis as typeof globalThis & {
		[MOCK_KEY]?: MockWifiExtraState;
	};
	if (!globalState[MOCK_KEY]) globalState[MOCK_KEY] = createMockState();
	return globalState[MOCK_KEY];
}

function recordAttr(record: ActRecord | undefined, ...keys: string[]): string {
	if (!record) return '';
	for (const key of keys) {
		if (key in record && record[key] !== undefined && record[key] !== '') return record[key];
		const lower = key.toLowerCase();
		for (const candidate of Object.keys(record)) {
			if (candidate.toLowerCase() === lower) {
				const value = record[candidate];
				if (value !== undefined && value !== '') return value;
			}
		}
	}
	return '';
}

function recordNumber(record: ActRecord | undefined, ...keys: string[]): number | undefined {
	const raw = recordAttr(record, ...keys);
	if (raw === '') return undefined;
	const value = Number(raw);
	return Number.isFinite(value) ? value : undefined;
}

function boolAttr(record: ActRecord | undefined, ...keys: string[]): boolean {
	return recordAttr(record, ...keys) === '1';
}

function errorText(error: unknown): string {
	if (error instanceof RouterError) {
		return error.hint ? `${error.message} ${error.hint}` : error.message;
	}
	if (error instanceof Error) return error.message;
	return 'Unknown error';
}

function validationError(message: string): RouterError {
	return new RouterError(message, 'unsupported');
}

function formatHalfHour(index: number): string {
	if (index >= 48) return '24:00';
	const hour = Math.floor(index / 2);
	const minutes = index % 2 === 1 ? '30' : '00';
	return `${String(hour).padStart(2, '0')}:${minutes}`;
}

// ---------------------------------------------------------------------------
// Live reads

const WLAN_ATTRS = [
	'Name',
	'Standard',
	'SSID',
	'X_TP_Band',
	'RegulatoryDomain',
	'PossibleChannels',
	'AutoChannelEnable',
	'Channel',
	'X_TP_Bandwidth',
	'Enable',
	'SSIDAdvertisementEnabled',
	'BeaconType',
	'BasicEncryptionModes',
	'BasicAuthenticationMode',
	'WEPKeyIndex',
	'WEPEncryptionLevel',
	'WPAEncryptionModes',
	'WPAAuthenticationMode',
	'IEEE11iEncryptionModes',
	'IEEE11iAuthenticationMode',
	'X_TP_PreSharedKey',
	'TransmitPowerSupported',
	'TransmitPower',
	'X_TP_BeaconInterval',
	'X_TP_RTSThreshold',
	'X_TP_FragmentThreshold',
	'X_TP_DTIMFrequency',
	'X_TP_ShortGIEnable',
	'X_TP_IsolateClients',
	'WMMEnable',
	'X_TP_GroupKeyUpdateInterval',
];

async function readWlanRecord(client: RouterClient): Promise<ActRecord | undefined> {
	const response = await client.actBatch([{ type: ACT.GL, oid: 'LAN_WLAN', attrs: WLAN_ATTRS }]);
	const records = recordsOf(response, '0');
	const primary =
		records.find((record) => recordAttr(record, 'X_TP_Band') === '2.4GHz') ?? records[0];
	if (!primary) {
		throw new RouterError('Wi-Fi radio settings were not reported by the router.', 'protocol');
	}
	return primary;
}

async function readWps(client: RouterClient): Promise<{ record?: ActRecord; error?: string }> {
	const response = await client.actBatch([
		{
			type: ACT.GET,
			oid: 'LAN_WLAN_WPS',
			stack: HOST_STACK,
			attrs: ['Enable', 'SetupLock', 'SetupLockTime', 'X_TP_State'],
		},
	]);
	return { record: firstRecord(response, '0') };
}

async function readGuest(
	client: RouterClient,
): Promise<{ guestNet?: ActRecord; rows?: ActRecord[] }> {
	const response = await client.actBatch([
		{
			type: ACT.GET,
			oid: 'LAN_WLAN_GUESTNET',
			stack: HOST_STACK,
			attrs: [
				'Enable',
				'Name',
				'IsModified',
				'LANAccessEnable',
				'USBAccessEnable',
				'EachOtherAccessEnable',
				'TCEnable',
			],
		},
		{
			type: ACT.GS,
			oid: 'LAN_WLAN_MSSIDENTRY',
			pstack: HOST_STACK,
			attrs: ['Name', 'Enable', 'SSID', 'SSIDAdvertisementEnable', 'isolateClients', 'BeaconType'],
		},
	]);
	return { guestNet: firstRecord(response, '0'), rows: recordsOf(response, '1') };
}

async function readScheduleRoot(
	client: RouterClient,
): Promise<{ record: ActRecord; stack: string }> {
	const response = await client.actBatch([
		{ type: ACT.GS, oid: 'LAN_WLAN_TASK_SCHEDULE', pstack: HOST_STACK },
	]);
	const record = firstRecord(response, '0');
	if (!record) {
		throw new RouterError('Wireless schedule was not reported by the router.', 'protocol');
	}
	const stack = attr(record, '__stack');
	return { record, stack: STACK_PATTERN.test(stack) ? stack : HOST_STACK };
}

async function readScheduleItems(client: RouterClient, rootStack: string): Promise<ScheduleItem[]> {
	const response = await client.actBatch([
		{ type: ACT.GS, oid: 'LAN_WLAN_SCHEDULEITEM', pstack: rootStack },
	]);
	const items: ScheduleItem[] = [];
	for (const record of recordsOf(response, '0')) {
		const decoded = decodeScheduleRecord(record);
		if (decoded) items.push(decoded);
	}
	return items;
}

// ---------------------------------------------------------------------------
// Parsers

function parseAdvanced(record: ActRecord | undefined): AdvancedRadioSettings {
	return {
		available: true,
		beaconInterval: recordNumber(record, 'X_TP_BeaconInterval', 'beaconInterval') ?? 100,
		rtsThreshold: recordNumber(record, 'X_TP_RTSThreshold', 'rtsThreshold') ?? 2346,
		fragmentThreshold: recordNumber(record, 'X_TP_FragmentThreshold', 'fragmentThreshold') ?? 2346,
		dtimInterval: recordNumber(record, 'X_TP_DTIMFrequency', 'dtimInterval') ?? 1,
		groupKeyUpdateInterval:
			recordNumber(record, 'X_TP_GroupKeyUpdateInterval', 'groupKeyUpdateInterval') ?? 0,
		wmm: boolAttr(record, 'WMMEnable', 'wmmEnable'),
		shortGi: boolAttr(record, 'X_TP_ShortGIEnable', 'shortGiEnable'),
		isolateClients: boolAttr(record, 'X_TP_IsolateClients', 'isolateClients'),
	};
}

function parsePowerValues(record: ActRecord | undefined): string[] {
	const supportedRaw = recordAttr(record, 'TransmitPowerSupported', 'transmitPowerSupported');
	const values = supportedRaw
		.split(',')
		.map((value) => value.trim())
		.filter((value) => value !== '' && Number.isFinite(Number(value)));
	const current = recordAttr(record, 'transmitPower', 'TransmitPower');
	if (current && !values.includes(current)) values.push(current);
	if (values.length === 0) return ['100', '50', '20'];
	return values.sort((a, b) => Number(b) - Number(a));
}

function powerLabel(value: string, values: string[]): string {
	const sorted = [...values].sort((a, b) => Number(a) - Number(b));
	const rank = sorted.indexOf(value);
	let name = '';
	if (sorted.length >= 3) {
		if (rank === 0) name = 'Low';
		else if (rank === sorted.length - 1) name = 'High';
		else if (rank === 1) name = 'Middle';
	} else if (sorted.length === 2) {
		name = rank === 0 ? 'Low' : 'High';
	}
	return name ? `${name} (${value}%)` : `${value}%`;
}

interface SecurityState {
	mode: string;
	encryption: string;
	label: string;
}

function normalizeEncryption(raw: string): string {
	switch (raw.toLowerCase()) {
		case 'aesencryption':
			return 'aes';
		case 'tkipencryption':
			return 'tkip';
		case 'tkipandaesencryption':
			return 'tkip-aes';
		case 'none':
			return 'none';
		default:
			return 'aes';
	}
}

function parseSecurity(record: ActRecord | undefined): SecurityState {
	const beacon = recordAttr(record, 'BeaconType', 'beaconType').toLowerCase();
	const basicEnc = recordAttr(record, 'BasicEncryptionModes', 'basicEncryptionModes').toLowerCase();
	const wpaAuth = recordAttr(record, 'WPAAuthenticationMode', 'wpaAuthenticationMode');
	const wpa2Auth = recordAttr(record, 'IEEE11iAuthenticationMode', 'ieee11iAuthenticationMode');
	const isPsk = (value: string) => value.toLowerCase() === 'pskauthentication';
	const isEap = (value: string) => value.toLowerCase() === 'eapauthentication';

	if (beacon === 'basic') {
		if (basicEnc === 'wepencryption') {
			return { mode: 'keep', encryption: 'keep', label: 'WEP' };
		}
		return { mode: 'open', encryption: 'none', label: 'Open' };
	}
	if (beacon === '11i') {
		if (isPsk(wpa2Auth)) {
			return {
				mode: 'wpa2-psk',
				encryption: normalizeEncryption(
					recordAttr(record, 'IEEE11iEncryptionModes', 'ieee11iEncryptionModes'),
				),
				label: 'WPA2-PSK',
			};
		}
		if (isEap(wpa2Auth)) return { mode: 'keep', encryption: 'keep', label: 'WPA2-Enterprise' };
	}
	if (beacon === 'wpaand11i') {
		if (isPsk(wpa2Auth) || isPsk(wpaAuth)) {
			return {
				mode: 'wpa-wpa2-psk',
				encryption: normalizeEncryption(
					recordAttr(record, 'IEEE11iEncryptionModes', 'ieee11iEncryptionModes'),
				),
				label: 'WPA/WPA2-PSK',
			};
		}
		if (isEap(wpa2Auth) || isEap(wpaAuth)) {
			return { mode: 'keep', encryption: 'keep', label: 'WPA/WPA2-Enterprise' };
		}
	}
	if (beacon === 'wpa') {
		if (isPsk(wpaAuth)) {
			return {
				mode: 'wpa-psk',
				encryption: normalizeEncryption(
					recordAttr(record, 'WPAEncryptionModes', 'wpaEncryptionModes'),
				),
				label: 'WPA-PSK',
			};
		}
		if (isEap(wpaAuth)) return { mode: 'keep', encryption: 'keep', label: 'WPA-Enterprise' };
	}
	if (beacon === 'wpa3' || beacon === '11iadwpa3') {
		return { mode: 'keep', encryption: 'keep', label: 'WPA3-Personal' };
	}
	return { mode: 'keep', encryption: 'keep', label: beacon || 'Unknown' };
}

function standardOptions(current: string): Option[] {
	const options: Option[] = [
		{ value: 'n', label: '802.11b/g/n mixed' },
		{ value: 'gn', label: '802.11g/n mixed' },
		{ value: 'n-only', label: '802.11n only' },
	];
	if (current && !options.some((option) => option.value === current)) {
		options.push({ value: current, label: current });
	}
	return options;
}

function bandwidthOptions(current: string): Option[] {
	const options: Option[] = [
		{ value: 'Auto', label: 'Auto' },
		{ value: '20M', label: '20 MHz' },
		{ value: '40M', label: '40 MHz' },
	];
	if (current && !options.some((option) => option.value === current)) {
		options.push({ value: current, label: current });
	}
	return options;
}

function securityOptions(state: SecurityState): Option[] {
	const options: Option[] = [];
	if (state.mode === 'keep') {
		options.push({ value: 'keep', label: `Keep current (${state.label})` });
	}
	options.push(
		{ value: 'wpa2-psk', label: 'WPA2-PSK' },
		{ value: 'wpa-wpa2-psk', label: 'WPA/WPA2-PSK' },
		{ value: 'wpa-psk', label: 'WPA-PSK' },
		{ value: 'open', label: 'Open (no security)' },
	);
	return options;
}

function parseRadio(record: ActRecord | undefined): RadioSettings {
	const standard = recordAttr(record, 'standard', 'Standard') || 'n';
	const bandwidth = recordAttr(record, 'X_TP_Bandwidth') || 'Auto';
	const powerValues = parsePowerValues(record);
	const transmitPower =
		recordAttr(record, 'transmitPower', 'TransmitPower') || powerValues[0] || '100';
	const security = parseSecurity(record);
	return {
		available: true,
		standard,
		standardOptions: standardOptions(standard),
		bandwidth,
		bandwidthOptions: bandwidthOptions(bandwidth),
		transmitPower,
		powerOptions: powerValues.map((value) => ({ value, label: powerLabel(value, powerValues) })),
		security: security.mode,
		securityOptions: securityOptions(security),
		encryption: security.encryption,
		currentSecurityLabel: security.label,
		hasPassword: Boolean(recordAttr(record, 'X_TP_PreSharedKey', 'PreSharedKey', 'preSharedKey')),
	};
}

function parseGuest(
	guestNet: ActRecord | undefined,
	rows: ActRecord[] | undefined,
): GuestAccessSettings {
	if (!guestNet && (!rows || rows.length === 0)) {
		throw new RouterError('Guest network settings were not reported by the router.', 'protocol');
	}
	const guestName = recordAttr(guestNet, 'Name', 'name');
	const row =
		(rows ?? []).find((item) => guestName && recordAttr(item, 'Name', 'name') === guestName) ??
		(rows ?? []).find((item) => attr(item, '__stack') === GUEST_VAP_STACK) ??
		(rows ?? [])[0];
	const isolateClients = row ? boolAttr(row, 'isolateClients', 'IsolateClients') : false;
	const eachOtherRaw = recordAttr(guestNet, 'EachOtherAccessEnable', 'eachOtherAccessEnable');
	const eachOtherAccess = row ? !isolateClients : eachOtherRaw === '1';
	return {
		available: true,
		lanAccess: boolAttr(guestNet, 'LANAccessEnable', 'lanAccessEnable'),
		usbAccess: boolAttr(guestNet, 'USBAccessEnable', 'usbAccessEnable'),
		eachOtherAccess,
		isolateClients,
		guestName: guestName || undefined,
	};
}

// ---------------------------------------------------------------------------
// Schedules

function slotsForDay(record: ActRecord, day: ScheduleDay): boolean[] {
	const rawAm = Number(recordAttr(record, `${day}Am`));
	const rawPm = Number(recordAttr(record, `${day}Pm`));
	const am = Number.isFinite(rawAm) ? rawAm : 0;
	const pm = Number.isFinite(rawPm) ? rawPm : 0;
	const slots = Array<boolean>(48).fill(false);
	for (let bit = 0; bit < 24; bit += 1) {
		if (am & (1 << bit)) slots[bit] = true;
		if (pm & (1 << bit)) slots[24 + bit] = true;
	}
	return slots;
}

function samePattern(a: boolean[], b: boolean[]): boolean {
	for (let index = 0; index < 48; index += 1) {
		if (a[index] !== b[index]) return false;
	}
	return true;
}

function findWindow(slots: boolean[]): { start: number; end: number } {
	const active = slots.filter(Boolean).length;
	if (active === 0) return { start: 0, end: 0 };
	if (active === 48) return { start: 0, end: 48 };

	let startIndex = -1;
	for (let index = 0; index < 48; index += 1) {
		const previous = slots[(index + 47) % 48];
		if (slots[index] && !previous) {
			startIndex = index;
			break;
		}
	}
	if (startIndex < 0) startIndex = slots.findIndex(Boolean);

	let endIndex = -1;
	for (let offset = 1; offset <= 48; offset += 1) {
		const index = (startIndex + offset) % 48;
		if (!slots[index]) {
			endIndex = index;
			break;
		}
	}
	if (endIndex < 0) endIndex = startIndex;
	if (endIndex === 0 && startIndex > 0) endIndex = 48;
	return { start: startIndex, end: endIndex };
}

function decodeScheduleRecord(record: ActRecord): ScheduleItem | null {
	const stack = attr(record, '__stack');
	if (!STACK_PATTERN.test(stack)) return null;
	const patterns = SCHEDULE_DAYS.map((day) => slotsForDay(record, day));
	const activeDays = SCHEDULE_DAYS.filter((_, index) => patterns[index].some(Boolean));
	const allSame = SCHEDULE_DAYS.every((_, index) => samePattern(patterns[0], patterns[index]));

	let everyday = false;
	let days: ScheduleDay[] = [];
	let start = 0;
	let end = 0;

	if (allSame) {
		everyday = true;
		const window = findWindow(patterns[0]);
		start = window.start;
		end = window.end;
	} else {
		let startDayIndex = -1;
		for (const day of activeDays) {
			const index = SCHEDULE_DAYS.indexOf(day);
			if (patterns[index][47]) {
				startDayIndex = index;
				break;
			}
		}
		if (startDayIndex < 0 && activeDays.length > 0) {
			startDayIndex = SCHEDULE_DAYS.indexOf(activeDays[0]);
		}
		if (startDayIndex < 0) {
			return {
				stack,
				start: 0,
				end: 0,
				everyday: true,
				days: [],
				label: `${formatHalfHour(0)}–${formatHalfHour(0)}`,
			};
		}

		const base = patterns[startDayIndex];
		const window = findWindow(base);
		start = window.start;
		end = window.end;

		if (end === 48 && base[47]) {
			for (const day of activeDays) {
				const dayIndex = SCHEDULE_DAYS.indexOf(day);
				if (dayIndex === startDayIndex) continue;
				const pattern = patterns[dayIndex];
				if (!pattern[0]) continue;
				let prefixLength = 0;
				while (prefixLength < 48 && pattern[prefixLength]) prefixLength += 1;
				if (prefixLength > 0 && prefixLength < 48) {
					end = prefixLength;
					break;
				}
			}
		}
		days = activeDays.filter((day) => patterns[SCHEDULE_DAYS.indexOf(day)][start % 48]);
		if (days.length === 0) days = activeDays;
	}

	if (end === 0) end = 48;
	return {
		stack,
		start,
		end,
		everyday,
		days,
		label: `${formatHalfHour(start)}–${formatHalfHour(end)}`,
	};
}

function validateScheduleInput(input: ScheduleInput): {
	start: number;
	end: number;
	everyday: boolean;
	days: ScheduleDay[];
} {
	if (!Number.isInteger(input.start) || input.start < 0 || input.start > 47) {
		throw validationError('Start time must be between 00:00 and 23:30.');
	}
	if (!Number.isInteger(input.end) || input.end < 0 || input.end > 48) {
		throw validationError('End time must be between 00:00 and 24:00.');
	}
	if (input.start === input.end) {
		throw validationError('Start and end times must be different.');
	}
	const rawDays = Array.isArray(input.days) ? input.days : [];
	const days = [...new Set(rawDays)].filter((day): day is ScheduleDay =>
		(SCHEDULE_DAYS as readonly string[]).includes(day),
	);
	if (!input.everyday && days.length === 0) {
		throw validationError('Select at least one day or choose Every day.');
	}
	return {
		start: input.start,
		end: input.end,
		everyday: Boolean(input.everyday),
		days: input.everyday ? [] : days,
	};
}

function scheduleAttrs(input: {
	start: number;
	end: number;
	everyday: boolean;
	days: ScheduleDay[];
}): string[] {
	const selected = new Set<ScheduleDay>(input.everyday ? SCHEDULE_DAYS : input.days);
	const values: Record<ScheduleDay, { am: number; pm: number }> = {
		sun: { am: 0, pm: 0 },
		mon: { am: 0, pm: 0 },
		tue: { am: 0, pm: 0 },
		wed: { am: 0, pm: 0 },
		thu: { am: 0, pm: 0 },
		fri: { am: 0, pm: 0 },
		sat: { am: 0, pm: 0 },
	};
	const nextDay = (day: ScheduleDay): ScheduleDay =>
		SCHEDULE_DAYS[(SCHEDULE_DAYS.indexOf(day) + 1) % 7];

	const r = input.start;
	const n = input.end;
	const diff = n - r;
	const pow2 = (value: number) => 2 ** value;

	if (diff === 0) {
		for (const day of selected) {
			values[day].am = MASK_FULL;
			values[day].pm = MASK_FULL;
		}
	} else if (diff > 0) {
		if (r > 23) {
			const mask = pow2(n - 24) - 1 - (pow2(r - 24) - 1);
			for (const day of selected) values[day].pm = mask;
		} else if (n < 25) {
			const mask = pow2(n) - 1 - (pow2(r) - 1);
			for (const day of selected) values[day].am = mask;
		} else {
			const am = MASK_FULL - (pow2(r) - 1);
			const pm = pow2(n - 24) - 1;
			for (const day of selected) {
				values[day].am = am;
				values[day].pm = pm;
			}
		}
	} else if (r < 24) {
		const am = MASK_FULL - (pow2(r) - 1);
		const nextAm = pow2(n) - 1;
		for (const day of selected) {
			values[day].am += am;
			values[day].pm = MASK_FULL;
			values[nextDay(day)].am += nextAm;
		}
	} else if (n > 24) {
		const pm = MASK_FULL - (pow2(r - 24) - 1);
		const nextPm = pow2(n - 24) - 1;
		for (const day of selected) {
			values[day].pm += pm;
			values[nextDay(day)].am = MASK_FULL;
			values[nextDay(day)].pm += nextPm;
		}
	} else {
		const pm = MASK_FULL - (pow2(r - 24) - 1);
		const nextAm = pow2(n) - 1;
		for (const day of selected) {
			values[day].pm += pm;
			values[nextDay(day)].am += nextAm;
		}
	}

	const attrs: string[] = [];
	for (const day of SCHEDULE_DAYS) {
		attrs.push(`${day}Am=${values[day].am}`, `${day}Pm=${values[day].pm}`);
	}
	return attrs;
}

function mockScheduleItems(state: MockWifiExtraState): ScheduleItem[] {
	return state.schedule.items.map((item) => ({
		stack: item.stack,
		start: item.start,
		end: item.end,
		everyday: item.everyday,
		days: item.everyday ? [] : [...item.days],
		label: `${formatHalfHour(item.start)}–${formatHalfHour(item.end)}`,
	}));
}

function mockWifiExtra(): WifiExtraData {
	const state = mockState();
	const powerValues = ['100', '50', '20'];
	const mockEncryption =
		state.radio.encryption === 'tkip'
			? 'TKIPEncryption'
			: state.radio.encryption === 'tkip-aes'
				? 'TKIPandAESEncryption'
				: 'AESEncryption';
	const mockRecord = {
		BeaconType:
			state.radio.security === 'open'
				? 'Basic'
				: state.radio.security === 'wpa-wpa2-psk'
					? 'WPAand11i'
					: state.radio.security === 'wpa-psk'
						? 'WPA'
						: '11i',
		BasicEncryptionModes: state.radio.security === 'open' ? 'None' : 'None',
		BasicAuthenticationMode: 'None',
		WPAAuthenticationMode: 'PSKAuthentication',
		WPAEncryptionModes: mockEncryption,
		IEEE11iAuthenticationMode: 'PSKAuthentication',
		IEEE11iEncryptionModes: mockEncryption,
		X_TP_PreSharedKey: state.radio.password,
	};
	const security = parseSecurity(mockRecord);
	const currentSecurityMode = state.radio.security || security.mode;
	const currentEncryption =
		state.radio.security === 'open' ? 'none' : state.radio.encryption || security.encryption;
	return {
		mode: 'mock',
		wps: {
			available: true,
			enabled: state.wps.enabled,
			setupLocked: state.wps.setupLocked,
			setupLockTime: state.wps.setupLockTime,
			state: 'Idle',
		},
		advanced: { available: true, ...state.advanced },
		radio: {
			available: true,
			standard: state.radio.standard,
			standardOptions: standardOptions(state.radio.standard),
			bandwidth: state.radio.bandwidth,
			bandwidthOptions: bandwidthOptions(state.radio.bandwidth),
			transmitPower: state.radio.transmitPower,
			powerOptions: powerValues.map((value) => ({
				value,
				label: powerLabel(value, powerValues),
			})),
			security: currentSecurityMode === 'keep' ? 'keep' : currentSecurityMode,
			securityOptions:
				currentSecurityMode === 'keep'
					? securityOptions({ ...security, mode: 'keep', label: security.label })
					: securityOptions({ ...security, mode: currentSecurityMode }),
			encryption: currentEncryption,
			currentSecurityLabel: security.label,
			hasPassword: Boolean(state.radio.password),
		},
		guestAccess: {
			available: true,
			...state.guestAccess,
			guestName: 'wlan1',
		},
		schedule: {
			available: true,
			enabled: state.schedule.enabled,
			items: mockScheduleItems(state),
			maxItems: 4,
		},
	};
}

// ---------------------------------------------------------------------------
// Live failure defaults

function failedWps(error: unknown): WpsInfo {
	return {
		available: false,
		enabled: false,
		setupLocked: false,
		error: errorText(error),
	};
}

function failedAdvanced(error: unknown): AdvancedRadioSettings {
	return {
		available: false,
		beaconInterval: 100,
		rtsThreshold: 2346,
		fragmentThreshold: 2346,
		dtimInterval: 1,
		groupKeyUpdateInterval: 0,
		wmm: true,
		shortGi: true,
		isolateClients: false,
		error: errorText(error),
	};
}

function failedRadio(error: unknown): RadioSettings {
	return {
		available: false,
		standard: 'n',
		standardOptions: standardOptions('n'),
		bandwidth: 'Auto',
		bandwidthOptions: bandwidthOptions('Auto'),
		transmitPower: '100',
		powerOptions: [{ value: '100', label: '100%' }],
		security: 'keep',
		securityOptions: [{ value: 'keep', label: 'Keep current' }],
		encryption: 'keep',
		currentSecurityLabel: 'Unavailable',
		hasPassword: false,
		error: errorText(error),
	};
}

function failedGuest(error: unknown): GuestAccessSettings {
	return {
		available: false,
		lanAccess: false,
		usbAccess: false,
		eachOtherAccess: false,
		isolateClients: true,
		error: errorText(error),
	};
}

function failedSchedule(error: unknown): WirelessSchedule {
	return {
		available: false,
		enabled: false,
		items: [],
		maxItems: 4,
		error: errorText(error),
	};
}

export async function loadWifiExtra(client: RouterClient): Promise<WifiExtraData> {
	if (client.mode === 'mock') return mockWifiExtra();

	const [wpsResult, wlanResult, guestResult, scheduleResult] = await Promise.allSettled([
		readWps(client),
		readWlanRecord(client),
		readGuest(client),
		(async () => {
			const root = await readScheduleRoot(client);
			const items = await readScheduleItems(client, root.stack);
			return { root, items };
		})(),
	]);

	let wps: WpsInfo;
	if (wpsResult.status === 'fulfilled') {
		const record = wpsResult.value.record;
		if (!record) {
			wps = failedWps(new RouterError('WPS status was not reported by the router.', 'protocol'));
		} else {
			wps = {
				available: true,
				enabled: boolAttr(record, 'Enable', 'enable'),
				setupLocked: boolAttr(record, 'SetupLock', 'setupLock'),
				setupLockTime: recordNumber(record, 'SetupLockTime', 'setupLockTime'),
				state: recordAttr(record, 'X_TP_State', 'state') || undefined,
			};
		}
	} else {
		wps = failedWps(wpsResult.reason);
	}

	let advanced: AdvancedRadioSettings;
	let radio: RadioSettings;
	if (wlanResult.status === 'fulfilled') {
		advanced = parseAdvanced(wlanResult.value);
		try {
			radio = parseRadio(wlanResult.value);
		} catch (error) {
			radio = failedRadio(error);
		}
	} else {
		advanced = failedAdvanced(wlanResult.reason);
		radio = failedRadio(wlanResult.reason);
	}

	let guestAccess: GuestAccessSettings;
	if (guestResult.status === 'fulfilled') {
		try {
			guestAccess = parseGuest(guestResult.value.guestNet, guestResult.value.rows);
		} catch (error) {
			guestAccess = failedGuest(error);
		}
	} else {
		guestAccess = failedGuest(guestResult.reason);
	}

	let schedule: WirelessSchedule;
	if (scheduleResult.status === 'fulfilled') {
		schedule = {
			available: true,
			enabled: boolAttr(scheduleResult.value.root.record, 'enable', 'Enable'),
			items: scheduleResult.value.items,
			maxItems: 4,
		};
	} else {
		schedule = failedSchedule(scheduleResult.reason);
	}

	return {
		mode: client.mode,
		wps,
		advanced,
		radio,
		guestAccess,
		schedule,
	};
}

// ---------------------------------------------------------------------------
// Actions

function validatePassword(password: string): void {
	if (password.length === 64 && /^[0-9a-fA-F]{64}$/.test(password)) return;
	if (!/^[\x20-\x7e]+$/.test(password) || password.length < 8 || password.length > 63) {
		throw validationError('Wi-Fi password must be 8–63 printable ASCII characters.');
	}
}

export async function setWpsEnabled(client: RouterClient, enabled: boolean): Promise<void> {
	if (client.mode === 'mock') {
		mockState().wps.enabled = enabled;
		return;
	}
	await client.actBatch([
		{
			type: ACT.SET,
			oid: 'LAN_WLAN_WPS',
			stack: HOST_STACK,
			attrs: [`Enable=${enabled ? 1 : 0}`],
		},
	]);
	if (enabled) {
		try {
			await client.actBatch([
				{
					type: ACT.SET,
					oid: 'LAN_WLAN',
					stack: HOST_STACK,
					attrs: ['SSIDAdvertisementEnabled=1'],
				},
			]);
		} catch (error) {
			try {
				await client.actBatch([
					{
						type: ACT.SET,
						oid: 'LAN_WLAN_WPS',
						stack: HOST_STACK,
						attrs: ['Enable=0'],
					},
				]);
			} catch {
				// Best-effort rollback; report the original failure.
			}
			throw error;
		}
	}
}

function validateAdvancedInput(input: AdvancedSettingsInput): void {
	const integerRange = (value: number, min: number, max: number, label: string) => {
		if (!Number.isInteger(value) || value < min || value > max) {
			throw validationError(`${label} must be a whole number between ${min} and ${max}.`);
		}
	};
	integerRange(input.beaconInterval, 25, 1000, 'Beacon interval');
	integerRange(input.rtsThreshold, 1, 2346, 'RTS threshold');
	integerRange(input.fragmentThreshold, 256, 2346, 'Fragmentation threshold');
	integerRange(input.dtimInterval, 1, 255, 'DTIM interval');
	if (
		!Number.isInteger(input.groupKeyUpdateInterval) ||
		(input.groupKeyUpdateInterval !== 0 &&
			(input.groupKeyUpdateInterval < 10 || input.groupKeyUpdateInterval > 10_000))
	) {
		throw validationError('Group key update interval must be 0 or between 10 and 10000 seconds.');
	}
}

export async function saveAdvancedSettings(
	client: RouterClient,
	input: AdvancedSettingsInput,
): Promise<void> {
	validateAdvancedInput(input);
	const attrs = [
		`X_TP_BeaconInterval=${input.beaconInterval}`,
		`X_TP_RTSThreshold=${input.rtsThreshold}`,
		`X_TP_FragmentThreshold=${input.fragmentThreshold}`,
		`X_TP_DTIMFrequency=${input.dtimInterval}`,
		`X_TP_GroupKeyUpdateInterval=${input.groupKeyUpdateInterval}`,
		`WMMEnable=${input.wmm ? 1 : 0}`,
		`X_TP_ShortGIEnable=${input.shortGi ? 1 : 0}`,
		`X_TP_IsolateClients=${input.isolateClients ? 1 : 0}`,
	];

	if (client.mode === 'mock') {
		mockState().advanced = {
			beaconInterval: input.beaconInterval,
			rtsThreshold: input.rtsThreshold,
			fragmentThreshold: input.fragmentThreshold,
			dtimInterval: input.dtimInterval,
			groupKeyUpdateInterval: input.groupKeyUpdateInterval,
			wmm: input.wmm,
			shortGi: input.shortGi,
			isolateClients: input.isolateClients,
		};
		return;
	}

	await client.actBatch([{ type: ACT.SET, oid: 'LAN_WLAN', stack: HOST_STACK, attrs }]);

	// The router UI mirrors AP isolation onto the host VAP rows in
	// LAN_WLAN_MSSIDENTRY (excluding the guest VAP). This is best-effort; the
	// LAN_WLAN write above is authoritative.
	try {
		const pre = await client.actBatch([
			{
				type: ACT.GET,
				oid: 'LAN_WLAN_GUESTNET',
				stack: HOST_STACK,
				attrs: ['Name'],
			},
			{
				type: ACT.GS,
				oid: 'LAN_WLAN_MSSIDENTRY',
				pstack: HOST_STACK,
				attrs: ['Name', 'IsolateClients'],
			},
		]);
		const guestNet = firstRecord(pre, '0');
		const guestName = recordAttr(guestNet, 'Name', 'name');
		const mirrorActs: Act[] = [];
		for (const row of recordsOf(pre, '1')) {
			const stack = attr(row, '__stack');
			if (!STACK_PATTERN.test(stack) || stack === GUEST_VAP_STACK) continue;
			const name = recordAttr(row, 'Name', 'name');
			if (guestName && name === guestName) continue;
			mirrorActs.push({
				type: ACT.SET,
				oid: 'LAN_WLAN_MSSIDENTRY',
				stack,
				attrs: [`IsolateClients=${input.isolateClients ? 1 : 0}`],
			});
		}
		if (mirrorActs.length > 0) await client.actBatch(mirrorActs);
	} catch {
		// Ignore propagation failures after the main LAN_WLAN write succeeded.
	}
}

export async function saveRadioSettings(
	client: RouterClient,
	input: RadioSettingsInput,
): Promise<void> {
	if (client.mode === 'mock') {
		const state = mockState();
		const standard = input.standard.trim();
		const bandwidth = input.bandwidth.trim();
		const transmitPower = input.transmitPower.trim();
		if (!standardOptions(state.radio.standard).some((option) => option.value === standard)) {
			throw validationError('Unsupported wireless mode.');
		}
		if (!bandwidthOptions(state.radio.bandwidth).some((option) => option.value === bandwidth)) {
			throw validationError('Unsupported channel width.');
		}
		const powers = ['100', '50', '20'];
		if (!powers.includes(transmitPower)) {
			throw validationError('Unsupported transmit power.');
		}
		const security = input.security.trim() || 'keep';
		const encryption = input.encryption.trim();
		const password = input.password;
		if (!['keep', 'open', 'wpa2-psk', 'wpa-wpa2-psk', 'wpa-psk'].includes(security)) {
			throw validationError('Unsupported security mode.');
		}
		if (security !== 'keep' && security !== 'open') {
			if (encryption && !['aes', 'tkip', 'tkip-aes'].includes(encryption)) {
				throw validationError('Unsupported encryption mode.');
			}
			if (password) {
				validatePassword(password);
			} else if (!state.radio.password) {
				throw validationError('Enter a Wi-Fi password for the selected security mode.');
			}
		} else if (password) {
			throw validationError('Choose a security mode before setting a new password.');
		}
		state.radio.standard = standard;
		state.radio.bandwidth = bandwidth;
		state.radio.transmitPower = transmitPower;
		if (security !== 'keep') {
			state.radio.security = security;
			if (security === 'open') {
				state.radio.encryption = 'none';
				state.radio.password = '';
			} else {
				state.radio.encryption = encryption || 'aes';
				if (password) state.radio.password = password;
			}
		}
		return;
	}

	const record = await readWlanRecord(client);
	const currentStandard = recordAttr(record, 'standard', 'Standard') || 'n';
	const currentBandwidth = recordAttr(record, 'X_TP_Bandwidth') || 'Auto';
	const powerValues = parsePowerValues(record);

	const standard = input.standard.trim();
	if (!standardOptions(currentStandard).some((option) => option.value === standard)) {
		throw validationError('Unsupported wireless mode.');
	}
	const bandwidth = input.bandwidth.trim();
	if (!bandwidthOptions(currentBandwidth).some((option) => option.value === bandwidth)) {
		throw validationError('Unsupported channel width.');
	}
	const transmitPower = input.transmitPower.trim();
	if (!powerValues.includes(transmitPower)) {
		throw validationError('Unsupported transmit power.');
	}

	const security = input.security.trim() || 'keep';
	let encryption = input.encryption.trim();
	let password = input.password;
	if (!['keep', 'open', 'wpa2-psk', 'wpa-wpa2-psk', 'wpa-psk'].includes(security)) {
		throw validationError('Unsupported security mode.');
	}
	if (security === 'open') {
		encryption = 'none';
		if (password) {
			throw validationError('Choose a PSK security mode before setting a new password.');
		}
	} else if (security === 'keep') {
		if (password) {
			throw validationError('Choose a security mode before setting a new password.');
		}
	} else {
		if (!encryption) encryption = 'aes';
		if (!['aes', 'tkip', 'tkip-aes'].includes(encryption)) {
			throw validationError('Unsupported encryption mode.');
		}
		if (!password) {
			password = recordAttr(record, 'X_TP_PreSharedKey', 'PreSharedKey', 'preSharedKey');
			if (!password) {
				throw validationError('Enter a Wi-Fi password for the selected security mode.');
			}
		}
		validatePassword(password);
	}

	const attrs = [
		`standard=${standard}`,
		`X_TP_Bandwidth=${bandwidth}`,
		`transmitPower=${transmitPower}`,
	];
	if (security === 'open') {
		attrs.push('beaconType=Basic', 'basicEncryptionModes=None', 'basicAuthenticationMode=None');
	} else if (security !== 'keep') {
		const encryptionValue =
			encryption === 'aes'
				? 'AESEncryption'
				: encryption === 'tkip'
					? 'TKIPEncryption'
					: 'TKIPandAESEncryption';
		const beaconType =
			security === 'wpa2-psk' ? '11i' : security === 'wpa-wpa2-psk' ? 'WPAand11i' : 'WPA';
		attrs.push(
			`beaconType=${beaconType}`,
			'WPAAuthenticationMode=PSKAuthentication',
			'IEEE11iAuthenticationMode=PSKAuthentication',
			`WPAEncryptionModes=${encryptionValue}`,
			`IEEE11iEncryptionModes=${encryptionValue}`,
			`X_TP_PreSharedKey=${escapeActAttr(password)}`,
		);
	}

	await client.actBatch([{ type: ACT.SET, oid: 'LAN_WLAN', stack: HOST_STACK, attrs }]);
}

export async function saveGuestAccessSettings(
	client: RouterClient,
	input: GuestAccessInput,
): Promise<void> {
	const isolate = input.eachOtherAccess ? 0 : 1;
	if (client.mode === 'mock') {
		mockState().guestAccess = {
			lanAccess: input.lanAccess,
			usbAccess: input.usbAccess,
			eachOtherAccess: input.eachOtherAccess,
			isolateClients: isolate === 1,
		};
		return;
	}
	await client.actBatch([
		{
			type: ACT.SET,
			oid: 'LAN_WLAN_MSSIDENTRY',
			stack: GUEST_VAP_STACK,
			attrs: [`IsolateClients=${isolate}`],
		},
		{
			type: ACT.SET,
			oid: 'LAN_WLAN_GUESTNET',
			stack: HOST_STACK,
			attrs: [
				`LANAccessEnable=${input.lanAccess ? 1 : 0}`,
				`USBAccessEnable=${input.usbAccess ? 1 : 0}`,
				`EachOtherAccessEnable=${input.eachOtherAccess ? 1 : 0}`,
			],
		},
	]);
}

export async function setWirelessScheduleEnabled(
	client: RouterClient,
	enabled: boolean,
): Promise<void> {
	if (client.mode === 'mock') {
		mockState().schedule.enabled = enabled;
		return;
	}
	const root = await readScheduleRoot(client);
	await client.actBatch([
		{
			type: ACT.SET,
			oid: 'LAN_WLAN_TASK_SCHEDULE',
			stack: root.stack,
			attrs: [`enable=${enabled ? 1 : 0}`, 'isUsrCtrl=0'],
		},
	]);
}

export async function addWirelessSchedule(
	client: RouterClient,
	input: ScheduleInput,
): Promise<void> {
	const validated = validateScheduleInput(input);
	const attrs = scheduleAttrs(validated);
	if (client.mode === 'mock') {
		const state = mockState();
		if (state.schedule.items.length >= 4) {
			throw validationError('The router supports at most 4 wireless schedules.');
		}
		const nextId =
			Math.max(
				0,
				...state.schedule.items.map((item) => {
					const match = item.stack.match(/^mock-(\d+)$/);
					return match ? Number(match[1]) : 0;
				}),
			) + 1;
		state.schedule.items.push({ stack: `mock-${nextId}`, ...validated });
		return;
	}
	const root = await readScheduleRoot(client);
	const existing = await readScheduleItems(client, root.stack);
	if (existing.length >= 4) {
		throw validationError('The router supports at most 4 wireless schedules.');
	}
	await client.actBatch([
		{
			type: ACT.ADD,
			oid: 'LAN_WLAN_SCHEDULEITEM',
			pstack: root.stack,
			attrs,
		},
	]);
}

export async function updateWirelessSchedule(
	client: RouterClient,
	input: ScheduleInput,
): Promise<void> {
	const stack = input.stack?.trim() ?? '';
	if (!STACK_PATTERN.test(stack)) {
		throw validationError('Missing wireless schedule row stack.');
	}
	const validated = validateScheduleInput(input);
	const attrs = scheduleAttrs(validated);
	if (client.mode === 'mock') {
		const item = mockState().schedule.items.find((candidate) => candidate.stack === stack);
		if (!item) throw validationError('Wireless schedule was not found.');
		Object.assign(item, validated);
		return;
	}
	await client.actBatch([
		{
			type: ACT.SET,
			oid: 'LAN_WLAN_SCHEDULEITEM',
			stack,
			attrs,
		},
	]);
}

export async function deleteWirelessSchedule(
	client: RouterClient,
	stackInput: string,
): Promise<void> {
	const stack = stackInput.trim();
	if (!STACK_PATTERN.test(stack)) {
		throw validationError('Invalid wireless schedule row stack.');
	}
	if (client.mode === 'mock') {
		const state = mockState();
		const index = state.schedule.items.findIndex((item) => item.stack === stack);
		if (index < 0) throw validationError('Wireless schedule was not found.');
		state.schedule.items.splice(index, 1);
		return;
	}
	await client.actBatch([
		{
			type: ACT.DEL,
			oid: 'LAN_WLAN_SCHEDULEITEM',
			stack,
		},
	]);
}

export function scheduleDayLabel(day: ScheduleDay): string {
	return DAY_LABELS[day];
}
