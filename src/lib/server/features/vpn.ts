import type { RouterMode } from '../../types';
import {
	ACT,
	attr,
	escapeActAttr,
	firstRecord,
	recordsOf,
	type Act,
	type ActRecord,
} from '../router/act';
import type { RouterClient } from '../router/client';
import { RouterError, RouterProtocolError } from '../router/errors';
import { isValidIpv4, isValidMac, normalizeMac } from '../router/protocol';

export const VPN_FEATURES = {
	openVpnServer: true,
	pptpServer: false,
	l2tpServer: false,
	ipsecServer: false,
	vpnClient: true,
	openVpnClient: true,
	pptpClient: true,
	l2tpClient: true,
	wireguardClient: false,
	clientDevices: true,
} as const;

export type VpnClientType = 'openvpn' | 'pptp' | 'l2tp';
export type PptpEncryption = 'auto' | 'max' | 'none';

export interface OpenVpnServerConfig {
	enabled: boolean;
	proto: 'UDP' | 'TCP';
	port: number;
	subnetAddress: string;
	subnetMask: string;
	access: 1 | 2;
	certificateReady: boolean;
	certificateGenerating: boolean;
}

export interface VpnClientEntry {
	id: string;
	type: VpnClientType;
	stack: string;
	description: string;
	status: string;
	enabled: boolean;
	killSwitch: boolean;
	username: string;
	hasPassword: boolean;
	server?: string;
	encryption?: PptpEncryption;
	manual?: boolean;
}

export interface VpnClientDevice {
	stack: string;
	type: string;
	deviceName: string;
	mac: string;
	enabled: boolean;
}

export interface VpnData {
	mode: RouterMode;
	fetchedAt: string;
	features: typeof VPN_FEATURES;
	openVpnServer: OpenVpnServerConfig;
	clientEnabled: boolean;
	clients: VpnClientEntry[];
	devices: VpnClientDevice[];
	warnings: string[];
}

export interface OpenVpnServerInput {
	enabled: boolean;
	proto: string;
	port: number | string;
	subnetAddress: string;
	subnetMask: string;
	access: number | string;
}

export interface VpnClientSaveInput {
	mode: 'add' | 'edit';
	type: string;
	stack?: string;
	description: string;
	enabled: boolean;
	killSwitch: boolean;
	username: string;
	password: string;
	server: string;
	encryption: string;
}

interface RawVpnClient {
	type: VpnClientType;
	stack: string;
	description: string;
	status: string;
	enabled: boolean;
	killSwitch: boolean;
	username: string;
	password: string;
	serverIpOrName: string;
	encryption: string;
	manual: boolean;
}

interface MockVpnState {
	openVpn: OpenVpnServerConfig;
	clientEnabled: boolean;
	clients: RawVpnClient[];
	devices: VpnClientDevice[];
}

const CLIENT_OIDS: Record<VpnClientType, string> = {
	openvpn: 'OPENVPN_CLIENT',
	pptp: 'PPTPVPN_CLIENT',
	l2tp: 'L2TPV2VPN_CLIENT',
};

const CLIENT_ATTRS: Record<VpnClientType, string[]> = {
	openvpn: [
		'enable',
		'enableKillSwitch',
		'status',
		'description',
		'username',
		'password',
		'manual',
	],
	pptp: [
		'enable',
		'enableKillSwitch',
		'status',
		'description',
		'username',
		'password',
		'serverIpOrName',
		'encryption',
	],
	l2tp: [
		'enable',
		'enableKillSwitch',
		'status',
		'description',
		'username',
		'password',
		'serverIpOrName',
	],
};

