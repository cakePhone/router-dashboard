import type {
	AclMode,
	AclRule,
	FirewallExtraData,
	FirewallProtocol,
	ParentalRule,
	PortTrigger,
	UrlListMode,
	UrlLists,
	VirtualServer,
	WanInterface,
	WanKind,
} from '../../components/firewall/types';
import { ACT, attr, firstRecord, recordsOf, type Act, type ActRecord } from '../router/act';
import { getRouterClient, type RouterClient } from '../router/client';
import { RouterError, toApiError } from '../router/errors';
import { isValidIpv4, isValidMac, normalizeMac } from '../router/protocol';

interface WanKindConfig {
	kind: WanKind;
	connOid: string;
	mapOid: string;
	triggerOid: string;
	connAttrs: string[];
	extEndAttr: string;
	intEndAttr: string;
}

const WAN_KINDS: WanKindConfig[] = [
	{
		kind: 'ip',
		connOid: 'WAN_IP_CONN',
		mapOid: 'WAN_IP_CONN_PORTMAPPING',
		triggerOid: 'IP_CONN_PORTTRIGGERING',
		connAttrs: ['enable', 'name', 'NATEnabled', 'connectionType', 'X_TP_IPv4Enabled'],
		extEndAttr: 'X_TP_ExternalPortEnd',
		intEndAttr: 'X_TP_InternalPortEnd',
	},
	{
		kind: 'ppp',
		connOid: 'WAN_PPP_CONN',
		mapOid: 'WAN_PPP_CONN_PORTMAPPING',
		triggerOid: 'PPP_CONN_PORTTRIGGERING',
		connAttrs: ['enable', 'name', 'NATEnabled', 'transportType', 'X_TP_IPv4Enabled'],
		extEndAttr: 'X_TP_ExternalPortEnd',
		intEndAttr: 'X_TP_InternalPortEnd',
	},
	{
		kind: 'l2tp',
		connOid: 'WAN_L2TP_CONN',
		mapOid: 'WAN_L2TP_CONN_PORTMAPPING',
		triggerOid: 'L2TP_CONN_PORTTRIGGERING',
		connAttrs: ['enable', 'name', 'NATEnabled'],
		extEndAttr: 'externalPortEnd',
		intEndAttr: 'internalPortEnd',
	},
	{
		kind: 'pptp',
		connOid: 'WAN_PPTP_CONN',
		mapOid: 'WAN_PPTP_CONN_PORTMAPPING',
		triggerOid: 'PPTP_CONN_PORTTRIGGERING',
		connAttrs: ['enable', 'name', 'NATEnabled'],
		extEndAttr: 'externalPortEnd',
		intEndAttr: 'internalPortEnd',
	},
];

const SUPPORTED_PROTOCOLS: FirewallProtocol[] = ['TCP', 'UDP', 'TCP or UDP'];
const SCHEDULE_DAYS: Array<[string, string]> = [
	['sunAm', 'sunPm'],
	['monAm', 'monPm'],
	['tueAm', 'tuePm'],
	['wedAm', 'wedPm'],
	['thuAm', 'thuPm'],
	['friAm', 'friPm'],
	['satAm', 'satPm'],
];

const BLACK_EXTERNAL_STACK = '1,0,0,0,0,0';
const WHITE_EXTERNAL_STACK = '2,0,0,0,0,0';

function kindConfig(kind: WanKind): WanKindConfig {
	const config = WAN_KINDS.find((item) => item.kind === kind);
	if (!config) throw new RouterError('Unsupported WAN interface type.', 'unsupported');
	return config;
}

function formatAttrs(values: Record<string, string | number | undefined>): string[] {
	const attrs: string[] = [];
	for (const [key, value] of Object.entries(values)) {
		if (value === undefined) continue;
		attrs.push(`${key}=${value}`);
	}
	return attrs;
}

function errorMessage(error: unknown): string {
	return toApiError(error).message;
}

function stackPrefix(stack: string): string {
	return stack.split(',').slice(0, 3).join(',');
}

function interfaceNameMap(interfaces: WanInterface[]): Map<string, string> {
	const map = new Map<string, string>();
	for (const item of interfaces) map.set(item.id, item.name);
	return map;
}

function hasControlChars(value: string): boolean {
	for (const char of value) {
		const code = char.charCodeAt(0);
		if (code <= 0x1f || code === 0x7f) return true;
	}
	return false;
}

function utf8Length(value: string): number {
	return new TextEncoder().encode(value).length;
}

function validateText(value: string, label: string, maxLength: number): string {
	const trimmed = value.trim();
	if (!trimmed) throw new RouterError(`${label} is required.`, 'unsupported');
	if (hasControlChars(trimmed)) {
		throw new RouterError(`${label} contains unsupported characters.`, 'unsupported');
	}
	if (trimmed.length > maxLength || utf8Length(trimmed) > maxLength) {
		throw new RouterError(`${label} must be at most ${maxLength} characters.`, 'unsupported');
	}
	return trimmed;
}

const FORBIDDEN_NAME_CHARS = ['\\', '/', '"', ':', '*', '?', '<', '>', '|', '&'];

function validateName(value: string, label: string, maxLength: number): string {
	const trimmed = validateText(value, label, maxLength);
	if (FORBIDDEN_NAME_CHARS.some((char) => trimmed.includes(char))) {
		throw new RouterError(
			`${label} cannot contain \\ / " : * ? < > | & characters.`,
			'unsupported',
		);
	}
	return trimmed;
}

function validateProtocol(value: string, label: string): FirewallProtocol {
	const trimmed = value.trim();
	if (!SUPPORTED_PROTOCOLS.includes(trimmed as FirewallProtocol)) {
		throw new RouterError(`${label} must be TCP, UDP or TCP or UDP.`, 'unsupported');
	}
	return trimmed as FirewallProtocol;
}

function parsePortRange(value: string, label: string): { start: number; end: number } {
	const trimmed = value.trim();
	if (!/^\d+(-\d+)?$/.test(trimmed)) {
		throw new RouterError(
			`${label} must be a port or port range (for example 80 or 8000-8010).`,
			'unsupported',
		);
	}
	const parts = trimmed.split('-').map((part) => Number(part));
	const first = parts[0];
	const second = parts[1] ?? first;
	if (
		!Number.isInteger(first) ||
		!Number.isInteger(second) ||
		first < 1 ||
		first > 65535 ||
		second < 1 ||
		second > 65535
	) {
		throw new RouterError(`${label} must use ports between 1 and 65535.`, 'unsupported');
	}
	return first <= second ? { start: first, end: second } : { start: second, end: first };
}

function parsePortNumber(value: string, label: string): number {
	const trimmed = value.trim();
	if (!/^\d+$/.test(trimmed)) {
		throw new RouterError(`${label} must be a single port number.`, 'unsupported');
	}
	const port = Number(trimmed);
	if (!Number.isInteger(port) || port < 1 || port > 65535) {
		throw new RouterError(`${label} must be between 1 and 65535.`, 'unsupported');
	}
	return port;
}

function parseOpenPortList(value: string, label: string): string {
	const trimmed = value.trim();
	if (!trimmed) throw new RouterError(`${label} is required.`, 'unsupported');
	const parts = trimmed.split(',');
	if (parts.some((part) => !/^\d+(-\d+)?$/.test(part))) {
		throw new RouterError(
			`${label} must be a comma-separated list of ports or ranges (for example 51200-51201,51210).`,
			'unsupported',
		);
	}
	return parts
		.map((part) => {
			const range = parsePortRange(part, label);
			return range.start === range.end ? String(range.start) : `${range.start}-${range.end}`;
		})
		.join(',');
}

function rangesOverlap(
	a: { start: number; end: number },
	b: { start: number; end: number },
): boolean {
	return a.start <= b.end && b.start <= a.end;
}

function protocolsOverlap(a: string, b: string): boolean {
	return a === b || a === 'TCP or UDP' || b === 'TCP or UDP';
}

function normalizeUrlKeyword(raw: string): string {
	let value = raw.trim();
	if (value.startsWith('http://') && value.length !== 7) {
		value = value.slice(7);
	} else if (value.startsWith('https://') && value.length !== 8) {
		value = value.slice(8);
	}
	let slash = value.indexOf('/');
	if (slash === 0) {
		let index = 1;
		while (index < value.length && value.charAt(index) === '/') index += 1;
		value = value.slice(index);
		slash = value.indexOf('/');
	}
	if (slash !== -1) value = value.slice(0, slash);
	return value;
}

