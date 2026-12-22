import type { RouterMode } from '../../types';
import {
	ACT,
	DEFAULT_STACK,
	attr,
	firstRecord,
	type Act,
	type ActRecord,
	type ActResponse,
} from '../router/act';
import { getRouterClient } from '../router/client';
import { RouterError } from '../router/errors';
import { isValidIpv4 } from '../router/protocol';

export type DdnsProvider = 'dyndns' | 'noip';

export interface DdnsProviderConfig {
	provider: DdnsProvider;
	enabled: boolean;
	state: number | null;
	status: string;
	userName: string;
	userDomain: string;
	/** True when the router (or demo state) holds a password; the value is never serialized. */
	hasPassword: boolean;
}

export interface DdnsConfigData {
	provider: DdnsProvider;
	dyndns: DdnsProviderConfig;
	noip: DdnsProviderConfig;
}

export interface LanEditData {
	ipv4: string;
	netmask: string;
	mac?: string;
}

export interface NetworkExtraData {
	ddns: DdnsConfigData | null;
	lan: LanEditData | null;
	warnings: string[];
}

export interface DdnsSaveInput {
	provider: DdnsProvider;
	enabled: boolean;
	userName: string;
	userDomain: string;
	password: string;
	login?: boolean;
}

export interface LanSaveInput {
	ipv4: string;
	netmask: string;
}

export interface NetworkExtraClient {
	readonly mode: RouterMode;
	actBatch(acts: Act[]): Promise<ActResponse>;
	resetSession(): void;
}

const DDNS_STATUS_LABELS = [
	'Disconnected',
	'Connecting',
	'Success',
	'Authentication failed',
	'Invalid domain',
] as const;

const DDNS_OIDS: Record<DdnsProvider, string> = {
	dyndns: 'DYN_DNS_CFG',
	noip: 'NOIP_DNS_CFG',
};

function routerError(message: string, hint?: string): RouterError {
	return new RouterError(message, 'unsupported', hint ? { hint } : {});
}

function formatAttrs(values: Record<string, string | number | undefined | null>): string[] {
	const attrs: string[] = [];
	for (const [key, value] of Object.entries(values)) {
		if (value === undefined || value === null) continue;
		attrs.push(`${key}=${value}`);
	}
	return attrs;
}

function hasControlChars(value: string): boolean {
	return /[\r\n\0]/.test(value);
}

/** Maps the router DDNS state values used by ddns.htm (DynDNS 0-4, No-IP 3-7). */
export function ddnsStatusLabel(provider: DdnsProvider, state: number | null): string {
	if (state === null || !Number.isFinite(state)) return DDNS_STATUS_LABELS[0];
	const index = provider === 'noip' ? state - 3 : state;
	return index >= 0 && index < DDNS_STATUS_LABELS.length
		? DDNS_STATUS_LABELS[index]
		: DDNS_STATUS_LABELS[0];
}

export function isValidDdnsDomain(value: string): boolean {
	const domain = value.trim();
	if (!domain || domain.length > 64 || /\s/.test(domain)) return false;
	return domain
		.split('.')
		.every(
			(label) =>
				label.length >= 1 &&
				label.length <= 63 &&
				/^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(label),
		);
}

/** A subnet mask is valid when it is contiguous one-bits followed by zero-bits. */
export function isValidSubnetMask(value: string): boolean {
	if (!isValidIpv4(value)) return false;
	let seenZero = false;
	let ones = 0;
	for (const part of value.split('.').map(Number)) {
		for (let bit = 7; bit >= 0; bit -= 1) {
			const set = ((part >> bit) & 1) === 1;
			if (set) {
				if (seenZero) return false;
				ones += 1;
			} else {
				seenZero = true;
			}
		}
	}
	return ones > 0;
}

function ipv4ToNumber(value: string): number {
	return value.split('.').reduce((acc, part) => ((acc << 8) + Number(part)) >>> 0, 0);
}

/**
 * Mirrors the dhcpEdit.htm LAN checks: plain IPv4, a contiguous mask, a usable
 * LAN host address (not 0/loopback/multicast/reserved, network or broadcast).
 */
