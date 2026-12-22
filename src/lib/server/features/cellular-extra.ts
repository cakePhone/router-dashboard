import { ACT, attr, firstRecord, numberAttr, recordsOf, type ActRecord } from '../router/act';
import type { RouterClient } from '../router/client';
import { RouterError } from '../router/errors';
import type {
	ApnConfiguration,
	ApnType,
	AuthType,
	CellLockConfiguration,
	LteDataSettings,
	LteNetworkConfiguration,
	PdpType,
	PreferredNetworkMode,
	SimPinState,
} from '../../components/cellular/types';

const MAX_PROFILES = 8;
const CELL_LOCK_STACK = '0,0,0,0,0,0';
const DEFAULT_WAN_LTE_STACK = '2,1,0,0,0,0';
const DEFAULT_LTE_INTF_STACK = '2,0,0,0,0,0';
const FLOW_UNIT_MB = 1_048_576;
const FLOW_UNIT_GB = 1_073_741_824;

interface RawApnFamily {
	apnType: ApnType;
	apn: string;
	username: string;
	password: string;
	authType: AuthType;
}

interface RawApnProfile {
	profileId: string;
	profileName: string;
	pdpType: PdpType;
	ipv4: RawApnFamily;
	ipv6: RawApnFamily;
}

interface RawApnState {
	stack: string;
	activeIndex: number;
	defaultCount: number;
	profiles: RawApnProfile[];
}

interface RawNetworkState {
	stack: string;
	preferredMode: PreferredNetworkMode;
	bandAuto: boolean;
	selectedBands: number[];
	supportedBands: number[];
	operatorMode: 0 | 1;
	operatorMcc: string;
	operatorMnc: string;
	operatorIsp: string;
	simStatus: string;
}

interface RawCellLockState {
	locked: boolean;
	cid: string;
	earfcn: number | null;
	pci: number | null;
}

interface RawSimState {
	stack: string;
	simStatus: string;
	simCardState: number | null;
	pinState: number | null;
	autoUnlock: boolean;
	remainingPinAttempts: number | null;
	remainingPukAttempts: number | null;
}

interface RawDataState {
	stack: string;
	enabled: boolean;
	usedBytes: number | null;
	limitBytes: number | null;
	warningPercent: number;
	monthlyReset: boolean;
	resetDay: number;
	smsAlertNumber: string;
}

export interface ApnProfileInput {
	profileName: string;
	pdpType: string | number;
	apnType: string | number;
	apn: string;
	username: string;
	password: string;
	authType: string | number;
}

export interface PinActionInput {
	action: string;
	pin: string;
	newPin: string;
	confirmPin: string;
	puk: string;
	autoUnlock: boolean;
	confirm: boolean;
}

export interface DataSettingsInput {
	enabled: boolean;
	allowance: string;
	allowanceUnit: string;
	warningPercent: string;
	smsAlert: string;
	monthlyReset: boolean;
	resetDay: string;
	adjust: string;
	adjustUnit: string;
}

/* -------------------------------------------------------------------------- */
/* Mock state                                                                  */
/* -------------------------------------------------------------------------- */

interface MockCellularState {
	apn: RawApnState;
	network: RawNetworkState;
	cellLock: RawCellLockState;
	sim: RawSimState;
	data: RawDataState;
	nextProfileId: number;
}

const MOCK_KEY = Symbol.for('router-dashboard.cellular-extra.mock');

function emptyFamily(): RawApnFamily {
	return { apnType: 0, apn: '', username: '', password: '', authType: 0 };
}

function initialMockState(): MockCellularState {
	const builtIn: RawApnProfile = {
		profileId: '0',
		profileName: 'NONE',
		pdpType: 0,
		ipv4: emptyFamily(),
		ipv6: emptyFamily(),
	};
	const primary: RawApnProfile = {
		profileId: '1',
		profileName: 'MEO 4G',
		pdpType: 2,
		ipv4: {
			apnType: 0,
			apn: 'internet',
			username: '',
			password: '',
			authType: 0,
		},
		ipv6: {
			apnType: 0,
			apn: 'internet',
			username: '',
			password: '',
			authType: 0,
		},
	};
	return {
		apn: {
			stack: DEFAULT_WAN_LTE_STACK,
			activeIndex: 1,
			defaultCount: 1,
			profiles: [builtIn, primary],
		},
		network: {
			stack: DEFAULT_WAN_LTE_STACK,
			preferredMode: 3,
			bandAuto: true,
			selectedBands: [],
			supportedBands: [1, 3, 7, 8, 20, 28, 38, 40, 41],
			operatorMode: 0,
			operatorMcc: '268',
			operatorMnc: '6',
			operatorIsp: 'MEO',
			simStatus: '5',
		},
		cellLock: {
			locked: false,
			cid: '12D687',
			earfcn: 1650,
			pci: 142,
		},
		sim: {
			stack: DEFAULT_WAN_LTE_STACK,
			simStatus: '0',
			simCardState: 1,
			pinState: 3,
			autoUnlock: false,
			remainingPinAttempts: 3,
			remainingPukAttempts: 10,
		},
		data: {
			stack: DEFAULT_LTE_INTF_STACK,
			enabled: true,
			usedBytes: 12_400_000_000,
			limitBytes: 50_000_000_000,
			warningPercent: 90,
			monthlyReset: true,
			resetDay: 1,
			smsAlertNumber: '',
		},
		nextProfileId: 2,
	};
}

function getMockState(): MockCellularState {
	const globalState = globalThis as typeof globalThis & {
		[MOCK_KEY]?: MockCellularState;
	};
	if (!globalState[MOCK_KEY]) globalState[MOCK_KEY] = initialMockState();
	return globalState[MOCK_KEY];
}

function clone<T>(value: T): T {
	return JSON.parse(JSON.stringify(value)) as T;
}

/* -------------------------------------------------------------------------- */
/* Shared parsing / validation helpers                                         */
/* -------------------------------------------------------------------------- */

function formatAttrs(values: Record<string, string | number | undefined>): string[] {
	const attrs: string[] = [];
	for (const [key, value] of Object.entries(values)) {
		if (value === undefined) continue;
		attrs.push(`${key}=${value}`);
	}
	return attrs;
}