function validateUrlKeyword(raw: string): string {
	const normalized = normalizeUrlKeyword(raw);
	if (!normalized) throw new RouterError('URL or keyword cannot be empty.', 'unsupported');
	if (hasControlChars(normalized) || /\s/.test(normalized) || normalized.includes(',')) {
		throw new RouterError(
			`"${raw.trim()}" is not a valid URL keyword. Use one keyword or domain without spaces or commas.`,
			'unsupported',
		);
	}
	if (normalized.length > 128) {
		throw new RouterError('URL keywords must be at most 128 characters.', 'unsupported');
	}
	return normalized.toLowerCase();
}

function parseUrlListInput(raw: string): string[] {
	const result: string[] = [];
	const seen = new Set<string>();
	const lines = raw.split(/\r?\n/);
	for (let index = 0; index < lines.length; index += 1) {
		const line = lines[index].trim();
		if (!line) continue;
		try {
			const normalized = validateUrlKeyword(line);
			if (!seen.has(normalized)) {
				seen.add(normalized);
				result.push(normalized);
			}
		} catch (error) {
			const message = error instanceof Error ? error.message : 'Invalid URL keyword.';
			throw new RouterError(`Line ${index + 1}: ${message}`, 'unsupported');
		}
	}
	return result;
}

function validateMode(value: string, label: string): AclMode {
	if (value === 'black' || value === 'white') return value;
	throw new RouterError(`Invalid ${label} mode.`, 'unsupported');
}

function decodeHalf(value: string | undefined): number {
	let numeric = Number(value ?? '0');
	if (!Number.isFinite(numeric)) numeric = 0;
	let mask = 0;
	for (let hour = 0; hour < 12; hour += 1) {
		const digit = Math.floor(numeric) % 4;
		if (digit === 3) mask |= 1 << hour;
		numeric = Math.floor(numeric / 4);
	}
	return mask;
}

function encodeHalf(mask: number): number {
	let value = 0;
	let factor = 1;
	for (let hour = 0; hour < 12; hour += 1) {
		if ((mask & (1 << hour)) !== 0) value += 3 * factor;
		factor *= 4;
	}
	return value;
}

function decodeSchedule(record: ActRecord | undefined): number[] {
	return SCHEDULE_DAYS.map(
		([am, pm]) => decodeHalf(attr(record, am)) | (decodeHalf(attr(record, pm)) << 12),
	);
}

function validateScheduleArray(schedule: unknown): number[] {
	if (!Array.isArray(schedule) || schedule.length !== 7) {
		throw new RouterError('Invalid parental control schedule.', 'unsupported');
	}
	const result = schedule.map((value) => {
		if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 0xffffff) {
			throw new RouterError('Invalid parental control schedule.', 'unsupported');
		}
		return value;
	});
	if (result.every((value) => value === 0)) {
		throw new RouterError(
			'Select at least one access hour for the parental control schedule.',
			'unsupported',
		);
	}
	return result;
}

export function parseScheduleInput(raw: string): number[] {
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		throw new RouterError('Invalid parental control schedule.', 'unsupported');
	}
	return validateScheduleArray(parsed);
}

function scheduleAttrs(entryName: string, schedule: number[]): Record<string, string | number> {
	const attrs: Record<string, string | number> = { isParentCtrl: 2, entryName };
	SCHEDULE_DAYS.forEach(([am, pm], day) => {
		const mask = (schedule[day] ?? 0) & 0xffffff;
		attrs[am] = encodeHalf(mask & 0xfff);
		attrs[pm] = encodeHalf((mask >> 12) & 0xfff);
	});
	return attrs;
}

function nameBeforeHash(value: string): string {
	const index = value.lastIndexOf('#');
	return index >= 0 ? value.slice(0, index) : value;
}

function macFromEntryName(entryName: string): string {
	const hash = entryName.indexOf('#');
	if (hash < 0) return '';
	const match = entryName.slice(hash + 1).match(/^([0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5})/);
	return match?.[1] ?? '';
}

interface RawEntry {
	stack: string;
	record: ActRecord;
}

function rawEntries(response: Record<string, ActRecord | ActRecord[]>, index: string): RawEntry[] {
	return recordsOf(response, index)
		.map((record) => ({ stack: attr(record, '__stack'), record }))
		.filter((item) => item.stack.length > 0);
}

/* -------------------------------------------------------------------------- */
/* Mock state                                                                  */
/* -------------------------------------------------------------------------- */

function hourMask(start: number, end: number): number {
	let mask = 0;
	for (let hour = start; hour < end; hour += 1) mask |= 1 << hour;
	return mask;
}

const mockInterfaces: WanInterface[] = [
	{
		id: 'ip:2,1,0',
		kind: 'ip',
		name: 'LTE Internet',
		stack: '2,1,0,0,0,0',
		eligible: true,
	},
];

const mockState: {
	interfaces: WanInterface[];
	virtualServers: VirtualServer[];
	portTriggers: PortTrigger[];
	acl: { enabled: boolean; mode: AclMode; defaultAction: string; rules: AclRule[] };
	parental: {
		enabled: boolean;
		urlFilterEnabled: boolean;
		urlMode: UrlListMode;
		urls: UrlLists;
		rules: ParentalRule[];
	};
} = {
	interfaces: mockInterfaces,
	virtualServers: [
		{
			id: 'ip:2,1,0,1,0,0',
			kind: 'ip',
			stack: '2,1,0,1,0,0',
			interfaceId: 'ip:2,1,0',
			interfaceName: 'LTE Internet',
			serviceName: 'HTTPS',
			protocol: 'TCP',
			externalPort: 443,
			externalPortEnd: 443,
			internalPort: 443,
			internalPortEnd: 443,
			internalClient: '192.168.1.10',
			enabled: true,
		},
		{
			id: 'ip:2,1,0,2,0,0',
			kind: 'ip',
			stack: '2,1,0,2,0,0',
			interfaceId: 'ip:2,1,0',
			interfaceName: 'LTE Internet',
			serviceName: 'Game server',
			protocol: 'UDP',
			externalPort: 27015,
			externalPortEnd: 27015,
			internalPort: 27015,
			internalPortEnd: 27015,
			internalClient: '192.168.1.20',
			enabled: false,
		},
	],
	portTriggers: [
		{
			id: 'ip:2,1,0,1,0,0',
			kind: 'ip',
			stack: '2,1,0,1,0,0',
			interfaceId: 'ip:2,1,0',
			interfaceName: 'LTE Internet',
			applicationName: 'Battle.net',
			triggerPort: 6112,
			triggerProtocol: 'TCP or UDP',
			openPort: '6112',
			openProtocol: 'TCP or UDP',
			enabled: true,
		},
		{
			id: 'ip:2,1,0,2,0,0',
			kind: 'ip',
			stack: '2,1,0,2,0,0',
			interfaceId: 'ip:2,1,0',
			interfaceName: 'LTE Internet',
			applicationName: 'Quick Time 4',
			triggerPort: 554,
			triggerProtocol: 'TCP or UDP',
			openPort: '6970-6999',
			openProtocol: 'TCP or UDP',
			enabled: true,
		},
	],
	acl: {
		enabled: true,
		mode: 'black',
		defaultAction: '1',
		rules: [
			{
				id: 'Kids tablet#AA:BB:CC:DD:EE:01_bl',
				entryName: 'Kids tablet#AA:BB:CC:DD:EE:01_bl',
				name: 'Kids tablet',
				mac: 'AA:BB:CC:DD:EE:01',
				kind: 'black',
				enabled: true,
			},
			{
				id: 'Office printer#AA:BB:CC:DD:EE:02_wl',
				entryName: 'Office printer#AA:BB:CC:DD:EE:02_wl',
				name: 'Office printer',
				mac: 'AA:BB:CC:DD:EE:02',
				kind: 'white',
				enabled: true,
			},
		],
	},
	parental: {
		enabled: true,
		urlFilterEnabled: true,
		urlMode: 'black',
		urls: {
			black: ['social.example', 'games.example'],
			white: ['school.example'],
		},
		rules: [
			{
				id: 'Kids tablet#AA:BB:CC:DD:EE:10',
				entryName: 'Kids tablet#AA:BB:CC:DD:EE:10',
				name: 'Kids tablet',
				description: 'Homework',
				mac: 'AA:BB:CC:DD:EE:10',
				enabled: true,
				schedule: [
					0,
					hourMask(16, 22),
					hourMask(16, 22),
					hourMask(16, 22),
					hourMask(16, 22),
					hourMask(16, 22),
					0,
				],
			},
			{
				id: 'Guest console#AA:BB:CC:DD:EE:11',
				entryName: 'Guest console#AA:BB:CC:DD:EE:11',
				name: 'Guest console',
				description: 'Bedtime',
				mac: 'AA:BB:CC:DD:EE:11',
				enabled: false,
				schedule: [
					hourMask(21, 24),
					hourMask(21, 24),
					hourMask(21, 24),
					hourMask(21, 24),
					hourMask(21, 24),
					hourMask(21, 24),
					hourMask(21, 24),
				],
			},
		],
	},
};

