import type { ApiError } from '../../types';

export type RouterDiagnosticStatus = 'pass' | 'fail' | 'running' | 'error';
export type RouterDiagnosticStepStatus = 'pass' | 'fail' | 'running' | 'skipped';

export interface RouterDiagnosticStep {
	id: 'lte-sim' | 'physical-link' | 'wan-connection' | 'ncsi';
	label: string;
	status: RouterDiagnosticStepStatus;
	detail: string;
	code?: string;
}

export interface RouterDiagnosticResult {
	at: string;
	available: boolean;
	simulated: boolean;
	status: RouterDiagnosticStatus;
	message: string;
	steps: RouterDiagnosticStep[];
	error?: string;
}

export interface RouterTrafficDevice {
	hostName: string;
	mac: string;
	hostType: string;
	connection: string;
	rxSpeedBps: number;
	txSpeedBps: number;
	totalBytes: number;
}

export interface RouterTrafficStats {
	at: string;
	available: boolean;
	simulated: boolean;
	enabled: boolean;
	allDevices?: boolean;
	recordInterval?: string;
	hostName?: string;
	macAddress?: string;
	devices: RouterTrafficDevice[];
	error?: string;
}

export interface RouterPanelActionData {
	success?: string;
	error?: ApiError;
	action?: string;
	result?: unknown;
	traffic?: unknown;
}