function stkPop(stack: string, times = 1): string {
	const parts = stack.split(',');
	let index = 1;
	while (index < parts.length && parts[index] !== '0') index += 1;
	index -= 1;
	while (index >= 0 && times > 0) {
		parts[index] = '0';
		index -= 1;
		times -= 1;
	}
	return parts.join(',');
}

function pick(record: ActRecord, fallback: ActRecord | undefined, ...keys: string[]): string {
	for (const key of keys) {
		const value = attr(record, key);
		if (value !== '') return value;
	}
	if (!fallback) return '';
	for (const key of keys) {
		const value = attr(fallback, key);
		if (value !== '') return value;
	}
	return '';
}

function parseEnum<T extends number>(raw: string | number, allowed: readonly T[], fallback: T): T {
	const value = typeof raw === 'number' ? raw : Number(String(raw).trim());
	return allowed.includes(value as T) ? (value as T) : fallback;
}

function parsePdpType(raw: string | number, fallback: PdpType = 0): PdpType {
	return parseEnum(raw, [0, 1, 2] as const, fallback);
}

function parseAuthType(raw: string | number, fallback: AuthType = 0): AuthType {
	return parseEnum(raw, [0, 1, 2] as const, fallback);
}

function parseApnType(raw: string | number, fallback: ApnType = 0): ApnType {
	return parseEnum(raw, [0, 1] as const, fallback);
}

function parsePreferredMode(
	raw: string | number,
	fallback: PreferredNetworkMode = 3,
): PreferredNetworkMode {
	return parseEnum(raw, [1, 2, 3] as const, fallback);
}

function hasControlChars(value: string): boolean {
	return /[\r\n\0]/.test(value);
}