let mockCounter = 1;

function clone<T>(value: T): T {
	return JSON.parse(JSON.stringify(value)) as T;
}

function mockInterfacesCopy(): WanInterface[] {
	return clone(mockState.interfaces);
}

function mockInterfaceById(interfaceId: string): WanInterface {
	const found = mockState.interfaces.find((item) => item.id === interfaceId);
	if (!found) throw new RouterError('Selected WAN interface is not available.', 'unsupported');
	return found;
}

function getMockData(): FirewallExtraData {
	return {
		mode: 'mock',
		interfaces: mockInterfacesCopy(),
		interfacesError: null,
		virtualServers: { items: clone(mockState.virtualServers), error: null },
		portTriggers: { items: clone(mockState.portTriggers), error: null },
		acl: { ...clone(mockState.acl), error: null },
		parental: { ...clone(mockState.parental), error: null },
	};
}

/* -------------------------------------------------------------------------- */
/* Live reads                                                                  */
/* -------------------------------------------------------------------------- */

async function readWanInterfaces(client: RouterClient): Promise<WanInterface[]> {
	const acts: Act[] = WAN_KINDS.map((config) => ({
		type: ACT.GL,
		oid: config.connOid,
		attrs: config.connAttrs,
	}));
	const response = await client.actBatch(acts);
	const byId = new Map<string, WanInterface>();
	WAN_KINDS.forEach((config, index) => {
		for (const record of recordsOf(response, String(index))) {
			const stack = attr(record, '__stack');
			if (!stack) continue;
			const id = `${config.kind}:${stackPrefix(stack)}`;
			if (byId.has(id)) continue;
			const name = attr(record, 'name') || `${config.kind.toUpperCase()} WAN`;
			const enabled = attr(record, 'enable') === '1';
			const nat = attr(record, 'NATEnabled') === '1';
			const ipv4 = attr(record, 'X_TP_IPv4Enabled');
			const connectionType = attr(record, 'connectionType');
			const eligible =
				enabled &&
				nat &&
				(config.kind !== 'ip' || !connectionType || connectionType === 'IP_Routed') &&
				(ipv4 === '' || ipv4 === '1');
			byId.set(id, { id, kind: config.kind, name, stack, eligible });
		}
	});
	return [...byId.values()];
}

async function readVirtualServers(
	client: RouterClient,
	interfaces: WanInterface[],
): Promise<VirtualServer[]> {
	const acts: Act[] = WAN_KINDS.map((config) => ({
		type: ACT.GL,
		oid: config.mapOid,
		attrs: [
			'portMappingEnabled',
			'externalPort',
			config.extEndAttr,
			'portMappingProtocol',
			'internalPort',
			config.intEndAttr,
			'internalClient',
			'serviceName',
		],
	}));
	const response = await client.actBatch(acts);
	const names = interfaceNameMap(interfaces);
	const items: VirtualServer[] = [];
	WAN_KINDS.forEach((config, index) => {
		for (const record of recordsOf(response, String(index))) {
			const stack = attr(record, '__stack');
			if (!stack) continue;
			const interfaceId = `${config.kind}:${stackPrefix(stack)}`;
			const externalStart = Number(attr(record, 'externalPort')) || 0;
			const externalEndRaw = Number(attr(record, config.extEndAttr)) || 0;
			const externalEnd = externalEndRaw || externalStart;
			const externalStartNorm = externalStart || externalEnd;
			const internalStart = Number(attr(record, 'internalPort')) || 0;
			const internalEndRaw = Number(attr(record, config.intEndAttr)) || 0;
			const internalEnd = internalEndRaw || internalStart;
			const internalStartNorm = internalStart || internalEnd;
			items.push({
				id: `${config.kind}:${stack}`,
				kind: config.kind,
				stack,
				interfaceId,
				interfaceName: names.get(interfaceId) ?? `${config.kind.toUpperCase()} WAN`,
				serviceName: attr(record, 'serviceName'),
				protocol: attr(record, 'portMappingProtocol'),
				externalPort: externalStartNorm,
				externalPortEnd: externalEnd,
				internalPort: internalStartNorm,
				internalPortEnd: internalEnd,
				internalClient: attr(record, 'internalClient'),
				enabled: attr(record, 'portMappingEnabled') === '1',
			});
		}
	});
	return items;
}

async function readPortTriggers(
	client: RouterClient,
	interfaces: WanInterface[],
): Promise<PortTrigger[]> {
	const acts: Act[] = WAN_KINDS.map((config) => ({
		type: ACT.GL,
		oid: config.triggerOid,
		attrs: [
			'applicationName',
			'triggerPort',
			'triggerProtocol',
			'openPort',
			'openProtocol',
			'enable',
		],
	}));
	const response = await client.actBatch(acts);
	const names = interfaceNameMap(interfaces);
	const items: PortTrigger[] = [];
	WAN_KINDS.forEach((config, index) => {
		for (const record of recordsOf(response, String(index))) {
			const stack = attr(record, '__stack');
			if (!stack) continue;
			const interfaceId = `${config.kind}:${stackPrefix(stack)}`;
			items.push({
				id: `${config.kind}:${stack}`,
				kind: config.kind,
				stack,
				interfaceId,
				interfaceName: names.get(interfaceId) ?? `${config.kind.toUpperCase()} WAN`,
				applicationName: attr(record, 'applicationName'),
				triggerPort: Number(attr(record, 'triggerPort')) || 0,
				triggerProtocol: attr(record, 'triggerProtocol'),
				openPort: attr(record, 'openPort'),
				openProtocol: attr(record, 'openProtocol'),
				enabled: attr(record, 'enable') === '1',
			});
		}
	});
	return items;
}

interface RawAcl {
	fw: ActRecord | undefined;
	hosts: RawEntry[];
	rules: RawEntry[];
}

async function readRawAcl(client: RouterClient): Promise<RawAcl> {
	const response = await client.actBatch([
		{
			type: ACT.GET,
			oid: 'FIREWALL',
			attrs: ['enable', 'firewallMode', 'defaultAction'],
		},
		{
			type: ACT.GL,
			oid: 'INTERNAL_HOST',
			attrs: ['isParentCtrl', 'type', 'entryName', 'mac'],
		},
		{
			type: ACT.GL,
			oid: 'RULE',
			attrs: [
				'isParentCtrl',
				'ruleName',
				'internalHostRef',
				'externalHostRef',
				'scheduleRef',
				'action',
				'enable',
			],
		},
	]);
	return {
		fw: firstRecord(response, '0'),
		hosts: rawEntries(response, '1'),
		rules: rawEntries(response, '2'),
	};
}

function buildAclData(raw: RawAcl): {
	enabled: boolean;
	mode: AclMode;
	defaultAction: string;
	rules: AclRule[];
} {
	const hostByEntry = new Map<string, RawEntry>();
	for (const host of raw.hosts) {
		if (attr(host.record, 'isParentCtrl') === '2') continue;
		const entryName = attr(host.record, 'entryName');
		if (entryName && !hostByEntry.has(entryName)) hostByEntry.set(entryName, host);
	}
	const seen = new Set<string>();
	const rules: AclRule[] = [];
	for (const rule of raw.rules) {
		if (attr(rule.record, 'isParentCtrl') === '2') continue;
		const action = attr(rule.record, 'action');
		if (action !== '0' && action !== '1') continue;
		const entryName = attr(rule.record, 'internalHostRef');
		const host = hostByEntry.get(entryName);
		if (!host || seen.has(entryName)) continue;
		seen.add(entryName);
		const mac = normalizeMac(attr(host.record, 'mac')) || normalizeMac(macFromEntryName(entryName));
		rules.push({
			id: entryName,
			entryName,
			name: nameBeforeHash(entryName),
			mac,
			kind: action === '1' ? 'black' : 'white',
			enabled: attr(rule.record, 'enable') === '1',
		});
	}
	return {
		enabled: attr(raw.fw, 'enable') === '1',
		mode: attr(raw.fw, 'firewallMode') === '1' ? 'black' : 'white',
		defaultAction: attr(raw.fw, 'defaultAction'),
		rules,
	};
}

