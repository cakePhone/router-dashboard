export type PdpType = 0 | 1 | 2;
export type AuthType = 0 | 1 | 2;
export type ApnType = 0 | 1;
export type PreferredNetworkMode = 1 | 2 | 3;

export const PDP_TYPE_LABELS: Record<PdpType, string> = {
	0: 'IPv4',
	1: 'IPv6',
	2: 'IPv4 & IPv6',
};

export const AUTH_TYPE_LABELS: Record<AuthType, string> = {
	0: 'NONE',
	1: 'PAP',
	2: 'CHAP',
};

export const APN_TYPE_LABELS: Record<ApnType, string> = {
	0: 'Static',
	1: 'Dynamic',
};

export const PREFERRED_MODE_LABELS: Record<PreferredNetworkMode, string> = {
	3: '4G Preferred',
	2: '4G Only',
	1: '3G Only',
};

export interface ApnProfile {
	profileId: string;
	profileName: string;
	index: number;
	builtIn: boolean;
	active: boolean;
	pdpType: PdpType;
	apnType: ApnType;
	apn: string;
	username: string;
	authType: AuthType;
	hasPassword: boolean;
}

export interface ApnConfiguration {
	profiles: ApnProfile[];
	activeIndex: number;
	defaultCount: number;
	maxProfiles: number;
}

export interface LteNetworkConfiguration {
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

export interface CellLockConfiguration {
	locked: boolean;
	cid: string;
	earfcn: number | null;
	pci: number | null;
}

export interface SimPinState {
	status: number;
	statusLabel: string;
	simStatus: string;
	simCardState: number | null;
	pinState: number | null;
	autoUnlock: boolean;
	remainingPinAttempts: number | null;
	remainingPukAttempts: number | null;
}

export interface LteDataSettings {
	enabled: boolean;
	usedBytes: number | null;
	limitBytes: number | null;
	warningPercent: number;
	monthlyReset: boolean;
	resetDay: number;
	smsAlertNumber: string;
}
