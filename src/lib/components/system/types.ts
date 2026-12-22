export interface SystemLedState {
	available: boolean;
	error?: string;
	/** Master LED button state reported by LED_BUTTON.enable. */
	enabled: boolean;
	/** Night mode schedule switch reported by LED_SCHEDULE_CFG.enable. */
	nightMode: boolean;
	/** Minutes from midnight. */
	startTime: number;
	/** Minutes from midnight. */
	endTime: number;
	timeMode: '12' | '24';
	currentTime?: string;
}

export interface SystemManagementState {
	available: boolean;
	error?: string;
	localHttpPort: number;
	localHttpsPort: number;
	localHttpsEnabled: boolean;
	localHost: string;
	remoteEnabled: boolean;
	remoteHttpsEnabled: boolean;
	remotePort: number;
	remoteHost: string;
	telnetEnabled?: boolean;
}

export interface SystemLogState {
	available: boolean;
	error?: string;
	logToLocal: boolean;
	localSeverity: number;
	logToRemote: boolean;
	remoteSeverity: number;
	serverIP: string;
	serverPort: number;
	facility: number;
}

export interface SystemExtraData {
	led: SystemLedState;
	management: SystemManagementState;
	logs: SystemLogState;
}

export interface SystemLedScheduleInput {
	nightMode: boolean;
	startTime: number;
	endTime: number;
}

export interface SystemLocalManagementInput {
	localHttpPort: number;
	localHttpsPort: number;
	localHttpsEnabled: boolean;
	localHost: string;
}

export interface SystemRemoteManagementInput {
	remoteEnabled: boolean;
	remoteHttpsEnabled: boolean;
	remotePort: number;
	remoteHost: string;
}

export interface SystemLogSettingsInput {
	logToLocal: boolean;
	localSeverity: number;
	logToRemote: boolean;
	remoteSeverity: number;
	serverIP: string;
	serverPort: number;
	facility: number;
}