interface RawParental {
	fw: ActRecord | undefined;
	blackHost: ActRecord | undefined;
	whiteHost: ActRecord | undefined;
	urls: ActRecord[];
	rules: RawEntry[];
	schedules: RawEntry[];
	hosts: RawEntry[];
}

async function readRawParental(client: RouterClient): Promise<RawParental> {
	const response = await client.actBatch([
		{
			type: ACT.GET,
			oid: 'FIREWALL',
			attrs: ['enalbeParentCtrl', 'parentCtrlMode', 'enableUrlFilter'],
		},
		{
			type: ACT.GET,
			oid: 'EXTERNAL_HOST',
			stack: BLACK_EXTERNAL_STACK,
			attrs: ['entryName', 'urlIndexs'],
		},
		{
			type: ACT.GET,
			oid: 'EXTERNAL_HOST',
			stack: WHITE_EXTERNAL_STACK,
			attrs: ['entryName', 'urlIndexs'],
		},
		{
			type: ACT.GL,
			oid: 'URL_CFG',
			attrs: ['urlAddr'],
		},
		{
			type: ACT.GL,
			oid: 'RULE',
			attrs: [
				'isParentCtrl',
				'ruleName',
				'internalHostRef',
				'externalHostRef',
				'scheduleRef',
				'action',
				'enable',
				'protocol',
				'direction',
			],
		},
		{
			type: ACT.GL,
			oid: 'TASK_SCHEDULE',
			attrs: ['isParentCtrl', 'entryName', ...SCHEDULE_DAYS.flatMap(([am, pm]) => [am, pm])],
		},
		{
			type: ACT.GL,
			oid: 'INTERNAL_HOST',
			attrs: ['isParentCtrl', 'type', 'entryName', 'mac'],
		},
	]);
	return {
		fw: firstRecord(response, '0'),
		blackHost: firstRecord(response, '1'),
		whiteHost: firstRecord(response, '2'),
		urls: recordsOf(response, '3'),
		rules: rawEntries(response, '4'),
		schedules: rawEntries(response, '5'),
		hosts: rawEntries(response, '6'),
	};
}

function extractUrlList(host: ActRecord | undefined, urlRecords: ActRecord[]): string[] {
	if (!host) return [];
	const bits = attr(host, 'urlIndexs');
	if (!bits) return [];
	const result: string[] = [];
	for (let index = 0; index < urlRecords.length; index += 1) {
		if (bits.charAt(index) !== '1') continue;
		const address = attr(urlRecords[index], 'urlAddr');
		if (address) result.push(address);
	}
	return result;
}

function buildParentalData(raw: RawParental): {
	enabled: boolean;
	urlFilterEnabled: boolean;
	urlMode: UrlListMode;
	urls: UrlLists;
	rules: ParentalRule[];
} {
	const scheduleByEntry = new Map<string, RawEntry>();
	for (const schedule of raw.schedules) {
		const entryName = attr(schedule.record, 'entryName');
		if (entryName && !scheduleByEntry.has(entryName)) {
			scheduleByEntry.set(entryName, schedule);
		}
	}
	const ruleByRef = new Map<string, RawEntry>();
	for (const rule of raw.rules) {
		if (attr(rule.record, 'isParentCtrl') !== '2') continue;
		const ref = attr(rule.record, 'internalHostRef');
		if (ref && !ruleByRef.has(ref)) ruleByRef.set(ref, rule);
	}
	const seen = new Set<string>();
	const rules: ParentalRule[] = [];
	for (const host of raw.hosts) {
		if (attr(host.record, 'isParentCtrl') !== '2') continue;
		const entryName = attr(host.record, 'entryName');
		if (!entryName || seen.has(entryName)) continue;
		seen.add(entryName);
		const rule = ruleByRef.get(entryName);
		const schedule = scheduleByEntry.get(entryName);
		const mac = normalizeMac(attr(host.record, 'mac')) || normalizeMac(macFromEntryName(entryName));
		rules.push({
			id: entryName,
			entryName,
			name: nameBeforeHash(entryName),
			description: rule ? nameBeforeHash(attr(rule.record, 'ruleName')) : '',
			mac,
			enabled: rule ? attr(rule.record, 'enable') === '1' : false,
			schedule: decodeSchedule(schedule?.record),
		});
	}
	return {
		enabled: attr(raw.fw, 'enalbeParentCtrl') === '1',
		urlFilterEnabled: attr(raw.fw, 'enableUrlFilter') === '1',
		urlMode: attr(raw.fw, 'parentCtrlMode') === '1' ? 'black' : 'white',
		urls: {
			black: extractUrlList(raw.blackHost, raw.urls),
			white: extractUrlList(raw.whiteHost, raw.urls),
		},
		rules,
	};
}

export async function loadFirewallExtra(): Promise<FirewallExtraData> {
	const client = getRouterClient();
	if (client.mode === 'mock') return getMockData();

	let interfaces: WanInterface[] = [];
	let interfacesError: string | null = null;
	try {
		interfaces = await readWanInterfaces(client);
	} catch (error) {
		interfacesError = errorMessage(error);
	}

	const [virtualResult, triggerResult, aclResult, parentalResult] = await Promise.allSettled([
		readVirtualServers(client, interfaces),
		readPortTriggers(client, interfaces),
		readRawAcl(client).then(buildAclData),
		readRawParental(client).then(buildParentalData),
	]);

	return {
		mode: 'live',
		interfaces,
		interfacesError,
		virtualServers:
			virtualResult.status === 'fulfilled'
				? { items: virtualResult.value, error: null }
				: { items: [], error: errorMessage(virtualResult.reason) },
		portTriggers:
			triggerResult.status === 'fulfilled'
				? { items: triggerResult.value, error: null }
				: { items: [], error: errorMessage(triggerResult.reason) },
		acl:
			aclResult.status === 'fulfilled'
				? { ...aclResult.value, error: null }
				: {
						enabled: false,
						mode: 'black',
						defaultAction: '',
						rules: [],
						error: errorMessage(aclResult.reason),
					},
		parental:
			parentalResult.status === 'fulfilled'
				? { ...parentalResult.value, error: null }
				: {
						enabled: false,
						urlFilterEnabled: false,
						urlMode: 'black',
						urls: { black: [], white: [] },
						rules: [],
						error: errorMessage(parentalResult.reason),
					},
	};
}

/* -------------------------------------------------------------------------- */
/* Virtual servers                                                             */
/* -------------------------------------------------------------------------- */

export interface VirtualServerInput {
	id?: string;
	interfaceId: string;
	serviceName: string;
	protocol: string;
	externalPort: string;
	internalPort: string;
	internalClient: string;
	enabled: boolean;
}

function requireInterface(
	interfaces: WanInterface[],
	interfaceId: string,
	existingInterfaceId?: string,
): WanInterface {
	const found = interfaces.find((item) => item.id === interfaceId);
	if (!found) throw new RouterError('Selected WAN interface is not available.', 'unsupported');
	if (!found.eligible && found.id !== existingInterfaceId) {
		throw new RouterError(
			'The selected WAN interface is not enabled for NAT port forwarding.',
			'unsupported',
		);
	}
	return found;
}

function virtualServerAttrs(
	input: {
		protocol: FirewallProtocol;
		serviceName: string;
		enabled: boolean;
		externalPort: number;
		externalPortEnd: number;
		internalPort: number;
		internalPortEnd: number;
		internalClient: string;
	},
	kind: WanKind,
): string[] {
	const config = kindConfig(kind);
	return formatAttrs({
		internalClient: input.internalClient,
		portMappingProtocol: input.protocol,
		serviceName: input.serviceName,
		portMappingEnabled: input.enabled ? 1 : 0,
		externalPort: input.externalPort,
		[config.extEndAttr]: input.externalPortEnd,
		internalPort: input.internalPort,
		[config.intEndAttr]: input.internalPortEnd,
	});
}