export function lanAddressError(ipv4: string, netmask: string): string | null {
	if (!isValidIpv4(ipv4)) return 'Enter a valid LAN IPv4 address.';
	if (!isValidSubnetMask(netmask)) {
		return 'Enter a valid contiguous subnet mask (for example 255.255.255.0).';
	}
	const firstOctet = Number(ipv4.split('.')[0]);
	if (firstOctet === 0) return 'The LAN IPv4 address cannot be in 0.0.0.0/8.';
	if (firstOctet === 127) return 'The LAN IPv4 address cannot be a loopback address.';
	if (firstOctet >= 224) return 'The LAN IPv4 address cannot be multicast or reserved.';
	const maskNumber = ipv4ToNumber(netmask);
	const hostMask = ~maskNumber >>> 0;
	if (hostMask === 0 || hostMask === 0x7fffffff) {
		return 'The subnet mask must leave room for LAN hosts.';
	}
	const address = ipv4ToNumber(ipv4);
	const network = (address & maskNumber) >>> 0;
	const broadcast = (network | hostMask) >>> 0;
	if (address === network) return 'The LAN IPv4 address cannot be the network address.';
	if (address === broadcast) return 'The LAN IPv4 address cannot be the broadcast address.';
	return null;
}

function parseState(record: ActRecord | undefined): number | null {
	const raw = attr(record, 'state').trim();
	if (!raw) return null;
	const parsed = Number(raw);
	return Number.isFinite(parsed) ? parsed : null;
}

function parseDdnsRecord(
	provider: DdnsProvider,
	record: ActRecord | undefined,
): DdnsProviderConfig {
	const state = parseState(record);
	return {
		provider,
		enabled: attr(record, 'enable') === '1',
		state,
		status: ddnsStatusLabel(provider, state),
		userName: attr(record, 'userName'),
		userDomain: attr(record, 'userDomain'),
		hasPassword: attr(record, 'password') !== '',
	};
}

function activeProvider(dyndns: DdnsProviderConfig, noip: DdnsProviderConfig): DdnsProvider {
	if (dyndns.enabled) return 'dyndns';
	if (noip.enabled) return 'noip';
	return 'dyndns';
}

/* -------------------------------------------------------------------------- */
/* Mock mode                                                                  */
/* -------------------------------------------------------------------------- */

interface MockDdnsProvider {
	enabled: boolean;
	state: number;
	userName: string;
	userDomain: string;
	password: string;
}

interface MockNetworkExtraState {
	ddns: Record<DdnsProvider, MockDdnsProvider>;
	lan: { ipv4: string; netmask: string; mac: string };
}

const MOCK_KEY = Symbol.for('router-dashboard.network-extra-mock');
type GlobalWithNetworkExtraMock = typeof globalThis & {
	[MOCK_KEY]?: MockNetworkExtraState;
};

function initialMockState(): MockNetworkExtraState {
	return {
		ddns: {
			dyndns: {
				enabled: true,
				state: 2,
				userName: 'demo',
				userDomain: 'demo-home.dyndns.org',
				password: 'demo-dyndns-password',
			},
			noip: {
				enabled: false,
				state: 3,
				userName: '',
				userDomain: '',
				password: '',
			},
		},
		lan: {
			ipv4: '192.168.1.1',
			netmask: '255.255.255.0',
			mac: 'A4:2B:B0:7C:41:11',
		},
	};
}

function mockExtraState(): MockNetworkExtraState {
	const globalState = globalThis as GlobalWithNetworkExtraMock;
	if (!globalState[MOCK_KEY]) globalState[MOCK_KEY] = initialMockState();
	return globalState[MOCK_KEY];
}

export function resetNetworkExtraMock(): void {
	(globalThis as GlobalWithNetworkExtraMock)[MOCK_KEY] = initialMockState();
}

function mockProviderConfig(provider: DdnsProvider, config: MockDdnsProvider): DdnsProviderConfig {
	return {
		provider,
		enabled: config.enabled,
		state: config.state,
		status: ddnsStatusLabel(provider, config.state),
		userName: config.userName,
		userDomain: config.userDomain,
		hasPassword: config.password.length > 0,
	};
}

function mockDdnsData(state: MockNetworkExtraState): DdnsConfigData {
	const dyndns = mockProviderConfig('dyndns', state.ddns.dyndns);
	const noip = mockProviderConfig('noip', state.ddns.noip);
	return { provider: activeProvider(dyndns, noip), dyndns, noip };
}

/* -------------------------------------------------------------------------- */
/* Load                                                                       */
/* -------------------------------------------------------------------------- */