const DEVICE_OID = 'VPNCLIENT_DEVICELIST';
const DEVICE_ATTRS = ['type', 'deviceName', 'MACAddress', 'enable'];
const STACK_PATTERN = /^\d+(?:,\d+){5}$/;
const TEXT_PATTERN = /^[a-zA-Z0-9`~=@!:|*+;,."\\/#$%[\]^()_'{} @&-]{1,64}$/;
const DOMAIN_PATTERN = /^([a-zA-Z\d]([a-zA-Z\d-]{0,61}[a-zA-Z\d])?\.)+[a-zA-Z]{2,26}$/;
const FORBIDDEN_OPENVPN_PORTS = new Set([
	21, 53, 70, 80, 119, 110, 1701, 1723, 25, 1080, 23, 33344, 20005, 1900, 20002, 7547, 139, 445,
	7505,
]);

const MOCK_KEY = Symbol.for('router-dashboard.vpn-mock-state');

function mockState(): MockVpnState {
	const globalState = globalThis as typeof globalThis & { [MOCK_KEY]?: MockVpnState };
	if (!globalState[MOCK_KEY]) globalState[MOCK_KEY] = createMockState();
	return globalState[MOCK_KEY];
}

function createMockState(): MockVpnState {
	return {
		openVpn: {
			enabled: true,
			proto: 'UDP',
			port: 1194,
			subnetAddress: '10.8.0.0',
			subnetMask: '255.255.255.0',
			access: 1,
			certificateReady: true,
			certificateGenerating: false,
		},
		clientEnabled: true,
		clients: [
			{
				type: 'openvpn',
				stack: '1,0,0,0,0,0',
				description: 'Home office OpenVPN',
				status: 'Connected',
				enabled: true,
				killSwitch: true,
				username: 'demo',
				password: 'demo-openvpn-password',
				serverIpOrName: '',
				encryption: 'auto',
				manual: false,
			},
			{
				type: 'openvpn',
				stack: '2,0,0,0,0,0',
				description: 'Backup tunnel',
				status: 'Disconnected',
				enabled: false,
				killSwitch: false,
				username: '',
				password: '',
				serverIpOrName: '',
				encryption: 'auto',
				manual: false,
			},
			{
				type: 'pptp',
				stack: '1,0,0,0,0,0',
				description: 'Old office PPTP',
				status: 'Disconnected',
				enabled: false,
				killSwitch: false,
				username: 'demo',
				password: 'demo-pptp-password',
				serverIpOrName: 'vpn.example.net',
				encryption: 'max',
				manual: false,
			},
			{
				type: 'l2tp',
				stack: '1,0,0,0,0,0',
				description: 'Travel L2TP',
				status: 'Disconnected',
				enabled: false,
				killSwitch: true,
				username: 'demo',
				password: 'demo-l2tp-password',
				serverIpOrName: '203.0.113.10',
				encryption: 'auto',
				manual: false,
			},
		],
		devices: [
			{
				stack: '1,0,0,0,0,0',
				type: 'Wi-Fi',
				deviceName: 'demo-laptop',
				mac: '3C:22:FB:8A:11:01',
				enabled: true,
			},
			{
				stack: '2,0,0,0,0,0',
				type: 'Ethernet',
				deviceName: 'nas-home',
				mac: '24:5E:BE:70:19:88',
				enabled: true,
			},
			{
				stack: '3,0,0,0,0,0',
				type: 'Wi-Fi',
				deviceName: 'demo-phone',
				mac: 'A8:51:AB:22:74:9C',
				enabled: false,
			},
		],
	};
}

export function resetMockVpnState(): void {
	(globalThis as typeof globalThis & { [MOCK_KEY]?: MockVpnState })[MOCK_KEY] = createMockState();
}

function unsupported(message: string, hint?: string): RouterError {
	return new RouterError(message, 'unsupported', hint ? { hint } : {});
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function ipv4ToNumber(ip: string): number {
	return ip.split('.').reduce((acc, part) => ((acc << 8) | Number(part)) >>> 0, 0);
}

function isContiguousMask(mask: number): boolean {
	const inverted = ~mask >>> 0;
	return ((inverted + 1) & inverted) === 0;
}

function normalizeEncryption(value: string): PptpEncryption {
	return value === 'max' || value === 'none' ? value : 'auto';
}

function normalizeStatus(value: string): string {
	const lower = value.trim().toLowerCase();
	if (lower === 'connected') return 'Connected';
	if (lower === 'connecting') return 'Connecting';
	if (lower === 'disconnected') return 'Disconnected';
	return value.trim() || 'Disconnected';
}

export function isValidStack(value: string | undefined): value is string {
	return typeof value === 'string' && STACK_PATTERN.test(value);
}

function assertStack(value: string | undefined): string {
	if (!isValidStack(value)) {
		throw unsupported('Invalid VPN profile reference. Refresh the page and try again.');
	}
	return value;
}

function parseClientType(value: string): VpnClientType {
	if (value === 'openvpn' || value === 'pptp' || value === 'l2tp') return value;
	throw unsupported('Invalid VPN client type.');
}

function validateText(label: string, value: string, options: { required?: boolean } = {}): string {
	if (options.required && value.length === 0) {
		throw unsupported(`${label} is required.`);
	}
	if (value.length > 64) {
		throw unsupported(`${label} must be 64 characters or fewer.`);
	}
	if (value.length > 0 && !TEXT_PATTERN.test(value)) {
		throw unsupported(
			`${label} contains unsupported characters. Use letters, numbers, spaces and common punctuation.`,
		);
	}
	return value;
}

function validateServer(value: string): string {
	if (!value) throw unsupported('VPN server is required.');
	const ip = isValidIpv4(value) && !value.startsWith('0');
	if (!ip && !DOMAIN_PATTERN.test(value)) {
		throw unsupported(
			'Enter a valid VPN server IPv4 address or hostname (for example vpn.example.net).',
		);
	}
	return value;
}

function validateOpenVpnServerInput(input: OpenVpnServerInput): {
	enabled: boolean;
	proto: 'UDP' | 'TCP';
	port: number;
	subnetAddress: string;
	subnetMask: string;
	access: 1 | 2;
} {
	const protoRaw = input.proto.trim().toUpperCase();
	if (protoRaw !== 'UDP' && protoRaw !== 'TCP') {
		throw unsupported('Service type must be UDP or TCP.');
	}
	const proto = protoRaw as 'UDP' | 'TCP';

	const portRaw = typeof input.port === 'string' ? input.port.trim() : String(input.port);
	const port = Number(portRaw);
	if (!/^\d+$/.test(portRaw) || !Number.isInteger(port) || port < 1024 || port > 65534) {
		throw unsupported('Service port must be between 1024 and 65534.');
	}
	if (FORBIDDEN_OPENVPN_PORTS.has(port)) {
		throw unsupported(`Port ${port} is reserved for another router service. Choose another port.`);
	}

	const subnetAddress = input.subnetAddress.trim();
	if (
		!isValidIpv4(subnetAddress) ||
		subnetAddress === '0.0.0.0' ||
		subnetAddress === '255.255.255.255'
	) {
		throw unsupported('Enter a valid VPN subnet IPv4 address.');
	}

	const subnetMask = input.subnetMask.trim();
	if (!isValidIpv4(subnetMask)) {
		throw unsupported('Enter a valid VPN subnet mask.');
	}
	const maskNumber = ipv4ToNumber(subnetMask);
	if (
		!isContiguousMask(maskNumber) ||
		maskNumber > ipv4ToNumber('255.255.255.240') ||
		maskNumber < ipv4ToNumber('255.255.0.0')
	) {
		throw unsupported('VPN subnet mask must be between 255.255.0.0 and 255.255.255.240.');
	}
	const subnetNumber = ipv4ToNumber(subnetAddress);
	if ((subnetNumber & maskNumber) >>> 0 !== subnetNumber) {
		throw unsupported('VPN subnet address is not the network address for that subnet mask.');
	}

	const accessRaw = String(input.access).trim();
	if (accessRaw !== '1' && accessRaw !== '2') {
		throw unsupported('Client access must be Home Network Only or Internet and Home Network.');
	}

	return {
		enabled: input.enabled,
		proto,
		port,
		subnetAddress,
		subnetMask,
		access: accessRaw === '2' ? 2 : 1,
	};
}

function parseOpenVpnServer(record: ActRecord | undefined): OpenVpnServerConfig {
	if (!record) {
		throw new RouterProtocolError('OpenVPN server configuration was not reported.');
	}
	const protoRaw = attr(record, 'proto', 'UDP').toUpperCase();
	const proto: 'UDP' | 'TCP' = protoRaw === 'TCP' ? 'TCP' : 'UDP';
	const parsedPort = Number(attr(record, 'port'));
	const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 1194;
	const access: 1 | 2 = attr(record, 'access') === '2' ? 2 : 1;
	const caGenerating = Number(attr(record, 'caGenerating', '0'));
	return {
		enabled: attr(record, 'enable') === '1',
		proto,
		port,
		subnetAddress: attr(record, 'subnetAddress') || '10.8.0.0',
		subnetMask: attr(record, 'subnetMask') || '255.255.255.0',
		access,
		certificateReady: caGenerating === 1,
		certificateGenerating: caGenerating === 2,
	};
}

function parseRawClient(type: VpnClientType, record: ActRecord): RawVpnClient {
	return {
		type,
		stack: attr(record, '__stack'),
		description: attr(record, 'description'),
		status: normalizeStatus(attr(record, 'status')),
		enabled: attr(record, 'enable') === '1',
		killSwitch: attr(record, 'enableKillSwitch') === '1',
		username: attr(record, 'username'),
		password: attr(record, 'password'),
		serverIpOrName: attr(record, 'serverIpOrName'),
		encryption: normalizeEncryption(attr(record, 'encryption')),
		manual: type === 'openvpn' && attr(record, 'manual') === '1',
	};
}

function toPublicClient(raw: RawVpnClient): VpnClientEntry {
	const entry: VpnClientEntry = {
		id: `${raw.type}:${raw.stack}`,
		type: raw.type,
		stack: raw.stack,
		description: raw.description,
		status: raw.status,
		enabled: raw.enabled,
		killSwitch: raw.killSwitch,
		username: raw.username,
		hasPassword: raw.password.length > 0,
	};
	if (raw.type === 'openvpn') entry.manual = raw.manual;
	if (raw.type === 'pptp') {
		entry.server = raw.serverIpOrName;
		entry.encryption = normalizeEncryption(raw.encryption);
	}
	if (raw.type === 'l2tp') entry.server = raw.serverIpOrName;
	return entry;
}

function parseDevices(
	response: Record<string, ActRecord | ActRecord[]>,
	index: string,
): VpnClientDevice[] {
	return recordsOf(response, index)
		.map((record) => ({
			stack: attr(record, '__stack'),
			type: attr(record, 'type') || 'Unknown',
			deviceName: attr(record, 'deviceName'),
			mac: normalizeMac(attr(record, 'MACAddress')),
			enabled: attr(record, 'enable') === '1',
		}))
		.filter((device) => device.stack && device.mac);
}

function clientSetAttrs(raw: RawVpnClient): string[] {
	const base = [
		`enable=${raw.enabled ? 1 : 0}`,
		`enableKillSwitch=${raw.killSwitch ? 1 : 0}`,
		`description=${escapeActAttr(raw.description)}`,
		`username=${escapeActAttr(raw.username)}`,
	];
	if (raw.type === 'openvpn') {
		return [...base, `password=${escapeActAttr(raw.password)}`, `manual=${raw.manual ? 1 : 0}`];
	}
	if (raw.type === 'pptp') {
		return [
			...base,
			`password=${escapeActAttr(raw.password)}`,
			`serverIpOrName=${escapeActAttr(raw.serverIpOrName)}`,
			`encryption=${normalizeEncryption(raw.encryption)}`,
		];
	}
	return [
		...base,
		`password=${escapeActAttr(raw.password)}`,
		`serverIpOrName=${escapeActAttr(raw.serverIpOrName)}`,
	];
}

async function readLiveOpenVpnRecord(client: RouterClient): Promise<ActRecord> {
	const response = await client.actBatch([{ type: ACT.GET, oid: 'OPENVPN' }]);
	const record = firstRecord(response, '0');
	if (!record) throw new RouterProtocolError('OpenVPN server configuration was not reported.');
	return record;
}

async function readLiveRawClients(
	client: RouterClient,
	type?: VpnClientType,
): Promise<RawVpnClient[]> {
	const types: VpnClientType[] = type ? [type] : ['openvpn', 'pptp', 'l2tp'];
	const acts: Act[] = types.map((item) => ({
		type: ACT.GL,
		oid: CLIENT_OIDS[item],
		attrs: CLIENT_ATTRS[item],
	}));
	const response = await client.actBatch(acts);
	return types.flatMap((item, index) =>
		recordsOf(response, String(index)).map((record) => parseRawClient(item, record)),
	);
}

async function readLiveDevices(client: RouterClient): Promise<VpnClientDevice[]> {
	const response = await client.actBatch([{ type: ACT.GL, oid: DEVICE_OID, attrs: DEVICE_ATTRS }]);
	return parseDevices(response, '0');
}

function mockVpnData(): VpnData {
	const current = mockState();
	return {
		mode: 'mock',
		fetchedAt: new Date().toISOString(),
		features: { ...VPN_FEATURES },
		openVpnServer: { ...current.openVpn },
		clientEnabled: current.clientEnabled,
		clients: current.clients.map(toPublicClient),
		devices: current.devices.map((device) => ({ ...device })),
		warnings: [],
	};
}

export async function loadVpn(client: RouterClient): Promise<VpnData> {
	if (client.mode === 'mock') return mockVpnData();

	const response = await client.actBatch([
		{ type: ACT.GET, oid: 'OPENVPN' },
		{ type: ACT.GET, oid: 'VPN_VPNCLIENT' },
		{ type: ACT.GL, oid: CLIENT_OIDS.openvpn, attrs: CLIENT_ATTRS.openvpn },
		{ type: ACT.GL, oid: CLIENT_OIDS.pptp, attrs: CLIENT_ATTRS.pptp },
		{ type: ACT.GL, oid: CLIENT_OIDS.l2tp, attrs: CLIENT_ATTRS.l2tp },
	]);

	const rawClients = [
		...recordsOf(response, '2').map((record) => parseRawClient('openvpn', record)),
		...recordsOf(response, '3').map((record) => parseRawClient('pptp', record)),
		...recordsOf(response, '4').map((record) => parseRawClient('l2tp', record)),
	];
	const clientRecord = firstRecord(response, '1');
	const warnings: string[] = [];
	let devices: VpnClientDevice[] = [];
	try {
		devices = await readLiveDevices(client);
	} catch {
		warnings.push('The VPN client device access list is unavailable.');
	}

	return {
		mode: 'live',
		fetchedAt: new Date().toISOString(),
		features: { ...VPN_FEATURES },
		openVpnServer: parseOpenVpnServer(firstRecord(response, '0')),
		clientEnabled: attr(clientRecord, 'enable') === '1',
		clients: rawClients.map(toPublicClient),
		devices,
		warnings,
	};
}

export async function saveOpenVpnServer(
	client: RouterClient,
	input: OpenVpnServerInput,
): Promise<void> {
	const valid = validateOpenVpnServerInput(input);
	if (client.mode === 'mock') {
		const current = mockState();
		current.openVpn = {
			...current.openVpn,
			enabled: valid.enabled,
			proto: valid.proto,
			port: valid.port,
			subnetAddress: valid.subnetAddress,
			subnetMask: valid.subnetMask,
			access: valid.access,
		};
		return;
	}
	await client.actBatch([
		{
			type: ACT.SET,
			oid: 'OPENVPN',
			attrs: [
				`enable=${valid.enabled ? 1 : 0}`,
				`proto=${valid.proto}`,
				`port=${valid.port}`,
				`subnetAddress=${valid.subnetAddress}`,
				`subnetMask=${valid.subnetMask}`,
				`access=${valid.access}`,
			],
		},
	]);
}

export async function generateOpenVpnCertificate(
	client: RouterClient,
): Promise<{ generating: boolean; ready: boolean }> {
	if (client.mode === 'mock') {
		const current = mockState();
		current.openVpn.certificateGenerating = false;
		current.openVpn.certificateReady = true;
		return { generating: false, ready: true };
	}

	const record = await readLiveOpenVpnRecord(client);
	const stack = attr(record, '__stack');
	const action: Act = {
		type: ACT.OP,
		oid: 'ACT_OVPN_REGEN_KEYS',
		...(stack ? { stack } : {}),
	};
	await client.actBatch([action]);

	let generating = false;
	let ready = false;
	for (let attempt = 0; attempt < 12; attempt += 1) {
		await sleep(400);
		const next = await readLiveOpenVpnRecord(client);
		const state = Number(attr(next, 'caGenerating', '0'));
		ready = state === 1;
		generating = state === 2;
		if (!generating) break;
	}
	return { generating, ready };
}

export async function setVpnClientEnabled(client: RouterClient, enabled: boolean): Promise<void> {
	if (client.mode === 'mock') {
		const current = mockState();
		current.clientEnabled = enabled;
		for (const entry of current.clients) {
			if (!enabled) entry.status = 'Disconnected';
			else entry.status = entry.enabled ? 'Connected' : 'Disconnected';
		}
		return;
	}
	await client.actBatch([
		{ type: ACT.SET, oid: 'VPN_VPNCLIENT', attrs: [`enable=${enabled ? 1 : 0}`] },
	]);
}

async function findRawClient(
	client: RouterClient,
	type: VpnClientType,
	stack: string,
): Promise<RawVpnClient> {
	if (client.mode === 'mock') {
		const found = mockState().clients.find((entry) => entry.type === type && entry.stack === stack);
		if (!found) throw unsupported('VPN profile was not found. Refresh and try again.');
		return found;
	}
	const clients = await readLiveRawClients(client, type);
	const found = clients.find((entry) => entry.stack === stack);
	if (!found) throw unsupported('VPN profile was not found. Refresh and try again.');
	return found;
}

export async function setVpnClientEntryEnabled(
	client: RouterClient,
	typeInput: string,
	stackInput: string,
	enabled: boolean,
): Promise<void> {
	const type = parseClientType(typeInput);
	const stack = assertStack(stackInput);
	if (client.mode === 'mock') {
		const entry = await findRawClient(client, type, stack);
		const current = mockState();
		if (enabled) {
			for (const other of current.clients) {
				if (other !== entry) {
					other.enabled = false;
					other.status = 'Disconnected';
				}
			}
			entry.enabled = true;
			entry.status = current.clientEnabled ? 'Connected' : 'Disconnected';
		} else {
			entry.enabled = false;
			entry.status = 'Disconnected';
		}
		return;
	}

	const raw = await findRawClient(client, type, stack);
	raw.enabled = enabled;
	await client.actBatch([
		{ type: ACT.SET, oid: CLIENT_OIDS[type], stack, attrs: clientSetAttrs(raw) },
	]);
}

export async function saveVpnClient(
	client: RouterClient,
	input: VpnClientSaveInput,
): Promise<{ description: string; type: VpnClientType; mode: 'add' | 'edit' }> {
	if (input.mode !== 'add' && input.mode !== 'edit') {
		throw unsupported('Invalid save operation.');
	}
	const type = parseClientType(input.type);
	const mode = input.mode;
	if (mode === 'add' && type === 'openvpn') {
		throw unsupported(
			'Adding an OpenVPN profile requires importing an .ovpn file in the router web interface.',
			'Use the router UI to import the .ovpn file, then edit or enable the profile here.',
		);
	}
	const stack = mode === 'edit' ? assertStack(input.stack) : undefined;

	const allClients =
		client.mode === 'mock' ? mockState().clients : await readLiveRawClients(client);
	const existing =
		mode === 'edit'
			? allClients.find((entry) => entry.type === type && entry.stack === stack)
			: null;
	if (mode === 'edit' && !existing) {
		throw unsupported('VPN profile was not found. Refresh and try again.');
	}

	const description = validateText('Description', input.description, { required: true });
	const username = validateText('Username', input.username, {
		required: type !== 'openvpn',
	});

	let password = input.password;
	if (mode === 'edit' && password === '') {
		password = existing?.password ?? '';
	}
	if (password.length > 0) {
		validateText('Password', password, { required: true });
	}
	if (type !== 'openvpn' && password.length === 0) {
		throw unsupported('Password is required.');
	}

	const server = type === 'openvpn' ? '' : validateServer(input.server);
	let encryption: PptpEncryption = 'auto';
	if (type === 'pptp') {
		if (input.encryption !== 'auto' && input.encryption !== 'max' && input.encryption !== 'none') {
			throw unsupported('Encryption must be Auto, Max (MPPE) or None.');
		}
		encryption = input.encryption;
	}

	if (mode === 'add' && allClients.some((entry) => entry.description === description)) {
		throw unsupported('A VPN profile with this description already exists.');
	}

	if (client.mode === 'mock') {
		const current = mockState();
		if (mode === 'add') {
			const stacks = current.clients
				.filter((entry) => entry.type === type)
				.map((entry) => Number(entry.stack.split(',')[0]) || 0);
			const nextStack = `${Math.max(0, ...stacks) + 1},0,0,0,0,0`;
			const created: RawVpnClient = {
				type,
				stack: nextStack,
				description,
				status: 'Disconnected',
				enabled: input.enabled,
				killSwitch: input.killSwitch,
				username,
				password,
				serverIpOrName: server,
				encryption,
				manual: false,
			};
			if (created.enabled) {
				for (const other of current.clients) {
					other.enabled = false;
					other.status = 'Disconnected';
				}
				created.status = current.clientEnabled ? 'Connected' : 'Disconnected';
			}
			current.clients.push(created);
		} else {
			const target = existing!;
			const updated: RawVpnClient = {
				...target,
				description,
				enabled: input.enabled,
				killSwitch: input.killSwitch,
				username,
				password,
				serverIpOrName: server,
				encryption: type === 'pptp' ? encryption : target.encryption,
				manual: target.manual,
				status: 'Disconnected',
			};
			if (updated.enabled) {
				for (const other of current.clients) {
					if (other !== target) {
						other.enabled = false;
						other.status = 'Disconnected';
					}
				}
				updated.status = current.clientEnabled ? 'Connected' : 'Disconnected';
			}
			Object.assign(target, updated);
		}
		return { description, type, mode };
	}

	if (mode === 'add') {
		const raw: RawVpnClient = {
			type,
			stack: '',
			description,
			status: input.enabled ? 'Connected' : 'Disconnected',
			enabled: input.enabled,
			killSwitch: input.killSwitch,
			username,
			password,
			serverIpOrName: server,
			encryption,
			manual: false,
		};
		await client.actBatch([{ type: ACT.ADD, oid: CLIENT_OIDS[type], attrs: clientSetAttrs(raw) }]);
		return { description, type, mode };
	}

	const updated: RawVpnClient = {
		...existing!,
		description,
		enabled: input.enabled,
		killSwitch: input.killSwitch,
		username,
		password,
		serverIpOrName: server,
		encryption: type === 'pptp' ? encryption : existing!.encryption,
		manual: existing!.manual,
	};
	await client.actBatch([
		{ type: ACT.SET, oid: CLIENT_OIDS[type], stack: stack!, attrs: clientSetAttrs(updated) },
	]);
	return { description, type, mode };
}

export async function deleteVpnClient(
	client: RouterClient,
	typeInput: string,
	stackInput: string,
): Promise<{ description: string }> {
	const type = parseClientType(typeInput);
	const stack = assertStack(stackInput);
	if (client.mode === 'mock') {
		const current = mockState();
		const index = current.clients.findIndex(
			(entry) => entry.type === type && entry.stack === stack,
		);
		if (index === -1) throw unsupported('VPN profile was not found. Refresh and try again.');
		const [removed] = current.clients.splice(index, 1);
		return { description: removed.description };
	}
	const existing = await findRawClient(client, type, stack);
	await client.actBatch([{ type: ACT.DEL, oid: CLIENT_OIDS[type], stack }]);
	return { description: existing.description };
}

export async function addVpnClientDevice(
	client: RouterClient,
	macInput: string,
	enabled: boolean,
): Promise<{ mac: string }> {
	const mac = normalizeMac(macInput);
	if (!isValidMac(macInput)) {
		throw unsupported('Enter a valid MAC address (for example 3C:22:FB:8A:11:01).');
	}
	if (client.mode === 'mock') {
		const current = mockState();
		if (current.devices.some((device) => device.mac === mac)) {
			throw unsupported('This MAC address is already in the VPN device list.');
		}
		const stacks = current.devices.map((device) => Number(device.stack.split(',')[0]) || 0);
		current.devices.push({
			stack: `${Math.max(0, ...stacks) + 1},0,0,0,0,0`,
			type: 'Ethernet',
			deviceName: 'Manual device',
			mac,
			enabled,
		});
		return { mac };
	}
	const devices = await readLiveDevices(client);
	if (devices.some((device) => device.mac === mac)) {
		throw unsupported('This MAC address is already in the VPN device list.');
	}
	await client.actBatch([
		{
			type: ACT.ADD,
			oid: DEVICE_OID,
			attrs: [`MACAddress=${mac}`, `enable=${enabled ? 1 : 0}`],
		},
	]);
	return { mac };
}

export async function setVpnClientDeviceEnabled(
	client: RouterClient,
	stackInput: string,
	enabled: boolean,
): Promise<void> {
	const stack = assertStack(stackInput);
	if (client.mode === 'mock') {
		const device = mockState().devices.find((entry) => entry.stack === stack);
		if (!device) throw unsupported('VPN device entry was not found. Refresh and try again.');
		device.enabled = enabled;
		return;
	}
	await client.actBatch([
		{ type: ACT.SET, oid: DEVICE_OID, stack, attrs: [`enable=${enabled ? 1 : 0}`] },
	]);
}

export async function deleteVpnClientDevice(
	client: RouterClient,
	stackInput: string,
): Promise<void> {
	const stack = assertStack(stackInput);
	if (client.mode === 'mock') {
		const current = mockState();
		const index = current.devices.findIndex((device) => device.stack === stack);
		if (index === -1) throw unsupported('VPN device entry was not found. Refresh and try again.');
		current.devices.splice(index, 1);
		return;
	}
	await client.actBatch([{ type: ACT.DEL, oid: DEVICE_OID, stack }]);
}