function validateProfileName(value: string, profiles: RawApnProfile[], currentId?: string): string {
	if (!value) throw new RouterError('The profile name is required.', 'unsupported');
	if (value.length > 31) {
		throw new RouterError('The profile name must be 31 characters or fewer.', 'unsupported');
	}
	if (/\s/.test(value) || /['"]/.test(value) || hasControlChars(value)) {
		throw new RouterError(
			'Profile names cannot contain spaces or single/double quotes.',
			'unsupported',
		);
	}
	if (
		profiles.some((profile) => profile.profileName === value && profile.profileId !== currentId)
	) {
		throw new RouterError('A profile with this name already exists.', 'unsupported');
	}
	return value;
}

function validateApn(value: string, apnType: ApnType, requireApn: boolean): string {
	if (apnType === 0 && requireApn && !value) {
		throw new RouterError('The APN field is required for a static APN.', 'unsupported');
	}
	if (!value) return value;
	if (value.length > 62 || hasControlChars(value)) {
		throw new RouterError('The APN contains unsupported characters or is too long.', 'unsupported');
	}
	if (apnType === 1) return value;
	if (/\s/.test(value) || /['"]/.test(value)) {
		throw new RouterError('The APN contains unsupported characters or is too long.', 'unsupported');
	}
	const lower = value.toLowerCase();
	if (
		lower.startsWith('rac') ||
		lower.startsWith('lac') ||
		lower.startsWith('sgsn') ||
		lower.startsWith('rnc') ||
		lower.endsWith('.gprs') ||
		value.includes('*')
	) {
		throw new RouterError(
			'APNs cannot start with rac, lac, sgsn or rnc, end with .gprs or contain *.',
			'unsupported',
		);
	}
	for (const label of value.split('.')) {
		if (!/^(?=[A-Za-z0-9])[A-Za-z0-9-]*[A-Za-z0-9]$/.test(label)) {
			throw new RouterError('The APN contains an invalid label.', 'unsupported');
		}
	}
	return value;
}

function validateCredential(value: string, label: string): string {
	if (!value) return value;
	if (value.length > 31) {
		throw new RouterError(`The ${label} must be 31 characters or fewer.`, 'unsupported');
	}
	if (/\s/.test(value) || /['"]/.test(value) || hasControlChars(value)) {
		throw new RouterError(`The ${label} contains unsupported characters.`, 'unsupported');
	}
	return value;
}

function validateDigits(value: string, label: string, min: number, max: number): string {
	if (!value) throw new RouterError(`The ${label} is required.`, 'unsupported');
	if (!new RegExp(`^\\d{${min},${max}}$`).test(value)) {
		throw new RouterError(
			min === max
				? `The ${label} must be exactly ${max} digits.`
				: `The ${label} must be ${min} to ${max} digits.`,
			'unsupported',
		);
	}
	return value;
}

function validateDecimal(value: string, label: string, allowZero = true): number {
	const trimmed = value.trim();
	if (!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(trimmed)) {
		throw new RouterError(`Invalid ${label}. Enter a value between 0 and 9999.999.`, 'unsupported');
	}
	const parsed = Number(trimmed);
	if (!Number.isFinite(parsed) || parsed < 0 || parsed >= 10_000 || (!allowZero && parsed < 1)) {
		throw new RouterError(`Invalid ${label}. Enter a value between 0 and 9999.999.`, 'unsupported');
	}
	return parsed;
}

function validatePhone(value: string): string {
	const trimmed = value.trim();
	if (!trimmed) return '';
	if (trimmed.length > 20 || !/^\+?\d+$/.test(trimmed)) {
		throw new RouterError('Invalid SMS alert phone number.', 'unsupported', {
			hint: 'Use digits with an optional leading +, up to 20 characters.',
		});
	}
	return trimmed;
}

function bandsToMasks(bands: number[]): { maskLow: number; maskHigh: number } {
	let low = 0;
	let high = 0;
	for (const band of bands) {
		if (band >= 1 && band <= 32) low = (low | (1 << (band - 1))) >>> 0;
		if (band >= 33 && band <= 64) high = (high | (1 << (band - 33))) >>> 0;
	}
	return { maskLow: low, maskHigh: high };
}

function masksToBands(rawLow: string, rawHigh: string): number[] {
	const low = Number(rawLow || '0') >>> 0;
	const high = Number(rawHigh || '0') >>> 0;
	const bands: number[] = [];
	for (let bit = 0; bit < 32; bit += 1) {
		if (((low >>> bit) & 1) === 1) bands.push(bit + 1);
	}
	for (let bit = 0; bit < 32; bit += 1) {
		if (((high >>> bit) & 1) === 1) bands.push(bit + 33);
	}
	return bands;
}

/* -------------------------------------------------------------------------- */
/* Live schema readers                                                         */
/* -------------------------------------------------------------------------- */

async function resolveLteWanStack(
	client: RouterClient,
): Promise<{ commonStack: string; wanStack: string }> {
	const response = await client.actBatch([
		{ type: ACT.GL, oid: 'WAN_COMMON_INTF_CFG', attrs: ['WANAccessType'] },
		{ type: ACT.GL, oid: 'LTE_WAN_CFG', attrs: ['dataSwitchStatusBackup'] },
	]);
	const commonRows = recordsOf(response, '0');
	const lteCommon = commonRows.find((record) => attr(record, 'WANAccessType') === 'LTE');
	const commonStack = attr(lteCommon, '__stack') || DEFAULT_LTE_INTF_STACK;
	const wanRows = recordsOf(response, '1');
	const wanRow =
		wanRows.find((record) => stkPop(attr(record, '__stack'), 1) === commonStack) ??
		wanRows.find((record) => attr(record, '__stack').startsWith('2,1')) ??
		wanRows[0];
	const wanStack = attr(wanRow, '__stack') || DEFAULT_WAN_LTE_STACK;
	return { commonStack, wanStack };
}

function rawProfileFromRecord(
	record: ActRecord,
	index: number,
	fallback?: ActRecord,
): RawApnProfile {
	const get = (key: string): string => pick(record, fallback, key);
	const family = (prefix: 'ipv4' | 'ipv6'): RawApnFamily => ({
		apnType: parseApnType(get(`${prefix}ApnType`), 0),
		apn: get(`${prefix}Apn`),
		username: get(`${prefix}Username`),
		password: get(`${prefix}Password`),
		authType: parseAuthType(get(`${prefix}AuthType`), 0),
	});
	return {
		profileId: get('profileID') || String(index),
		profileName: get('profileName') || (index === 0 ? 'NONE' : `Profile ${index + 1}`),
		pdpType: parsePdpType(get('pdpType'), 0),
		ipv4: family('ipv4'),
		ipv6: family('ipv6'),
	};
}

async function readRawApnState(client: RouterClient): Promise<RawApnState> {
	if (client.mode === 'mock') return clone(getMockState().apn);
	const { wanStack } = await resolveLteWanStack(client);
	// The original basicLte/advanceLte pages ask the router to refresh the
	// profile list (profileAction=4) before reading LTE_WAN_CFG + LTE_PROFILE.
	const response = await client.actBatch([
		{ type: ACT.SET, oid: 'LTE_WAN_CFG', stack: wanStack, attrs: ['profileAction=4'] },
		{ type: ACT.GET, oid: 'LTE_WAN_CFG', stack: wanStack },
		{ type: ACT.GL, oid: 'LTE_PROFILE' },
	]);
	const wanCfg = firstRecord(response, '1') ?? {};
	const rows = recordsOf(response, '2');
	const defaultCount = Math.max(0, numberAttr(wanCfg, 'defaultProfile') ?? 0);
	let activeIndex = Math.max(0, numberAttr(wanCfg, 'activeProfile') ?? 0);
	const profiles: RawApnProfile[] = [];
	if (rows.length > 0) {
		rows.forEach((row, index) => {
			profiles.push(rawProfileFromRecord(row, index, index === activeIndex ? wanCfg : undefined));
		});
	} else if (Object.keys(wanCfg).length > 0) {
		profiles.push(rawProfileFromRecord(wanCfg, 0, wanCfg));
		activeIndex = 0;
	}
	if (profiles.length > 0) {
		activeIndex = Math.min(activeIndex, profiles.length - 1);
	}
	return { stack: wanStack, activeIndex, defaultCount, profiles };
}

async function readRawNetworkState(client: RouterClient): Promise<RawNetworkState> {
	if (client.mode === 'mock') return clone(getMockState().network);
	const { wanStack } = await resolveLteWanStack(client);
	const response = await client.actBatch([
		{ type: ACT.GET, oid: 'LTE_WAN_CFG', stack: wanStack },
		{ type: ACT.GET, oid: 'WAN_LTE_LINK_CFG', stack: wanStack },
	]);
	const wanCfg = firstRecord(response, '0') ?? {};
	const link = firstRecord(response, '1') ?? {};
	const selectedBands = masksToBands(
		attr(wanCfg, 'bandSelectedMaskL', '0'),
		attr(wanCfg, 'bandSelectedMaskH', '0'),
	);
	return {
		stack: wanStack,
		preferredMode: parsePreferredMode(attr(wanCfg, 'networkPreferredMode', '3'), 3),
		bandAuto: attr(wanCfg, 'bandSelectSwitch') !== '1',
		selectedBands,
		supportedBands: masksToBands(
			attr(wanCfg, 'bandSupportMaskL', '0'),
			attr(wanCfg, 'bandSupportMaskH', '0'),
		),
		operatorMode: attr(wanCfg, 'networkSelectionMode') === '1' ? 1 : 0,
		operatorMcc: attr(wanCfg, 'networkSelectionMCC'),
		operatorMnc: attr(wanCfg, 'networkSelectionMNC'),
		operatorIsp: attr(wanCfg, 'networkSelectionISP'),
		simStatus: attr(link, 'simStatus'),
	};
}

async function readRawCellLockState(client: RouterClient): Promise<RawCellLockState> {
	if (client.mode === 'mock') return clone(getMockState().cellLock);
	const response = await client.actBatch([
		{ type: ACT.GET, oid: 'LTE_CELL_LOCK', stack: CELL_LOCK_STACK },
	]);
	const record = firstRecord(response, '0') ?? {};
	return {
		locked: attr(record, 'rfInfoCellIDLock') === '1',
		cid: attr(record, 'rfInfoCellID'),
		earfcn: numberAttr(record, 'rfInfoEARFCN') ?? null,
		pci: numberAttr(record, 'rfInfoPCI') ?? null,
	};
}

async function readRawSimState(client: RouterClient): Promise<RawSimState> {
	if (client.mode === 'mock') return clone(getMockState().sim);
	const response = await client.actBatch([
		{ type: ACT.GL, oid: 'WAN_COMMON_INTF_CFG', attrs: ['WANAccessType'] },
		{ type: ACT.GL, oid: 'WAN_LTE_LINK_CFG' },
	]);
	const commonRows = recordsOf(response, '0');
	const lteCommon = commonRows.find((record) => attr(record, 'WANAccessType') === 'LTE');
	const commonStack = attr(lteCommon, '__stack') || DEFAULT_LTE_INTF_STACK;
	const linkRows = recordsOf(response, '1');
	let link: ActRecord | undefined =
		linkRows.find((record) => stkPop(attr(record, '__stack'), 1) === commonStack) ??
		linkRows.find((record) => attr(record, '__stack') === DEFAULT_WAN_LTE_STACK) ??
		linkRows[0];
	let stack = attr(link, '__stack') || DEFAULT_WAN_LTE_STACK;
	if (!link) {
		const fallback = await client.actBatch([{ type: ACT.GET, oid: 'WAN_LTE_LINK_CFG', stack }]);
		link = firstRecord(fallback, '0');
	}
	const simLockResponse = await client.actBatch([{ type: ACT.GET, oid: 'LTE_SIMLOCK', stack }]);
	const simLock = firstRecord(simLockResponse, '0') ?? {};
	return {
		stack,
		simStatus: attr(link, 'simStatus'),
		simCardState: numberAttr(link, 'simCardState') ?? null,
		pinState: numberAttr(simLock, 'pinState') ?? null,
		autoUnlock: attr(simLock, 'autoUnlockPin') === '1',
		remainingPinAttempts: numberAttr(simLock, 'remainPinUnlockTime') ?? null,
		remainingPukAttempts: numberAttr(simLock, 'remainPukUnlockTime') ?? null,
	};
}

async function readRawDataState(client: RouterClient): Promise<RawDataState> {
	if (client.mode === 'mock') return clone(getMockState().data);
	const commonResponse = await client.actBatch([
		{ type: ACT.GL, oid: 'WAN_COMMON_INTF_CFG', attrs: ['WANAccessType'] },
	]);
	const commonRows = recordsOf(commonResponse, '0');
	const lteCommon = commonRows.find((record) => attr(record, 'WANAccessType') === 'LTE');
	const commonStack = attr(lteCommon, '__stack') || DEFAULT_LTE_INTF_STACK;
	let stack = commonStack;
	let record: ActRecord | undefined;
	try {
		const response = await client.actBatch([{ type: ACT.GET, oid: 'WAN_LTE_INTF_CFG', stack }]);
		record = firstRecord(response, '0');
		if (record) stack = attr(record, '__stack') || stack;
	} catch (error) {
		if (!(error instanceof RouterError)) throw error;
	}
	if (!record) {
		const listResponse = await client.actBatch([{ type: ACT.GL, oid: 'WAN_LTE_INTF_CFG' }]);
		const rows = recordsOf(listResponse, '0');
		const row =
			rows.find((item) => attr(item, 'enable') === '1' && attr(item, '__stack') === commonStack) ??
			rows.find((item) => attr(item, 'enable') === '1') ??
			rows[0];
		if (row) {
			stack = attr(row, '__stack') || stack;
			try {
				const response = await client.actBatch([{ type: ACT.GET, oid: 'WAN_LTE_INTF_CFG', stack }]);
				record = firstRecord(response, '0') ?? row;
			} catch (error) {
				if (!(error instanceof RouterError)) throw error;
				record = row;
			}
		}
	}
	const data = record ?? {};
	const limitation = numberAttr(data, 'limitation') ?? numberAttr(data, 'dataLimit');
	const warningPercentRaw = numberAttr(data, 'warningPercent');
	const resetDayRaw = numberAttr(data, 'paymentDay');
	return {
		stack,
		enabled: attr(data, 'enableDataLimit') === '1',
		usedBytes: numberAttr(data, 'totalStatistics') ?? numberAttr(data, 'curStatistics') ?? null,
		limitBytes: limitation !== undefined && limitation > 0 ? limitation : null,
		warningPercent:
			warningPercentRaw !== undefined && warningPercentRaw >= 1 && warningPercentRaw <= 99
				? warningPercentRaw
				: 90,
		monthlyReset: attr(data, 'enablePaymentDay') === '1',
		resetDay:
			resetDayRaw !== undefined &&
			Number.isInteger(resetDayRaw) &&
			resetDayRaw >= 1 &&
			resetDayRaw <= 31
				? resetDayRaw
				: 1,
		smsAlertNumber: attr(data, 'warnSimNumber'),
	};
}

/* -------------------------------------------------------------------------- */
/* Public readers                                                              */
/* -------------------------------------------------------------------------- */

function toPublicApn(state: RawApnState): ApnConfiguration {
	const profiles = state.profiles.map((profile, index) => {
		const selected = profile.pdpType === 1 ? profile.ipv6 : profile.ipv4;
		return {
			profileId: profile.profileId,
			profileName: profile.profileName,
			index,
			builtIn: index < state.defaultCount,
			active: index === state.activeIndex,
			pdpType: profile.pdpType,
			apnType: selected.apnType,
			apn: selected.apn,
			username: selected.username,
			authType: selected.authType,
			hasPassword: selected.password !== '',
		};
	});
	return {
		profiles,
		activeIndex: state.activeIndex,
		defaultCount: state.defaultCount,
		maxProfiles: MAX_PROFILES,
	};
}

export async function getApnConfiguration(client: RouterClient): Promise<ApnConfiguration> {
	return toPublicApn(await readRawApnState(client));
}

export async function getNetworkConfiguration(
	client: RouterClient,
): Promise<LteNetworkConfiguration> {
	const state = await readRawNetworkState(client);
	return {
		preferredMode: state.preferredMode,
		bandAuto: state.bandAuto,
		selectedBands: state.selectedBands,
		supportedBands: state.supportedBands,
		operatorMode: state.operatorMode,
		operatorMcc: state.operatorMcc,
		operatorMnc: state.operatorMnc,
		operatorIsp: state.operatorIsp,
		simStatus: state.simStatus,
	};
}

export async function getCellLockConfiguration(
	client: RouterClient,
): Promise<CellLockConfiguration> {
	const state = await readRawCellLockState(client);
	return { ...state };
}

const SIM_STATUS_LABELS: Record<number, string> = {
	0: 'Unknown or SIM not detected',
	1: 'No SIM card',
	2: 'SIM card error',
	3: 'Ready (PIN lock off)',
	4: 'PIN required',
	5: 'PIN unlocked (PIN lock on)',
	6: 'PUK required',
	7: 'SIM locked permanently',
};

function computeSimStatus(state: RawSimState): number {
	const raw = Number(state.simStatus);
	let status = state.simStatus !== '' && Number.isFinite(raw) ? raw : 0;
	if (status === 0 && state.simCardState !== null && state.pinState !== null) {
		if (state.simCardState === 0) return 1;
		if (state.simCardState === 2) return 2;
		if (state.simCardState !== 1) return 0;
		switch (state.pinState) {
			case 0:
				status = 0;
				break;
			case 1:
				status = 4;
				break;
			case 2:
				status = 5;
				break;
			case 3:
				status = 3;
				break;
			case 4:
				status = 6;
				break;
			case 5:
				status = 7;
				break;
			default:
				status = 0;
		}
	}
	return status >= 0 && status <= 7 ? status : 0;
}

export async function getSimPinConfiguration(client: RouterClient): Promise<SimPinState> {
	const state = await readRawSimState(client);
	const status = computeSimStatus(state);
	return {
		status,
		statusLabel: SIM_STATUS_LABELS[status] ?? SIM_STATUS_LABELS[0],
		simStatus: state.simStatus,
		simCardState: state.simCardState,
		pinState: state.pinState,
		autoUnlock: state.autoUnlock,
		remainingPinAttempts: state.remainingPinAttempts,
		remainingPukAttempts: state.remainingPukAttempts,
	};
}

export async function getLteDataSettings(client: RouterClient): Promise<LteDataSettings> {
	const state = await readRawDataState(client);
	return {
		enabled: state.enabled,
		usedBytes: state.usedBytes,
		limitBytes: state.limitBytes,
		warningPercent: state.warningPercent,
		monthlyReset: state.monthlyReset,
		resetDay: state.resetDay,
		smsAlertNumber: state.smsAlertNumber,
	};
}

/* -------------------------------------------------------------------------- */
/* APN profile actions                                                         */
/* -------------------------------------------------------------------------- */

function applyFamilyInput(
	existing: RawApnFamily,
	input: ApnProfileInput,
	requireApn: boolean,
): RawApnFamily {
	const apnType = parseApnType(input.apnType, 0);
	const authType = parseAuthType(input.authType, 0);
	const apn = validateApn(input.apn, apnType, requireApn);
	const username = validateCredential(input.username, 'username');
	const password = validateCredential(input.password, 'password');
	return {
		apnType,
		apn,
		username,
		password: password || existing.password,
		authType,
	};
}

function buildProfileFromInput(
	existing: RawApnProfile,
	input: ApnProfileInput,
	requireApn: boolean,
): RawApnProfile {
	const pdpType = parsePdpType(input.pdpType, existing.pdpType);
	const profile: RawApnProfile = {
		...existing,
		profileName: input.profileName,
		pdpType,
		ipv4: existing.ipv4,
		ipv6: existing.ipv6,
	};
	if (pdpType !== 1) {
		profile.ipv4 = applyFamilyInput(existing.ipv4, input, requireApn);
	}
	if (pdpType !== 0) {
		profile.ipv6 = applyFamilyInput(existing.ipv6, input, requireApn);
	}
	return profile;
}

function profileAttrs(
	profile: RawApnProfile,
	activeIndex: number,
	profileAction: 1 | 2,
	includeIds: boolean,
): string[] {
	const attrs: Record<string, string | number | undefined> = {
		profileAction,
	};
	if (includeIds) {
		attrs.profileID = profile.profileId;
		attrs.activeProfile = activeIndex;
	}
	attrs.profileName = profile.profileName;
	attrs.pdpType = profile.pdpType;
	// The add-profile schema sends only the family matching the selected PDP
	// type (IPv4 for IPv4 / IPv4+IPv6, IPv6 for IPv6). The edit/activate schema
	// sends both families whenever the PDP type includes them.
	const ipv4Included = profile.pdpType !== 1;
	const ipv6Included = includeIds ? profile.pdpType !== 0 : profile.pdpType === 1;
	if (ipv4Included) {
		attrs.ipv4ApnType = profile.ipv4.apnType;
		attrs.ipv4Apn = profile.ipv4.apn;
		attrs.ipv4Username = profile.ipv4.username;
		attrs.ipv4Password = profile.ipv4.password;
		attrs.ipv4AuthType = profile.ipv4.authType;
	}
	if (ipv6Included) {
		attrs.ipv6ApnType = profile.ipv6.apnType;
		attrs.ipv6Apn = profile.ipv6.apn;
		attrs.ipv6Username = profile.ipv6.username;
		attrs.ipv6Password = profile.ipv6.password;
		attrs.ipv6AuthType = profile.ipv6.authType;
	}
	return formatAttrs(attrs);
}

export async function activateApnProfile(client: RouterClient, profileId: string): Promise<void> {
	const state = await readRawApnState(client);
	const targetIndex = state.profiles.findIndex((profile) => profile.profileId === profileId);
	if (targetIndex < 0) {
		throw new RouterError('APN profile was not found. Refresh and try again.', 'unsupported');
	}
	if (client.mode === 'mock') {
		getMockState().apn.activeIndex = targetIndex;
		return;
	}
	const target = state.profiles[targetIndex];
	await client.actBatch([
		{
			type: ACT.SET,
			oid: 'LTE_WAN_CFG',
			stack: state.stack,
			attrs: profileAttrs(target, targetIndex, 1, true),
		},
	]);
}

export async function saveApnProfile(
	client: RouterClient,
	profileId: string,
	input: ApnProfileInput,
): Promise<void> {
	const state = await readRawApnState(client);
	const targetIndex = state.profiles.findIndex((profile) => profile.profileId === profileId);
	if (targetIndex < 0) {
		throw new RouterError('APN profile was not found. Refresh and try again.', 'unsupported');
	}
	const existing = state.profiles[targetIndex];
	if (targetIndex < state.defaultCount) {
		throw new RouterError('Built-in APN profiles cannot be edited.', 'unsupported');
	}
	const profileName = validateProfileName(input.profileName, state.profiles, existing.profileId);
	const next = buildProfileFromInput(existing, { ...input, profileName }, true);
	if (client.mode === 'mock') {
		const mock = getMockState();
		mock.apn.profiles[targetIndex] = next;
		mock.apn.activeIndex = targetIndex;
		return;
	}
	await client.actBatch([
		{
			type: ACT.SET,
			oid: 'LTE_WAN_CFG',
			stack: state.stack,
			attrs: profileAttrs(next, targetIndex, 1, true),
		},
	]);
}

export async function addApnProfile(client: RouterClient, input: ApnProfileInput): Promise<void> {
	const state = await readRawApnState(client);
	const customCount = Math.max(0, state.profiles.length - state.defaultCount);
	if (customCount >= MAX_PROFILES) {
		throw new RouterError(
			`At most ${MAX_PROFILES} custom APN profiles can be added.`,
			'unsupported',
		);
	}
	const profileName = validateProfileName(input.profileName, state.profiles);
	const pdpType = parsePdpType(input.pdpType, 0);
	const base: RawApnProfile = {
		profileId: '',
		profileName,
		pdpType,
		ipv4: emptyFamily(),
		ipv6: emptyFamily(),
	};
	const next = buildProfileFromInput(base, { ...input, profileName }, true);
	if (client.mode === 'mock') {
		const mock = getMockState();
		next.profileId = String(mock.nextProfileId);
		mock.nextProfileId += 1;
		mock.apn.profiles.push(next);
		return;
	}
	await client.actBatch([
		{
			type: ACT.SET,
			oid: 'LTE_WAN_CFG',
			stack: state.stack,
			attrs: profileAttrs(next, state.activeIndex, 2, false),
		},
	]);
}

export async function deleteApnProfile(client: RouterClient, profileId: string): Promise<void> {
	const state = await readRawApnState(client);
	const targetIndex = state.profiles.findIndex((profile) => profile.profileId === profileId);
	if (targetIndex < 0) {
		throw new RouterError('APN profile was not found. Refresh and try again.', 'unsupported');
	}
	if (targetIndex < state.defaultCount) {
		throw new RouterError('Built-in APN profiles cannot be deleted.', 'unsupported');
	}
	const remaining = state.profiles.filter((_, index) => index !== targetIndex);
	let nextActive = state.activeIndex;
	if (nextActive === targetIndex) {
		nextActive = targetIndex > 0 ? 0 : remaining.length > 0 ? 1 : 0;
	}
	if (remaining.length > 0) nextActive = Math.min(nextActive, remaining.length - 1);
	else nextActive = 0;
	if (client.mode === 'mock') {
		const mock = getMockState();
		mock.apn.profiles = remaining;
		mock.apn.activeIndex = nextActive;
		return;
	}
	await client.actBatch([
		{
			type: ACT.SET,
			oid: 'LTE_WAN_CFG',
			stack: state.stack,
			attrs: [`profileID=${profileId}`, `activeProfile=${nextActive}`, 'profileAction=3'],
		},
	]);
}

/* -------------------------------------------------------------------------- */
/* Network mode / band / operator actions                                      */
/* -------------------------------------------------------------------------- */

function ensureSimReadyForNetworkMode(state: RawNetworkState): void {
	if (state.simStatus && state.simStatus !== '3' && state.simStatus !== '5') {
		throw new RouterError(
			'Network mode can only be changed when the SIM card is ready or unlocked.',
			'unsupported',
		);
	}
}

export async function setPreferredNetworkMode(
	client: RouterClient,
	modeInput: string | number,
): Promise<void> {
	const rawMode = typeof modeInput === 'number' ? modeInput : Number(String(modeInput).trim());
	if (rawMode !== 1 && rawMode !== 2 && rawMode !== 3) {
		throw new RouterError('Invalid preferred network mode.', 'unsupported');
	}
	const mode = rawMode as PreferredNetworkMode;
	const state = await readRawNetworkState(client);
	if (state.preferredMode === mode) return;
	ensureSimReadyForNetworkMode(state);
	if (client.mode === 'mock') {
		getMockState().network.preferredMode = mode;
		return;
	}
	await client.actBatch([
		{
			type: ACT.SET,
			oid: 'LTE_WAN_CFG',
			stack: state.stack,
			attrs: [`networkPreferredMode=${mode}`],
		},
	]);
}

export async function setBandSelection(
	client: RouterClient,
	modeInput: string,
	bandValues: string[],
): Promise<void> {
	const mode = modeInput === 'manual' ? 'manual' : modeInput === 'auto' ? 'auto' : '';
	if (!mode) throw new RouterError('Invalid band selection mode.', 'unsupported');
	const state = await readRawNetworkState(client);
	if (mode === 'auto') {
		if (client.mode === 'mock') {
			const mock = getMockState().network;
			mock.bandAuto = true;
			mock.selectedBands = [];
			return;
		}
		await client.actBatch([
			{
				type: ACT.SET,
				oid: 'LTE_WAN_CFG',
				stack: state.stack,
				attrs: ['bandSelectSwitch=0', 'bandSelectedMaskL=0', 'bandSelectedMaskH=0'],
			},
		]);
		return;
	}
	const bands = [
		...new Set(
			bandValues
				.map((value) => Number(value.trim()))
				.filter((band) => Number.isInteger(band) && band >= 1 && band <= 64),
		),
	].sort((a, b) => a - b);
	if (bands.length === 0) {
		throw new RouterError('Select at least one band for manual band selection.', 'unsupported');
	}
	if (state.supportedBands.length > 0) {
		const unsupported = bands.filter((band) => !state.supportedBands.includes(band));
		if (unsupported.length > 0) {
			throw new RouterError(
				`The router does not report support for band${unsupported.length === 1 ? '' : 's'} ${unsupported.join(', ')}.`,
				'unsupported',
			);
		}
	}
	const { maskLow, maskHigh } = bandsToMasks(bands);
	if (client.mode === 'mock') {
		const mock = getMockState().network;
		mock.bandAuto = false;
		mock.selectedBands = bands;
		return;
	}
	await client.actBatch([
		{
			type: ACT.SET,
			oid: 'LTE_WAN_CFG',
			stack: state.stack,
			attrs: [
				'bandSelectSwitch=1',
				`bandSelectedMaskL=${maskLow}`,
				`bandSelectedMaskH=${maskHigh}`,
			],
		},
	]);
}

export async function setNetworkOperator(
	client: RouterClient,
	modeInput: string,
	mccInput: string,
	mncInput: string,
	ispInput: string,
): Promise<void> {
	const mode = modeInput === 'manual' ? 'manual' : modeInput === 'auto' ? 'auto' : '';
	if (!mode) throw new RouterError('Invalid network selection mode.', 'unsupported');
	const state = await readRawNetworkState(client);
	if (mode === 'auto') {
		if (client.mode === 'mock') {
			const mock = getMockState().network;
			mock.operatorMode = 0;
			return;
		}
		await client.actBatch([
			{
				type: ACT.SET,
				oid: 'LTE_WAN_CFG',
				stack: state.stack,
				attrs: [
					'networkSelectionMode=0',
					'networkSelectionMCC=0',
					'networkSelectionMNC=0',
					'networkSelectionISP=',
				],
			},
		]);
		return;
	}
	const mcc = mccInput.trim();
	const mnc = mncInput.trim();
	const isp = ispInput.trim();
	if (!/^\d{3}$/.test(mcc)) {
		throw new RouterError('Manual network selection needs a 3-digit MCC.', 'unsupported');
	}
	if (!/^\d{2,3}$/.test(mnc)) {
		throw new RouterError('Manual network selection needs a 2-3 digit MNC.', 'unsupported');
	}
	if (!isp || isp.length > 64 || hasControlChars(isp)) {
		throw new RouterError('Manual network selection needs a valid operator name.', 'unsupported');
	}
	if (client.mode === 'mock') {
		const mock = getMockState().network;
		mock.operatorMode = 1;
		mock.operatorMcc = mcc;
		mock.operatorMnc = mnc;
		mock.operatorIsp = isp;
		return;
	}
	await client.actBatch([
		{
			type: ACT.SET,
			oid: 'LTE_WAN_CFG',
			stack: state.stack,
			attrs: [
				'networkSelectionMode=1',
				`networkSelectionMCC=${mcc}`,
				`networkSelectionMNC=${mnc}`,
				`networkSelectionISP=${isp}`,
			],
		},
	]);
}

/* -------------------------------------------------------------------------- */
/* Serving-cell lock                                                           */
/* -------------------------------------------------------------------------- */

export async function setCellLock(
	client: RouterClient,
	input: { lock: boolean; cid: string; earfcn: string; pci: string },
): Promise<void> {
	if (!input.lock) {
		if (client.mode === 'mock') {
			getMockState().cellLock.locked = false;
			return;
		}
		await client.actBatch([
			{
				type: ACT.SET,
				oid: 'LTE_CELL_LOCK',
				stack: CELL_LOCK_STACK,
				attrs: ['rfInfoCellIDLock=0'],
			},
		]);
		return;
	}
	const earfcnRaw = input.earfcn.trim();
	const pciRaw = input.pci.trim();
	if (!/^\d+$/.test(earfcnRaw) || !/^\d+$/.test(pciRaw)) {
		throw new RouterError('Wrong EARFCN or PCI.', 'unsupported');
	}
	const earfcn = Number(earfcnRaw);
	const pci = Number(pciRaw);
	if (!Number.isInteger(earfcn) || earfcn <= 0 || earfcn > 65_535) {
		throw new RouterError('Wrong EARFCN or PCI.', 'unsupported');
	}
	if (!Number.isInteger(pci) || pci < 0 || pci > 512) {
		throw new RouterError('Wrong EARFCN or PCI.', 'unsupported');
	}
	const cid = input.cid.trim();
	if (cid && !/^[0-9A-Fa-f]{1,32}$/.test(cid)) {
		throw new RouterError('CID must be up to 32 hexadecimal characters.', 'unsupported');
	}
	if (client.mode === 'mock') {
		const mock = getMockState().cellLock;
		mock.locked = true;
		mock.cid = cid;
		mock.earfcn = earfcn;
		mock.pci = pci;
		return;
	}
	await client.actBatch([
		{
			type: ACT.SET,
			oid: 'LTE_CELL_LOCK',
			stack: CELL_LOCK_STACK,
			attrs: [
				'rfInfoCellIDLock=1',
				`rfInfoCellID=${cid}`,
				`rfInfoEARFCN=${earfcn}`,
				`rfInfoPCI=${pci}`,
			],
		},
	]);
}

/* -------------------------------------------------------------------------- */
/* SIM PIN / PUK actions                                                       */
/* -------------------------------------------------------------------------- */

function wait(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function applySimPinAction(
	client: RouterClient,
	input: PinActionInput,
): Promise<void> {
	if (!input.confirm) {
		throw new RouterError(
			'Confirm this SIM action before submitting. Incorrect PIN or PUK entries can lock the SIM.',
			'unsupported',
		);
	}
	const state = await readRawSimState(client);
	const status = computeSimStatus(state);
	const action = input.action;
	const autoUnlockPin = input.autoUnlock ? 1 : 0;
	const attrs: Record<string, string | number> = {};
	let delay = 1000;

	switch (action) {
		case 'enable': {
			if (status !== 3) {
				throw new RouterError(
					'The SIM state changed. Refresh before enabling PIN lock.',
					'unsupported',
				);
			}
			const pin = validateDigits(input.pin, 'PIN', 4, 8);
			attrs.simAction = 1;
			attrs.pin = pin;
			attrs.autoUnlockPin = autoUnlockPin;
			break;
		}
		case 'unlock': {
			if (status !== 4) {
				throw new RouterError(
					'The SIM state changed. Refresh before unlocking the PIN.',
					'unsupported',
				);
			}
			const pin = validateDigits(input.pin, 'PIN', 4, 8);
			attrs.simAction = 4;
			attrs.pin = pin;
			attrs.autoUnlockPin = autoUnlockPin;
			delay = 3500;
			break;
		}
		case 'disable': {
			if (status !== 5) {
				throw new RouterError(
					'The SIM state changed. Refresh before disabling PIN lock.',
					'unsupported',
				);
			}
			const pin = validateDigits(input.pin, 'PIN', 4, 8);
			attrs.simAction = 2;
			attrs.pin = pin;
			break;
		}
		case 'modify': {
			if (status !== 5) {
				throw new RouterError(
					'The SIM state changed. Refresh before changing the PIN.',
					'unsupported',
				);
			}
			const pin = validateDigits(input.pin, 'current PIN', 4, 8);
			const newPin = validateDigits(input.newPin, 'new PIN', 4, 8);
			const confirmPin = validateDigits(input.confirmPin, 'PIN confirmation', 4, 8);
			if (newPin !== confirmPin) {
				throw new RouterError('The confirm PIN must match the new PIN.', 'unsupported');
			}
			attrs.simAction = 3;
			attrs.pin = pin;
			attrs.newPin = newPin;
			attrs.autoUnlockPin = autoUnlockPin;
			break;
		}
		case 'auto-unlock': {
			if (status !== 5) {
				throw new RouterError(
					'The SIM state changed. Refresh before changing auto-unlock.',
					'unsupported',
				);
			}
			attrs.simAction = 6;
			attrs.autoUnlockPin = autoUnlockPin;
			break;
		}
		case 'puk': {
			if (status !== 6) {
				throw new RouterError(
					'The SIM state changed. Refresh before entering a PUK.',
					'unsupported',
				);
			}
			const puk = validateDigits(input.puk, 'PUK', 8, 8);
			const newPin = validateDigits(input.newPin, 'new PIN', 4, 8);
			const confirmPin = validateDigits(input.confirmPin, 'PIN confirmation', 4, 8);
			if (newPin !== confirmPin) {
				throw new RouterError('The confirm PIN must match the new PIN.', 'unsupported');
			}
			attrs.simAction = 5;
			attrs.puk = puk;
			attrs.newPin = newPin;
			delay = 3500;
			break;
		}
		default:
			throw new RouterError('Unknown SIM PIN action.', 'unsupported');
	}

	if (client.mode === 'mock') {
		const mock = getMockState().sim;
		switch (action) {
			case 'enable':
			case 'unlock':
			case 'modify':
			case 'puk':
				mock.pinState = 2;
				if (action !== 'puk') mock.autoUnlock = input.autoUnlock;
				break;
			case 'disable':
				mock.pinState = 3;
				break;
			case 'auto-unlock':
				mock.autoUnlock = input.autoUnlock;
				break;
		}
		return;
	}

	await client.actBatch([
		{
			type: ACT.SET,
			oid: 'LTE_SIMLOCK',
			stack: state.stack,
			attrs: formatAttrs(attrs),
		},
	]);
	await wait(delay);
}

/* -------------------------------------------------------------------------- */
/* Data settings actions                                                       */
/* -------------------------------------------------------------------------- */

export async function saveLteDataSettings(
	client: RouterClient,
	input: DataSettingsInput,
): Promise<void> {
	const state = await readRawDataState(client);
	const attrs: Record<string, string | number> = {};

	const adjustRaw = input.adjust.trim();
	let adjustBytes: number | null = null;
	if (adjustRaw === '') {
		attrs.adjustStatistics = -1;
	} else {
		if (input.adjustUnit !== 'GB' && input.adjustUnit !== 'MB') {
			throw new RouterError('Invalid correction unit.', 'unsupported');
		}
		const adjustValue = validateDecimal(adjustRaw, 'usage correction', true);
		const unit = input.adjustUnit === 'GB' ? FLOW_UNIT_GB : FLOW_UNIT_MB;
		adjustBytes = Math.round(adjustValue * unit);
		attrs.adjustStatistics = adjustBytes;
	}

	let nextLimitBytes: number | null = state.limitBytes;
	let nextWarningPercent = state.warningPercent;
	let nextSmsAlert = state.smsAlertNumber;

	if (input.enabled) {
		const allowance = validateDecimal(input.allowance, 'total allowance', false);
		if (input.allowanceUnit !== 'MB' && input.allowanceUnit !== 'GB') {
			throw new RouterError('Invalid allowance unit.', 'unsupported');
		}
		const unit = input.allowanceUnit === 'GB' ? FLOW_UNIT_GB : FLOW_UNIT_MB;
		const limitBytes = Math.round(allowance * unit);
		const warningRaw = input.warningPercent.trim();
		if (!/^\d+$/.test(warningRaw)) {
			throw new RouterError(
				'Invalid usage alert percent. Enter a number between 1 and 99.',
				'unsupported',
			);
		}
		const warningPercent = Number(warningRaw);
		if (warningPercent < 1 || warningPercent > 99) {
			throw new RouterError(
				'Invalid usage alert percent. Enter a number between 1 and 99.',
				'unsupported',
			);
		}
		const smsAlert = validatePhone(input.smsAlert);
		attrs.enableDataLimit = 1;
		attrs.limitation = limitBytes;
		attrs.warningPercent = warningPercent;
		attrs.warnSimNumber = smsAlert;
		nextLimitBytes = limitBytes;
		nextWarningPercent = warningPercent;
		nextSmsAlert = smsAlert;
	} else {
		attrs.enableDataLimit = 0;
	}

	let nextMonthlyReset = false;
	let nextResetDay = state.resetDay;
	if (input.monthlyReset) {
		const dayRaw = input.resetDay.trim();
		if (!/^\d+$/.test(dayRaw)) {
			throw new RouterError('Invalid start date. Enter a number between 1 and 31.', 'unsupported');
		}
		const day = Number(dayRaw);
		if (!Number.isInteger(day) || day < 1 || day > 31) {
			throw new RouterError('Invalid start date. Enter a number between 1 and 31.', 'unsupported');
		}
		attrs.enablePaymentDay = 1;
		attrs.paymentDay = day;
		nextMonthlyReset = true;
		nextResetDay = day;
	} else {
		attrs.enablePaymentDay = 0;
	}

	if (client.mode === 'mock') {
		const mock = getMockState().data;
		mock.enabled = input.enabled;
		mock.limitBytes = nextLimitBytes;
		mock.warningPercent = nextWarningPercent;
		mock.smsAlertNumber = nextSmsAlert;
		mock.monthlyReset = nextMonthlyReset;
		mock.resetDay = nextResetDay;
		if (adjustBytes !== null) mock.usedBytes = adjustBytes;
		return;
	}

	await client.actBatch([
		{
			type: ACT.SET,
			oid: 'WAN_LTE_INTF_CFG',
			stack: state.stack,
			attrs: formatAttrs(attrs),
		},
	]);
}
