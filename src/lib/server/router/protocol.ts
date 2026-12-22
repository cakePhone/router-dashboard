import type { ConnectionKind, Device } from '../../types';

export const RET_OK = 0;
export const RET_WRONG_PASSWORD = 71233;
export const RET_BAD_REQUEST = 71234;

export const NETWORK_TYPES: Record<string, string> = {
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

export const SIM_STATUSES: Record<string, string> = {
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

// The MB115 reports 4 for an established LTE link.
export const LTE_CONNECTED_STATUS = '4';

export interface WifiTarget {
	oid: string;
	stack: string;
}

export const WIFI_TARGETS: Record<string, WifiTarget> = {
	'host-2g': { oid: 'LAN_WLAN', stack: '1,1,0,0,0,0' },
	'host-5g': { oid: 'LAN_WLAN', stack: '1,2,0,0,0,0' },
	'guest-2g': { oid: 'LAN_WLAN_MSSIDENTRY', stack: '1,1,1,0,0,0' },
	'guest-5g': { oid: 'LAN_WLAN_MSSIDENTRY', stack: '1,2,1,0,0,0' },
};

/**
 * QMI NAS active band enumeration used by LTE_NET_STATUS.rfInfoBand on
 * TP-Link-derived MR firmware. Values are not 3GPP band numbers.
 */
export const LTE_ACTIVE_BANDS: Record<number, number> = {
	120: 1,
	121: 2,
	122: 3,
	123: 4,
	124: 5,
	125: 6,
	126: 7,
	127: 8,
	128: 9,
	129: 10,
	130: 11,
	131: 12,
	132: 13,
	133: 14,
	134: 17,
	135: 33,
	136: 34,
	137: 35,
	138: 36,
	139: 37,
	140: 38,
	141: 39,
	142: 40,
	143: 18,
	144: 19,
	145: 20,
	146: 21,
	147: 24,
	148: 25,
	149: 41,
	150: 42,
	151: 43,
	152: 23,
	153: 26,
	154: 32,
	155: 125,
	156: 126,
	157: 127,
	158: 28,
	159: 29,
	160: 30,
	161: 66,
	162: 250,
	163: 46,
	164: 27,
	165: 31,
	166: 47,
	167: 48,
	168: 71,
};

export interface EncryptedParameters {
	nn: string;
	ee: string;
	seq: number;
}

export function parseRet(text: string): number | undefined {
	try {
		const json = JSON.parse(text) as { ret?: unknown };
		if (typeof json.ret === 'number') return json.ret;
	} catch {
		// fall through to the JS variable format
	}
	const match = text.match(/\$\.ret=(\d+)/);
	if (match) return Number(match[1]);
	const embedded = text.match(/"ret"\s*:\s*"?(\d+)"?/);
	return embedded ? Number(embedded[1]) : undefined;
}

export function parseAuthTimes(text: string): Record<string, number> {
	const details: Record<string, number> = {};
	const attempts = text.match(/currAuthTimes=(\d+)/);
	const forbid = text.match(/currForbidTime=(\d+)/);
	if (attempts) details.currAuthTimes = Number(attempts[1]);
	if (forbid) details.currForbidTime = Number(forbid[1]);
	return details;
}

export function parseParm(text: string): EncryptedParameters | undefined {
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
			const seq = Number(json.seq);
			if (Number.isFinite(seq)) return { nn: json.nn, ee: json.ee, seq };
		}
	} catch {
		// fall through to the JS variable format
	}

	const nn = text.match(/var nn="([^"]+)"/)?.[1];
	const ee = text.match(/var ee="([^"]+)"/)?.[1];
	const seq = text.match(/var seq="([^"]+)"/)?.[1];
	if (nn && ee && seq) {
		const parsed = Number(seq);
		if (Number.isFinite(parsed)) return { nn, ee, seq: parsed };
	}
	return undefined;
}

export function looksLikeHtml(text: string): boolean {
	const start = text.trimStart();
	return start.startsWith('<') || /<html|<title>/i.test(start.slice(0, 300));
}

export function normalizeMac(value: string | undefined): string {
	return (value ?? '').trim().replace(/-/g, ':').toUpperCase();
}

export function normalizeDate(value: string | undefined): string {
	if (!value) return new Date().toISOString();
	const trimmed = value.trim();
	const iso = trimmed.includes('T') ? trimmed : trimmed.replace(' ', 'T');
	const date = new Date(iso);
	return Number.isNaN(date.getTime()) ? trimmed : date.toISOString();
}

