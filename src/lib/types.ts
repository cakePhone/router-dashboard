export type RouterMode = 'live' | 'mock' | 'unconfigured';

export type ConnectionKind = 'wired' | 'host-2g' | 'host-5g' | 'guest-2g' | 'guest-5g' | 'unknown';

export interface Device {
	mac: string;
	ip: string;
	hostname: string;
	connection: ConnectionKind;
	active: boolean;
	signal?: number;
	rxRate?: number;
	txRate?: number;
	downSpeed?: number;
	upSpeed?: number;
	trafficUsage?: number;
	onlineTime?: number;
	packetsSent?: number;
	packetsReceived?: number;
}

export interface WifiBand {
	id: string;
	band: '2.4GHz' | '5GHz';
	guest: boolean;
	enabled: boolean;
	ssid?: string;
	channel?: number;
	encryption?: string;
	clients: number;
}

export interface WanStatus {
	connected: boolean;
	ipv4?: string;
	gateway?: string;
	netmask?: string;
	dns: string[];
	mac?: string;
	connectionType?: string;
	uptimeSeconds?: number;
	ipv6Enabled?: boolean;
	ipv6?: string;
}

export interface LanStatus {
	ipv4?: string;
	netmask?: string;
	mac?: string;
	dhcpEnabled?: boolean;
}

export interface LteStatus {
	enabled: boolean;
	connected: boolean;
	networkType: string;
	networkTypeLabel: string;
	signalLevel: number;
	rsrp?: number;
	rsrq?: number;
	snr?: number;
	isp: string;
	simStatus: string;
	simStatusLabel: string;
	roaming: boolean;
	unreadSms: number;
	dataUsedBytes?: number;
	dataLimitBytes?: number;
	dataLimitRaw?: string;
	rxSpeedBps?: number;
	txSpeedBps?: number;
}

export interface SmsMessage {
	id: number;
	from: string;
	content: string;
	receivedAt: string;
	unread: boolean;
}

export interface FirmwareInfo {
	hardwareVersion: string;
	model: string;
	softwareVersion: string;
}

export interface SystemStats {
	cpuUsage?: number;
	memoryUsage?: number;
	memoryTotalBytes?: number;
	memoryFreeBytes?: number;
	uptimeSeconds?: number;
}

export interface RouterSnapshot {
	mode: RouterMode;
	fetchedAt: string;
	routerHost: string;
	firmware: FirmwareInfo;
	wan: WanStatus;
	lan: LanStatus;
	lte: LteStatus;
	devices: Device[];
	wifi: WifiBand[];
	sms: { unread: number; latest: SmsMessage[] };
	system: SystemStats;
	warnings: string[];
}

export interface DhcpLease {
	mac: string;
	ip: string;
	hostname: string;
	leaseTime: string;
}

export interface ApiError {
	code: string;
	message: string;
	ret?: number;
	hint?: string;
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: ApiError };

export interface PublicConfig {
	mode: RouterMode;
	routerHost: string;
	bindHost: string;
	port: number;
	mock: boolean;
	passwordConfigured: boolean;
}

export interface BackgroundImage {
	url: string;
	color: string;
	photographer: string;
	photographerUrl: string;
	unsplashUrl: string;
}

export interface UssdResult {
	response: string;
}