export async function saveVirtualServer(input: VirtualServerInput): Promise<void> {
	const serviceName = validateText(input.serviceName, 'Service name', 15);
	const protocol = validateProtocol(input.protocol, 'Protocol');
	const external = parsePortRange(input.externalPort, 'External port');
	const internal =
		input.internalPort.trim() === ''
			? external
			: parsePortRange(input.internalPort, 'Internal port');
	const internalClient = input.internalClient.trim();
	if (!isValidIpv4(internalClient)) {
		throw new RouterError('Enter a valid internal IPv4 address.', 'unsupported');
	}
	const values = {
		protocol,
		serviceName,
		enabled: input.enabled,
		externalPort: external.start,
		externalPortEnd: external.end,
		internalPort: internal.start,
		internalPortEnd: internal.end,
		internalClient,
	};
	const client = getRouterClient();

	if (client.mode === 'mock') {
		const existing = input.id
			? mockState.virtualServers.find((item) => item.id === input.id)
			: undefined;
		if (input.id && !existing) {
			throw new RouterError('The port forwarding rule no longer exists.', 'unsupported');
		}
		const iface = mockInterfaceById(input.interfaceId);
		if (!iface.eligible && iface.id !== existing?.interfaceId) {
			throw new RouterError(
				'The selected WAN interface is not enabled for NAT port forwarding.',
				'unsupported',
			);
		}
		const clash = mockState.virtualServers.find(
			(item) =>
				item.id !== input.id &&
				protocolsOverlap(item.protocol, protocol) &&
				rangesOverlap(
					{ start: item.externalPort, end: item.externalPortEnd },
					{ start: external.start, end: external.end },
				),
		);
		if (clash) {
			throw new RouterError(
				`External port range overlaps the rule "${clash.serviceName || 'Unnamed'}".`,
				'unsupported',
			);
		}
		if (existing) {
			if (existing.interfaceId === iface.id) {
				Object.assign(existing, {
					serviceName,
					protocol,
					externalPort: external.start,
					externalPortEnd: external.end,
					internalPort: internal.start,
					internalPortEnd: internal.end,
					internalClient,
					enabled: input.enabled,
				});
			} else {
				mockCounter += 1;
				const stack = `${iface.stack.split(',').slice(0, 3).join(',')},${mockCounter},0,0`;
				Object.assign(existing, {
					id: `${iface.kind}:${stack}`,
					kind: iface.kind,
					stack,
					interfaceId: iface.id,
					interfaceName: iface.name,
					serviceName,
					protocol,
					externalPort: external.start,
					externalPortEnd: external.end,
					internalPort: internal.start,
					internalPortEnd: internal.end,
					internalClient,
					enabled: input.enabled,
				});
			}
		} else {
			mockCounter += 1;
			const stack = `${iface.stack.split(',').slice(0, 3).join(',')},${mockCounter},0,0`;
			mockState.virtualServers.push({
				id: `${iface.kind}:${stack}`,
				kind: iface.kind,
				stack,
				interfaceId: iface.id,
				interfaceName: iface.name,
				serviceName,
				protocol,
				externalPort: external.start,
				externalPortEnd: external.end,
				internalPort: internal.start,
				internalPortEnd: internal.end,
				internalClient,
				enabled: input.enabled,
			});
		}
		return;
	}

	const [interfaces, existingItems] = await Promise.all([
		readWanInterfaces(client),
		readVirtualServers(client, []),
	]);
	const existing = input.id ? existingItems.find((item) => item.id === input.id) : undefined;
	if (input.id && !existing) {
		throw new RouterError('The port forwarding rule no longer exists.', 'unsupported');
	}
	const clash = existingItems.find(
		(item) =>
			item.id !== input.id &&
			protocolsOverlap(item.protocol, protocol) &&
			rangesOverlap(
				{ start: item.externalPort, end: item.externalPortEnd },
				{ start: external.start, end: external.end },
			),
	);
	if (clash) {
		throw new RouterError(
			`External port range overlaps the rule "${clash.serviceName || 'Unnamed'}".`,
			'unsupported',
		);
	}
	const iface = requireInterface(interfaces, input.interfaceId, existing?.interfaceId);
	const attrs = virtualServerAttrs(values, iface.kind);
	if (!existing) {
		await client.actBatch([
			{
				type: ACT.ADD,
				oid: kindConfig(iface.kind).mapOid,
				pstack: iface.stack,
				attrs,
			},
		]);
		return;
	}
	if (existing.interfaceId === iface.id && existing.kind === iface.kind) {
		await client.actBatch([
			{
				type: ACT.SET,
				oid: kindConfig(existing.kind).mapOid,
				stack: existing.stack,
				attrs,
			},
		]);
		return;
	}
	await client.actBatch([
		{ type: ACT.DEL, oid: kindConfig(existing.kind).mapOid, stack: existing.stack },
		{
			type: ACT.ADD,
			oid: kindConfig(iface.kind).mapOid,
			pstack: iface.stack,
			attrs,
		},
	]);
}

export async function deleteVirtualServer(id: string): Promise<void> {
	const client = getRouterClient();
	if (client.mode === 'mock') {
		const index = mockState.virtualServers.findIndex((item) => item.id === id);
		if (index < 0) throw new RouterError('The port forwarding rule was not found.', 'unsupported');
		mockState.virtualServers.splice(index, 1);
		return;
	}
	const items = await readVirtualServers(client, []);
	const existing = items.find((item) => item.id === id);
	if (!existing) throw new RouterError('The port forwarding rule was not found.', 'unsupported');
	await client.actBatch([
		{ type: ACT.DEL, oid: kindConfig(existing.kind).mapOid, stack: existing.stack },
	]);
}

export async function toggleVirtualServer(id: string, enabled: boolean): Promise<void> {
	const client = getRouterClient();
	if (client.mode === 'mock') {
		const existing = mockState.virtualServers.find((item) => item.id === id);
		if (!existing) throw new RouterError('The port forwarding rule was not found.', 'unsupported');
		existing.enabled = enabled;
		return;
	}
	const items = await readVirtualServers(client, []);
	const existing = items.find((item) => item.id === id);
	if (!existing) throw new RouterError('The port forwarding rule was not found.', 'unsupported');
	await client.actBatch([
		{
			type: ACT.SET,
			oid: kindConfig(existing.kind).mapOid,
			stack: existing.stack,
			attrs: [`portMappingEnabled=${enabled ? 1 : 0}`],
		},
	]);
}

/* -------------------------------------------------------------------------- */
/* Port triggering                                                             */
/* -------------------------------------------------------------------------- */

export interface PortTriggerInput {
	id?: string;
	interfaceId: string;
	applicationName: string;
	triggerPort: string;
	triggerProtocol: string;
	openPort: string;
	openProtocol: string;
	enabled: boolean;
}

function portTriggerAttrs(input: {
	applicationName: string;
	triggerPort: number;
	triggerProtocol: FirewallProtocol;
	openPort: string;
	openProtocol: FirewallProtocol;
	enabled: boolean;
}): string[] {
	return formatAttrs({
		applicationName: input.applicationName,
		triggerPort: input.triggerPort,
		triggerProtocol: input.triggerProtocol,
		openPort: input.openPort,
		openProtocol: input.openProtocol,
		enable: input.enabled ? 1 : 0,
	});
}