export async function getNetworkExtra(
	client: NetworkExtraClient = getRouterClient(),
): Promise<NetworkExtraData> {
	if (client.mode === 'mock') {
		const state = mockExtraState();
		return {
			ddns: mockDdnsData(state),
			lan: { ...state.lan },
			warnings: [],
		};
	}
	if (client.mode !== 'live') {
		return {
			ddns: null,
			lan: null,
			warnings: ['Network configuration is unavailable until the router is configured.'],
		};
	}

	const warnings: string[] = [];
	let ddns: DdnsConfigData | null = null;
	let lan: LanEditData | null = null;

	try {
		const response = await client.actBatch([
			{ type: ACT.GET, oid: DDNS_OIDS.dyndns, attrs: [] },
			{ type: ACT.GET, oid: DDNS_OIDS.noip, attrs: [] },
		]);
		const dyndns = parseDdnsRecord('dyndns', firstRecord(response, '0'));
		const noip = parseDdnsRecord('noip', firstRecord(response, '1'));
		ddns = { provider: activeProvider(dyndns, noip), dyndns, noip };
	} catch {
		warnings.push('Dynamic DNS settings are unavailable.');
	}

	try {
		const response = await client.actBatch([
			{
				type: ACT.GS,
				oid: 'LAN_IP_INTF',
				attrs: ['IPInterfaceIPAddress', 'IPInterfaceSubnetMask', 'X_TP_MACAddress'],
			},
		]);
		const record = firstRecord(response, '0');
		if (!record) throw new RouterError('LAN IPv4 configuration was not reported.', 'protocol');
		lan = {
			ipv4: attr(record, 'IPInterfaceIPAddress'),
			netmask: attr(record, 'IPInterfaceSubnetMask'),
			mac: attr(record, 'X_TP_MACAddress') || undefined,
		};
	} catch {
		warnings.push('LAN IPv4 configuration is unavailable.');
	}

	return { ddns, lan, warnings };
}

/* -------------------------------------------------------------------------- */
/* DDNS write paths (schema from ddns.htm)                                    */
/* -------------------------------------------------------------------------- */

function validateDdnsInput(input: DdnsSaveInput): void {
	if (input.provider !== 'dyndns' && input.provider !== 'noip') {
		throw routerError('Unknown DDNS provider.');
	}
	const userName = input.userName.trim();
	const domain = input.userDomain.trim();
	if (
		userName.length > 64 ||
		hasControlChars(userName) ||
		domain.length > 64 ||
		hasControlChars(domain) ||
		input.password.length > 64 ||
		hasControlChars(input.password)
	) {
		throw routerError('DDNS fields are limited to 64 characters without control characters.');
	}
	if (!input.enabled) return;
	if (!userName) throw routerError('Enter a DDNS username.');
	if (!domain) throw routerError('Enter a DDNS domain name.');
	if (!isValidDdnsDomain(domain)) {
		throw routerError('Enter a valid DDNS domain name (letters, digits, hyphens and dots).');
	}
}