export function formatLeaseTime(value: string | undefined): string {
	if (!value || !/^\d+$/.test(value) || value === '0') return 'Permanent';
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

export function mapConnection(value: string | undefined): ConnectionKind {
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

export function bandFromValue(value: string | undefined): '2.4GHz' | '5GHz' {
	return value && value.includes('5') ? '5GHz' : '2.4GHz';
}

export function parseDnsList(value: string | undefined): string[] {
	return (value ?? '')
		.split(',')
		.map((item) => item.trim())
		.filter((item) => item.length > 0 && item !== '0.0.0.0');
}

function isUnspecifiedIpv6(value: string): boolean {
	return value === '::' || value === '0:0:0:0:0:0:0:0';
}

export function cleanIpv6(value: string | undefined): string | undefined {
	const trimmed = (value ?? '').trim();
	if (!trimmed || isUnspecifiedIpv6(trimmed)) return undefined;
	return trimmed;
}

export function parseIpv6List(value: string | undefined): string[] {
	return (value ?? '')
		.split(',')
		.map((item) => item.trim())
		.filter((item) => item.length > 0 && !isUnspecifiedIpv6(item));
}

/**
 * Some MB115 firmware builds report LTE SNR in tenths of a dB (130-160)
 * while others report plain dB. Values above the plausible dB range are
 * normalised to one decimal place.
 */
export function normalizeSnr(raw: number | undefined): number | undefined {
	if (raw === undefined || !Number.isFinite(raw)) return undefined;
	return Math.abs(raw) > 60 ? Math.round(raw) / 10 : raw;
}

export function isValidIpv4(value: string): boolean {
	const parts = value.split('.');
	if (parts.length !== 4) return false;
	return parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}

export function isValidMac(value: string): boolean {
	return /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(normalizeMac(value));
}

export function validatePhoneNumber(phone: string): string {
	const normalized = phone.replace(/[\s()-]/g, '');
	if (!/^\+?\d{6,15}$/.test(normalized)) {
		throw new Error('Invalid phone number. Use digits and an optional leading +.');
	}
	return normalized;
}

export function validateSmsMessage(message: string): string {
	if (!message.trim() || message.length > 480) {
		throw new Error('The message must be between 1 and 480 characters.');
	}
	return message;
}

/** True for RFC 6598 carrier-grade NAT space 100.64.0.0/10. */
export function isCgnatAddress(ip: string | undefined): boolean {
	if (!ip || !isValidIpv4(ip)) return false;
	const first = Number(ip.split('.')[0]);
	const second = Number(ip.split('.')[1]);
	return first === 100 && second >= 64 && second <= 127;
}

/** True for RFC 1918 private, loopback, link-local and CGNAT space. */
export function isPrivateAddress(ip: string | undefined): boolean {
	if (!ip || !isValidIpv4(ip)) return false;
	const octets = ip.split('.').map(Number);
	if (octets.some((part) => !Number.isFinite(part))) return false;
	const [a, b] = octets;
	if (a === 10) return true;
	if (a === 127) return true;
	if (a === 192 && b === 168) return true;
	if (a === 172 && b >= 16 && b <= 31) return true;
	if (a === 169 && b === 254) return true;
	return isCgnatAddress(ip);
}

export function mergeDevices(
	hostRecords: Array<Record<string, string>>,
	assocRecords: Array<Record<string, string>>,
	attrFn: (record: Record<string, string> | undefined, key: string, fallback?: string) => string,
	numberFn: (record: Record<string, string> | undefined, key: string) => number | undefined,
): Device[] {
	const devices = new Map<string, Device>();

	for (const record of hostRecords) {
		if (attrFn(record, 'active') !== '1') continue;
		const mac = normalizeMac(attrFn(record, 'MACAddress'));
		if (!mac) continue;
		devices.set(mac, {
			mac,
			ip: attrFn(record, 'IPAddress', '0.0.0.0'),
			hostname: attrFn(record, 'hostName'),
			connection: mapConnection(attrFn(record, 'X_TP_ConnType')),
			active: true,
		});
	}

	for (const record of assocRecords) {
		const mac = normalizeMac(attrFn(record, 'associatedDeviceMACAddress'));
		if (!mac) continue;
		const packetsSent = numberFn(record, 'X_TP_TotalPacketsSent');
		const packetsReceived = numberFn(record, 'X_TP_TotalPacketsReceived');
		const existing = devices.get(mac);
		if (existing) {
			existing.packetsSent = packetsSent;
			existing.packetsReceived = packetsReceived;
		} else {
			devices.set(mac, {
				mac,
				ip: '0.0.0.0',
				hostname: '',
				connection: 'host-2g',
				active: true,
				packetsSent,
				packetsReceived,
			});
		}
	}

	return Array.from(devices.values());
}