export async function savePortTrigger(input: PortTriggerInput): Promise<void> {
	const applicationName = validateText(input.applicationName, 'Application name', 15);
	const triggerPort = parsePortNumber(input.triggerPort, 'Trigger port');
	const triggerProtocol = validateProtocol(input.triggerProtocol, 'Trigger protocol');
	const openPort = parseOpenPortList(input.openPort, 'Open port');
	const openProtocol = validateProtocol(input.openProtocol, 'Open protocol');
	const values = {
		applicationName,
		triggerPort,
		triggerProtocol,
		openPort,
		openProtocol,
		enabled: input.enabled,
	};
	const client = getRouterClient();

	if (client.mode === 'mock') {
		const existing = input.id
			? mockState.portTriggers.find((item) => item.id === input.id)
			: undefined;
		if (input.id && !existing) {
			throw new RouterError('The port triggering rule no longer exists.', 'unsupported');
		}
		const iface = mockInterfaceById(input.interfaceId);
		if (!iface.eligible && iface.id !== existing?.interfaceId) {
			throw new RouterError(
				'The selected WAN interface is not enabled for NAT port triggering.',
				'unsupported',
			);
		}
		const clash = mockState.portTriggers.find(
			(item) =>
				item.id !== input.id &&
				item.triggerPort === triggerPort &&
				item.openPort === openPort &&
				protocolsOverlap(item.triggerProtocol, triggerProtocol) &&
				protocolsOverlap(item.openProtocol, openProtocol),
		);
		if (clash) {
			throw new RouterError(
				`A matching port triggering rule already exists ("${clash.applicationName || 'Unnamed'}").`,
				'unsupported',
			);
		}
		if (existing) {
			if (existing.interfaceId === iface.id) {
				Object.assign(existing, {
					applicationName,
					triggerPort,
					triggerProtocol,
					openPort,
					openProtocol,
					enabled: input.enabled,
				});
			} else {
				mockCounter += 1;
				const stack = `${iface.stack.split(',').slice(0, 3).join(',')},${mockCounter},0,0`;
				Object.assign(existing, {
					id: `${iface.kind}:${stack}`,
					kind: iface.kind,
					stack,
					interfaceId: iface.id,
					interfaceName: iface.name,
					applicationName,
					triggerPort,
					triggerProtocol,
					openPort,
					openProtocol,
					enabled: input.enabled,
				});
			}
		} else {
			mockCounter += 1;
			const stack = `${iface.stack.split(',').slice(0, 3).join(',')},${mockCounter},0,0`;
			mockState.portTriggers.push({
				id: `${iface.kind}:${stack}`,
				kind: iface.kind,
				stack,
				interfaceId: iface.id,
				interfaceName: iface.name,
				applicationName,
				triggerPort,
				triggerProtocol,
				openPort,
				openProtocol,
				enabled: input.enabled,
			});
		}
		return;
	}

	const [interfaces, existingItems] = await Promise.all([
		readWanInterfaces(client),
		readPortTriggers(client, []),
	]);
	const existing = input.id ? existingItems.find((item) => item.id === input.id) : undefined;
	if (input.id && !existing) {
		throw new RouterError('The port triggering rule no longer exists.', 'unsupported');
	}
	const clash = existingItems.find(
		(item) =>
			item.id !== input.id &&
			item.triggerPort === triggerPort &&
			item.openPort === openPort &&
			protocolsOverlap(item.triggerProtocol, triggerProtocol) &&
			protocolsOverlap(item.openProtocol, openProtocol),
	);
	if (clash) {
		throw new RouterError(
			`A matching port triggering rule already exists ("${clash.applicationName || 'Unnamed'}").`,
			'unsupported',
		);
	}
	const iface = requireInterface(interfaces, input.interfaceId, existing?.interfaceId);
	const attrs = portTriggerAttrs(values);
	if (!existing) {
		await client.actBatch([
			{
				type: ACT.ADD,
				oid: kindConfig(iface.kind).triggerOid,
				pstack: iface.stack,
				attrs,
			},
		]);
		return;
	}
	if (existing.interfaceId === iface.id && existing.kind === iface.kind) {
		await client.actBatch([
			{
				type: ACT.SET,
				oid: kindConfig(existing.kind).triggerOid,
				stack: existing.stack,
				attrs,
			},
		]);
		return;
	}
	await client.actBatch([
		{ type: ACT.DEL, oid: kindConfig(existing.kind).triggerOid, stack: existing.stack },
		{
			type: ACT.ADD,
			oid: kindConfig(iface.kind).triggerOid,
			pstack: iface.stack,
			attrs,
		},
	]);
}

export async function deletePortTrigger(id: string): Promise<void> {
	const client = getRouterClient();
	if (client.mode === 'mock') {
		const index = mockState.portTriggers.findIndex((item) => item.id === id);
		if (index < 0) {
			throw new RouterError('The port triggering rule was not found.', 'unsupported');
		}
		mockState.portTriggers.splice(index, 1);
		return;
	}
	const items = await readPortTriggers(client, []);
	const existing = items.find((item) => item.id === id);
	if (!existing) throw new RouterError('The port triggering rule was not found.', 'unsupported');
	await client.actBatch([
		{ type: ACT.DEL, oid: kindConfig(existing.kind).triggerOid, stack: existing.stack },
	]);
}

export async function togglePortTrigger(id: string, enabled: boolean): Promise<void> {
	const client = getRouterClient();
	if (client.mode === 'mock') {
		const existing = mockState.portTriggers.find((item) => item.id === id);
		if (!existing) throw new RouterError('The port triggering rule was not found.', 'unsupported');
		existing.enabled = enabled;
		return;
	}
	const items = await readPortTriggers(client, []);
	const existing = items.find((item) => item.id === id);
	if (!existing) throw new RouterError('The port triggering rule was not found.', 'unsupported');
	await client.actBatch([
		{
			type: ACT.SET,
			oid: kindConfig(existing.kind).triggerOid,
			stack: existing.stack,
			attrs: [`enable=${enabled ? 1 : 0}`],
		},
	]);
}

/* -------------------------------------------------------------------------- */
/* Access control                                                              */
/* -------------------------------------------------------------------------- */

export interface AclRuleInput {
	originalId?: string;
	name: string;
	mac: string;
	kind: string;
	enabled: boolean;
}

export async function saveAclRule(input: AclRuleInput): Promise<void> {
	const name = validateName(input.name, 'Device name', 32);
	const mac = normalizeMac(input.mac);
	if (!isValidMac(mac)) throw new RouterError('Enter a valid MAC address.', 'unsupported');
	const kind = validateMode(input.kind, 'access control');
	const entryName = `${name}#${mac}_${kind === 'black' ? 'bl' : 'wl'}`;
	const action = kind === 'black' ? 1 : 0;
	const hostAttrs = formatAttrs({ type: 1, entryName, mac, isParentCtrl: 0 });
	const ruleAttrs = formatAttrs({
		isParentCtrl: 0,
		ruleName: entryName,
		internalHostRef: entryName,
		externalHostRef: '',
		scheduleRef: '',
		action,
		enable: input.enabled ? 1 : 0,
	});
	const client = getRouterClient();

	if (client.mode === 'mock') {
		const existing = input.originalId
			? mockState.acl.rules.find((item) => item.id === input.originalId)
			: undefined;
		if (input.originalId && !existing) {
			throw new RouterError('The access control rule no longer exists.', 'unsupported');
		}
		const clash = mockState.acl.rules.find(
			(item) => item.id !== input.originalId && item.kind === kind && item.mac === mac,
		);
		if (clash) {
			throw new RouterError(
				`A MAC-based rule for ${mac} already exists in the ${kind} list.`,
				'unsupported',
			);
		}
		if (existing) {
			Object.assign(existing, {
				id: entryName,
				entryName,
				name,
				mac,
				kind,
				enabled: input.enabled,
			});
		} else {
			mockState.acl.rules.push({
				id: entryName,
				entryName,
				name,
				mac,
				kind,
				enabled: input.enabled,
			});
		}
		return;
	}

	const raw = await readRawAcl(client);
	const data = buildAclData(raw);
	const existingHost = input.originalId
		? raw.hosts.find(
				(host) =>
					attr(host.record, 'entryName') === input.originalId &&
					attr(host.record, 'isParentCtrl') !== '2',
			)
		: undefined;
	if (input.originalId && !existingHost) {
		throw new RouterError('The access control rule no longer exists.', 'unsupported');
	}
	const clash = data.rules.find(
		(item) => item.id !== input.originalId && item.kind === kind && item.mac === mac,
	);
	if (clash) {
		throw new RouterError(
			`A MAC-based rule for ${mac} already exists in the ${kind} list.`,
			'unsupported',
		);
	}
	const nameClash = raw.hosts.some(
		(host) =>
			attr(host.record, 'entryName') === entryName &&
			attr(host.record, 'entryName') !== input.originalId,
	);
	if (nameClash) {
		throw new RouterError('A device entry with this name and MAC already exists.', 'unsupported');
	}
	const existingRules = input.originalId
		? raw.rules.filter(
				(rule) =>
					attr(rule.record, 'internalHostRef') === input.originalId &&
					attr(rule.record, 'isParentCtrl') !== '2' &&
					['0', '1'].includes(attr(rule.record, 'action')),
			)
		: [];
	if (!existingHost) {
		await client.actBatch([
			{ type: ACT.ADD, oid: 'INTERNAL_HOST', attrs: hostAttrs },
			{ type: ACT.ADD, oid: 'RULE', attrs: ruleAttrs },
		]);
		return;
	}
	const acts: Act[] = [
		{ type: ACT.SET, oid: 'INTERNAL_HOST', stack: existingHost.stack, attrs: hostAttrs },
	];
	if (existingRules.length > 0) {
		for (const rule of existingRules) {
			acts.push({ type: ACT.SET, oid: 'RULE', stack: rule.stack, attrs: ruleAttrs });
		}
	} else {
		acts.push({ type: ACT.ADD, oid: 'RULE', attrs: ruleAttrs });
	}
	await client.actBatch(acts);
}