export async function saveDdnsConfig(
	input: DdnsSaveInput,
	client: NetworkExtraClient = getRouterClient(),
): Promise<void> {
	validateDdnsInput(input);
	if (input.login && !input.enabled) {
		throw routerError('Enable DDNS before connecting.', 'Check "Enable" and save again.');
	}

	const provider = input.provider;
	const otherProvider: DdnsProvider = provider === 'dyndns' ? 'noip' : 'dyndns';
	const userName = input.userName.trim();
	const domain = input.userDomain.trim();

	if (client.mode === 'mock') {
		const state = mockExtraState();
		const target = state.ddns[provider];
		if (input.enabled && !input.password && !target.password) {
			throw routerError('Enter a DDNS password.');
		}
		if (input.enabled) {
			target.enabled = true;
			target.userName = userName;
			target.userDomain = domain;
			if (input.password) target.password = input.password;
			const connectedState = provider === 'dyndns' ? 2 : 5;
			const disconnectedState = provider === 'dyndns' ? 0 : 3;
			if (input.login || target.state === disconnectedState) {
				target.state = connectedState;
			}
			const other = state.ddns[otherProvider];
			if (other.enabled) {
				other.enabled = false;
				other.state = otherProvider === 'dyndns' ? 0 : 3;
			}
		} else {
			target.enabled = false;
			target.state = provider === 'dyndns' ? 0 : 3;
			if (userName) target.userName = userName;
			if (domain) target.userDomain = domain;
			if (input.password) target.password = input.password;
		}
		return;
	}

	const response = await client.actBatch([
		{ type: ACT.GET, oid: DDNS_OIDS.dyndns, attrs: [] },
		{ type: ACT.GET, oid: DDNS_OIDS.noip, attrs: [] },
	]);
	const selectedRecord = firstRecord(response, provider === 'dyndns' ? '0' : '1');
	const otherRecord = firstRecord(response, provider === 'dyndns' ? '1' : '0');
	const selectedStack = attr(selectedRecord, '__stack') || DEFAULT_STACK;

	if (!input.enabled) {
		await client.actBatch([
			{
				type: ACT.SET,
				oid: DDNS_OIDS[provider],
				stack: selectedStack,
				attrs: ['enable=0'],
			},
		]);
		return;
	}

	const existingPassword = attr(selectedRecord, 'password');
	const password = input.password || existingPassword;
	if (!password) {
		throw routerError(
			'Enter a DDNS password.',
			'Leaving the password blank only preserves a password already stored on the router.',
		);
	}

	// ddns.htm builds these attribute lists in this order. `login=1` is only
	// added for the Login action; normal Save keeps the current login state.
	const attrs: string[] = [];
	if (provider === 'dyndns' && input.login) attrs.push('login=1');
	attrs.push(`userName=${userName}`, `password=${password}`, `userDomain=${domain}`, 'enable=1');
	if (provider === 'noip' && input.login) attrs.push('login=1');

	const acts: Act[] = [
		{
			type: ACT.SET,
			oid: DDNS_OIDS[provider],
			stack: selectedStack,
			attrs,
		},
	];

	if (otherRecord && attr(otherRecord, 'enable') === '1') {
		acts.push({
			type: ACT.SET,
			oid: DDNS_OIDS[otherProvider],
			stack: attr(otherRecord, '__stack') || DEFAULT_STACK,
			attrs: ['enable=0'],
		});
	}

	await client.actBatch(acts);
}

export async function logoutDdns(
	provider: DdnsProvider,
	client: NetworkExtraClient = getRouterClient(),
): Promise<void> {
	if (provider !== 'dyndns' && provider !== 'noip') {
		throw routerError('Unknown DDNS provider.');
	}
	if (client.mode === 'mock') {
		const state = mockExtraState();
		state.ddns[provider].state = provider === 'dyndns' ? 0 : 3;
		return;
	}
	const response = await client.actBatch([{ type: ACT.GET, oid: DDNS_OIDS[provider], attrs: [] }]);
	const record = firstRecord(response, '0');
	const stack = attr(record, '__stack') || DEFAULT_STACK;
	await client.actBatch([{ type: ACT.SET, oid: DDNS_OIDS[provider], stack, attrs: ['login=0'] }]);
}

/* -------------------------------------------------------------------------- */
/* LAN IPv4 / subnet mask write path (schema from dhcpEdit.htm)               */
/* -------------------------------------------------------------------------- */

export async function saveLanConfiguration(
	input: LanSaveInput,
	client: NetworkExtraClient = getRouterClient(),
): Promise<void> {
	const ipv4 = input.ipv4.trim();
	const netmask = input.netmask.trim();
	const error = lanAddressError(ipv4, netmask);
	if (error) throw routerError(error);

	if (client.mode === 'mock') {
		const state = mockExtraState();
		state.lan.ipv4 = ipv4;
		state.lan.netmask = netmask;
		return;
	}

	const response = await client.actBatch([
		{
			type: ACT.GS,
			oid: 'LAN_IP_INTF',
			attrs: ['IPInterfaceIPAddress', 'IPInterfaceSubnetMask', 'X_TP_MACAddress'],
		},
	]);
	const record = firstRecord(response, '0');
	if (!record) {
		throw new RouterError('The router did not report the LAN IPv4 interface.', 'protocol', {
			hint: 'Refresh the page and try again.',
		});
	}
	const stack = attr(record, '__stack') || DEFAULT_STACK;

	// dhcpEdit.htm saves LAN_IP_INTF with the primary interface stack, then the
	// router reboots and drops the session.
	await client.actBatch([
		{
			type: ACT.SET,
			oid: 'LAN_IP_INTF',
			stack,
			attrs: formatAttrs({
				IPInterfaceIPAddress: ipv4,
				IPInterfaceSubnetMask: netmask,
			}),
		},
	]);
	client.resetSession();
}