export async function deleteAclRule(id: string): Promise<void> {
	const client = getRouterClient();
	if (client.mode === 'mock') {
		const before = mockState.acl.rules.length;
		mockState.acl.rules = mockState.acl.rules.filter((item) => item.id !== id);
		if (mockState.acl.rules.length === before) {
			throw new RouterError('The access control rule was not found.', 'unsupported');
		}
		return;
	}
	const raw = await readRawAcl(client);
	const host = raw.hosts.find(
		(item) => attr(item.record, 'entryName') === id && attr(item.record, 'isParentCtrl') !== '2',
	);
	if (!host) throw new RouterError('The access control rule was not found.', 'unsupported');
	const rules = raw.rules.filter(
		(rule) =>
			attr(rule.record, 'internalHostRef') === id && attr(rule.record, 'isParentCtrl') !== '2',
	);
	const acts: Act[] = [
		...rules.map((rule) => ({ type: ACT.DEL, oid: 'RULE', stack: rule.stack })),
		{ type: ACT.DEL, oid: 'INTERNAL_HOST', stack: host.stack },
	];
	await client.actBatch(acts);
}

export async function toggleAclRule(id: string, enabled: boolean): Promise<void> {
	const client = getRouterClient();
	if (client.mode === 'mock') {
		const existing = mockState.acl.rules.find((item) => item.id === id);
		if (!existing) throw new RouterError('The access control rule was not found.', 'unsupported');
		existing.enabled = enabled;
		return;
	}
	const raw = await readRawAcl(client);
	const rules = raw.rules.filter(
		(rule) =>
			attr(rule.record, 'internalHostRef') === id &&
			attr(rule.record, 'isParentCtrl') !== '2' &&
			['0', '1'].includes(attr(rule.record, 'action')),
	);
	if (rules.length === 0) {
		throw new RouterError('The access control rule was not found.', 'unsupported');
	}
	await client.actBatch(
		rules.map((rule) => ({
			type: ACT.SET,
			oid: 'RULE',
			stack: rule.stack,
			attrs: [`enable=${enabled ? 1 : 0}`],
		})),
	);
}

export async function saveAclSettings(input: { enabled: boolean; mode: string }): Promise<void> {
	const mode = validateMode(input.mode, 'access control');
	const client = getRouterClient();
	if (client.mode === 'mock') {
		mockState.acl.enabled = input.enabled;
		mockState.acl.mode = mode;
		return;
	}
	await client.actBatch([
		{
			type: ACT.SET,
			oid: 'FIREWALL',
			attrs: [`enable=${input.enabled ? 1 : 0}`, `firewallMode=${mode === 'black' ? 1 : 0}`],
		},
		{
			type: ACT.SET,
			oid: 'IP6_FIREWALL',
			attrs: [`enable=${input.enabled ? 1 : 0}`],
		},
	]);
}

export async function loadAclState(): Promise<FirewallExtraData['acl']> {
	const client = getRouterClient();
	if (client.mode === 'mock') {
		return { ...clone(mockState.acl), error: null };
	}
	try {
		const data = buildAclData(await readRawAcl(client));
		return { ...data, error: null };
	} catch (error) {
		return {
			enabled: false,
			mode: 'black',
			defaultAction: '',
			rules: [],
			error: errorMessage(error),
		};
	}
}

function truncateUtf8(value: string, maxLength: number): string {
	let result = '';
	for (const char of value) {
		const next = result + char;
		if (next.length > maxLength || utf8Length(next) > maxLength) break;
		result = next;
	}
	return result;
}

function sanitizeAclRuleName(raw: string | undefined, mac: string): string {
	let replaced = '';
	for (const char of raw ?? '') {
		const code = char.charCodeAt(0);
		if (code <= 0x1f || code === 0x7f || '\\/"*?<>|&:'.includes(char)) {
			replaced += ' ';
		} else {
			replaced += char;
		}
	}
	const cleaned = replaced.replace(/\s+/g, ' ').trim();
	const fallback = mac.replace(/[^0-9A-Fa-f]/g, '') || 'Device';
	const value = cleaned || fallback;
	return truncateUtf8(value, 32).trim() || 'Device';
}

export interface DeviceBlockingInput {
	mac: string;
	blocked: boolean;
	name?: string;
}

/**
 * Block or unblock one device using the router's active access-control mode.
 *
 * Blacklist mode: blocked devices have an enabled blacklist rule.
 * Whitelist mode: allowed devices have an enabled whitelist rule, so every
 * other device is blocked. Only rules for the requested MAC are touched.
 */
export async function setDeviceBlocked(input: DeviceBlockingInput): Promise<void> {
	const mac = normalizeMac(input.mac);
	if (!isValidMac(mac)) throw new RouterError('Enter a valid MAC address.', 'unsupported');

	const acl = await loadAclState();
	if (acl.error) {
		throw new RouterError(`Could not read access control rules: ${acl.error}`, 'unsupported');
	}
	if (!acl.enabled) {
		throw new RouterError(
			'Access control is disabled. Enable it on the Firewall page first.',
			'unsupported',
		);
	}

	const activeKind: AclMode = acl.mode === 'black' ? 'black' : 'white';
	const matching = acl.rules.filter(
		(rule) => normalizeMac(rule.mac) === mac && rule.kind === activeKind,
	);
	// In blacklist mode a rule blocks the device; in whitelist mode a rule allows it.
	const shouldEnable = activeKind === 'black' ? input.blocked : !input.blocked;

	if (shouldEnable) {
		if (matching.some((rule) => rule.enabled)) return;
		const disabled = matching.find((rule) => !rule.enabled);
		if (disabled) {
			await toggleAclRule(disabled.id, true);
			return;
		}
		const sameMacRule = acl.rules.find((rule) => normalizeMac(rule.mac) === mac && rule.name);
		const name = sanitizeAclRuleName(input.name || sameMacRule?.name, mac);
		await saveAclRule({ name, mac, kind: activeKind, enabled: true });
		return;
	}

	for (const rule of matching.filter((item) => item.enabled)) {
		await toggleAclRule(rule.id, false);
	}
}

/* -------------------------------------------------------------------------- */
/* Parental controls                                                           */
/* -------------------------------------------------------------------------- */

export interface ParentalRuleInput {
	originalId?: string;
	name: string;
	description: string;
	mac: string;
	enabled: boolean;
	schedule: number[];
}

export async function saveParentalRule(input: ParentalRuleInput): Promise<void> {
	const name = validateName(input.name, 'Device name', 32);
	const description = validateName(input.description, 'Description', 15);
	const mac = normalizeMac(input.mac);
	if (!isValidMac(mac)) throw new RouterError('Enter a valid MAC address.', 'unsupported');
	const schedule = validateScheduleArray(input.schedule);
	const entryName = `${name}#${mac}`;
	const ruleName = `${description}#${mac}`;
	const client = getRouterClient();

	if (client.mode === 'mock') {
		const existing = input.originalId
			? mockState.parental.rules.find((item) => item.id === input.originalId)
			: undefined;
		if (input.originalId && !existing) {
			throw new RouterError('The parental control rule no longer exists.', 'unsupported');
		}
		const clash = mockState.parental.rules.find(
			(item) => item.id !== input.originalId && item.mac === mac,
		);
		if (clash) {
			throw new RouterError(`A parental control rule for ${mac} already exists.`, 'unsupported');
		}
		const values = {
			id: entryName,
			entryName,
			name,
			description,
			mac,
			enabled: input.enabled,
			schedule: [...schedule],
		};
		if (existing) Object.assign(existing, values);
		else mockState.parental.rules.push(values);
		return;
	}

	const raw = await readRawParental(client);
	const existingHost = input.originalId
		? raw.hosts.find(
				(host) =>
					attr(host.record, 'entryName') === input.originalId &&
					attr(host.record, 'isParentCtrl') === '2',
			)
		: undefined;
	if (input.originalId && !existingHost) {
		throw new RouterError('The parental control rule no longer exists.', 'unsupported');
	}
	const macClash = raw.hosts.some((host) => {
		if (attr(host.record, 'isParentCtrl') !== '2') return false;
		const hostEntry = attr(host.record, 'entryName');
		if (hostEntry === input.originalId) return false;
		const hostMac =
			normalizeMac(attr(host.record, 'mac')) || normalizeMac(macFromEntryName(hostEntry));
		return hostMac === mac;
	});
	if (macClash) {
		throw new RouterError(`A parental control rule for ${mac} already exists.`, 'unsupported');
	}
	const nameClash = raw.hosts.some(
		(host) =>
			attr(host.record, 'entryName') === entryName &&
			attr(host.record, 'entryName') !== input.originalId,
	);
	if (nameClash) {
		throw new RouterError('A device entry with this name and MAC already exists.', 'unsupported');
	}
	const fwModeBlack = attr(raw.fw, 'parentCtrlMode') === '1';
	const externalHostRef = fwModeBlack
		? attr(raw.blackHost, 'entryName')
		: attr(raw.whiteHost, 'entryName');
	const hostAttrs = formatAttrs({ isParentCtrl: 2, type: 1, entryName, mac });
	const schedulePatch = scheduleAttrs(entryName, schedule);
	const ruleAttrs = formatAttrs({
		ruleName,
		isParentCtrl: 2,
		enable: input.enabled ? 1 : 0,
		action: fwModeBlack ? 1 : 0,
		protocol: 0,
		direction: 1,
		internalHostRef: entryName,
		externalHostRef,
		scheduleRef: entryName,
	});

	if (!existingHost) {
		await client.actBatch([
			{ type: ACT.ADD, oid: 'INTERNAL_HOST', attrs: hostAttrs },
			{ type: ACT.ADD, oid: 'TASK_SCHEDULE', attrs: formatAttrs(schedulePatch) },
			{ type: ACT.ADD, oid: 'RULE', attrs: ruleAttrs },
		]);
		return;
	}
	const existingRule = raw.rules.find(
		(rule) =>
			attr(rule.record, 'internalHostRef') === input.originalId &&
			attr(rule.record, 'isParentCtrl') === '2',
	);
	const existingSchedule = raw.schedules.find(
		(scheduleItem) => attr(scheduleItem.record, 'entryName') === input.originalId,
	);
	const acts: Act[] = [
		{ type: ACT.SET, oid: 'INTERNAL_HOST', stack: existingHost.stack, attrs: hostAttrs },
		existingSchedule
			? {
					type: ACT.SET,
					oid: 'TASK_SCHEDULE',
					stack: existingSchedule.stack,
					attrs: formatAttrs(schedulePatch),
				}
			: { type: ACT.ADD, oid: 'TASK_SCHEDULE', attrs: formatAttrs(schedulePatch) },
		existingRule
			? { type: ACT.SET, oid: 'RULE', stack: existingRule.stack, attrs: ruleAttrs }
			: { type: ACT.ADD, oid: 'RULE', attrs: ruleAttrs },
	];
	await client.actBatch(acts);
}

export async function deleteParentalRule(id: string): Promise<void> {
	const client = getRouterClient();
	if (client.mode === 'mock') {
		const before = mockState.parental.rules.length;
		mockState.parental.rules = mockState.parental.rules.filter((item) => item.id !== id);
		if (mockState.parental.rules.length === before) {
			throw new RouterError('The parental control rule was not found.', 'unsupported');
		}
		return;
	}
	const raw = await readRawParental(client);
	const host = raw.hosts.find(
		(item) => attr(item.record, 'entryName') === id && attr(item.record, 'isParentCtrl') === '2',
	);
	if (!host) throw new RouterError('The parental control rule was not found.', 'unsupported');
	const rules = raw.rules.filter((rule) => attr(rule.record, 'internalHostRef') === id);
	const schedules = raw.schedules.filter((schedule) => attr(schedule.record, 'entryName') === id);
	const acts: Act[] = [
		...rules.map((rule) => ({ type: ACT.DEL, oid: 'RULE', stack: rule.stack })),
		...schedules.map((schedule) => ({
			type: ACT.DEL,
			oid: 'TASK_SCHEDULE',
			stack: schedule.stack,
		})),
		{ type: ACT.DEL, oid: 'INTERNAL_HOST', stack: host.stack },
	];
	await client.actBatch(acts);
}

export async function toggleParentalRule(id: string, enabled: boolean): Promise<void> {
	const client = getRouterClient();
	if (client.mode === 'mock') {
		const existing = mockState.parental.rules.find((item) => item.id === id);
		if (!existing) throw new RouterError('The parental control rule was not found.', 'unsupported');
		existing.enabled = enabled;
		return;
	}
	const raw = await readRawParental(client);
	const rules = raw.rules.filter(
		(rule) =>
			attr(rule.record, 'internalHostRef') === id && attr(rule.record, 'isParentCtrl') === '2',
	);
	if (rules.length === 0) {
		throw new RouterError('The parental control rule was not found.', 'unsupported');
	}
	await client.actBatch(
		rules.map((rule) => ({
			type: ACT.SET,
			oid: 'RULE',
			stack: rule.stack,
			attrs: [`enable=${enabled ? 1 : 0}`],
		})),
	);
}

export async function saveParentalSettings(input: {
	parentalEnabled: boolean;
	urlFilterEnabled: boolean;
}): Promise<void> {
	const client = getRouterClient();
	if (client.mode === 'mock') {
		mockState.parental.enabled = input.parentalEnabled;
		mockState.parental.urlFilterEnabled = input.urlFilterEnabled;
		return;
	}
	await client.actBatch([
		{
			type: ACT.SET,
			oid: 'FIREWALL',
			attrs: [
				`enalbeParentCtrl=${input.parentalEnabled ? 1 : 0}`,
				`enableUrlFilter=${input.urlFilterEnabled ? 1 : 0}`,
			],
		},
	]);
}

export async function saveParentalUrlMode(modeInput: string): Promise<void> {
	const mode = validateMode(modeInput, 'URL filter');
	const client = getRouterClient();
	if (client.mode === 'mock') {
		mockState.parental.urlMode = mode;
		return;
	}
	await client.actBatch([
		{
			type: ACT.SET,
			oid: 'FIREWALL',
			attrs: [`parentCtrlMode=${mode === 'black' ? 1 : 0}`],
		},
	]);
}

export async function saveParentalUrls(modeInput: string, urlsInput: string): Promise<void> {
	const mode = validateMode(modeInput, 'URL filter');
	const nextUrls = parseUrlListInput(urlsInput);
	const stack = mode === 'black' ? BLACK_EXTERNAL_STACK : WHITE_EXTERNAL_STACK;
	const client = getRouterClient();

	if (client.mode === 'mock') {
		mockState.parental.urls[mode] = nextUrls;
		return;
	}

	const raw = await readRawParental(client);
	const current = extractUrlList(mode === 'black' ? raw.blackHost : raw.whiteHost, raw.urls);
	const currentByKey = new Map<string, string>();
	for (const url of current) {
		const key = url.toLowerCase();
		if (!currentByKey.has(key)) currentByKey.set(key, url);
	}
	const nextSet = new Set(nextUrls);
	const acts: Act[] = [];
	for (const [key, original] of currentByKey) {
		if (nextSet.has(key)) continue;
		acts.push({
			type: ACT.SET,
			oid: 'EXTERNAL_HOST',
			stack,
			attrs: formatAttrs({ addUrl: 0, tmpUrl: original }),
		});
	}
	for (const url of nextUrls) {
		if (currentByKey.has(url)) continue;
		acts.push({
			type: ACT.SET,
			oid: 'EXTERNAL_HOST',
			stack,
			attrs: formatAttrs({ type: 2, addUrl: 1, tmpUrl: url }),
		});
	}
	if (acts.length > 0) await client.actBatch(acts);
}
