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
	mode?: string;
	channelWidth?: string;
	isolation?: boolean;
	wpsEnabled?: boolean;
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

export interface Ipv6WanStatus {
	enabled: boolean;
	connected: boolean;
	address?: string;
	gateway?: string;
	dns: string[];
	prefix?: string;
	prefixLength?: number;
	connectionType?: string;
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
	rssi?: number;
	band?: number;
	earfcn?: number;
	pci?: number;
	cellId?: number;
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
	smsSendResult?: string;
}

export interface ServingCell {
	networkType: number;
	band?: number;
	arfcn?: number;
	rsrp?: number;
	rsrq?: number;
	rssi?: number;
	pci?: number;
	cellId?: number;
}

export interface SmsMessage {
	id: number;
	from: string;
	content: string;
	receivedAt: string;
	unread: boolean;
	box?: 'inbox' | 'sent';
	/** SMS box page and router row stack used for mark-read/delete operations. */
	page?: number;
	stack?: string;
}

export interface FirmwareInfo {
	hardwareVersion: string;
	model: string;
	softwareVersion: string;
	description?: string;
	isFactoryDefault?: boolean;
	ethernetPorts?: number;
}

export interface SystemStats {
	cpuUsage?: number;
	memoryUsage?: number;
	memoryTotalBytes?: number;
	memoryFreeBytes?: number;
	uptimeSeconds?: number;
	loadAverage?: number[];
	temperatureC?: number;
}

export interface RouterSnapshot {
	mode: RouterMode;
	fetchedAt: string;
	routerHost: string;
	firmware: FirmwareInfo;
	wan: WanStatus;
	lan: LanStatus;
	lte: LteStatus;
	ipv6?: Ipv6WanStatus;
	servingCell?: ServingCell | null;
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

export interface DhcpReservation {
	mac: string;
	ip: string;
	description: string;
	enabled: boolean;
	/** Router row stack used for edit/delete/toggle operations. */
	stack?: string;
}

export interface WifiConfiguration {
	id: string;
	band: string;
	enabled: boolean;
	ssid: string;
	hideSsid: boolean;
	channel: number;
	autoChannel: boolean;
	possibleChannels: number[];
	standard?: string;
	bandwidth?: string;
	transmitPower?: string;
	security?: string;
	hasPassword: boolean;
}

export interface GuestWifiConfiguration {
	id: string;
	band: string;
	enabled: boolean;
	ssid: string;
	hideSsid: boolean;
	hasPassword: boolean;
}

export interface DhcpConfiguration {
	enabled: boolean;
	minAddress: string;
	maxAddress: string;
	leaseMinutes: number;
	gateway: string;
	dnsServers: string[];
	domainName: string;
}

export interface LteSettings {
	mobileData: boolean;
	roaming: boolean;
	natEnabled: boolean;
}

export interface FirewallSettings {
	dmzEnabled: boolean;
	dmzIp: string;
	upnpEnabled: boolean;
}

export interface CloudAccountStatus {
	available: boolean;
	loggedIn: boolean;
	userSetting: number;
	loginStatus: number;
	bindStatus: number;
	role: number;
	nickname?: string;
	cloudOrigin?: string;
	serviceEnabled: boolean;
}

export interface CloudBootstrap {
	cloudOrigin: string;
	deviceToken: string;
	model: string;
}

export interface CloudBindStatus {
	bindStatus: number;
	role: number;
	ret: number;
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

/* -------------------------------------------------------------------------- */
/* Capability matrix                                                           */
/* -------------------------------------------------------------------------- */

export type CapabilityStatus = 'supported' | 'read-only' | 'unverified' | 'unsupported';

export type CapabilityArea =
	| 'system'
	| 'network'
	| 'wifi'
	| 'security'
	| 'vpn'
	| 'cloud'
	| 'devices'
	| 'diagnostics'
	| 'sms'
	| 'traffic';

export interface CapabilityEntry {
	id: string;
	area: CapabilityArea;
	label: string;
	status: CapabilityStatus;
	detail: string;
	source: string;
}

/* -------------------------------------------------------------------------- */
/* Telemetry and event history                                                 */
/* -------------------------------------------------------------------------- */

export interface SignalSample {
	t: number;
	rsrp: number | null;
	rsrq: number | null;
	snr: number | null;
	signalLevel: number | null;
}

export interface TrafficSample {
	t: number;
	rxSpeedBps: number | null;
	txSpeedBps: number | null;
	dataUsedBytes: number | null;
	dataLimitBytes: number | null;
	connected: boolean;
	signalLevel: number | null;
	rsrp: number | null;
	rsrq: number | null;
	snr: number | null;
	networkType: string | null;
	wanIp: string | null;
}

export interface TrafficSummary {
	measured: {
		routerCounterBytes: number | null;
		dataLimitBytes: number | null;
		lastSampleAt: string | null;
	};
	hourly: Array<{ t: number; rx: number | null; tx: number | null }>;
	lastSample: TrafficSample | null;
	thresholds: TelemetryThresholds;
	alerts: TelemetryAlert[];
}

export interface TelemetryThresholds {
	dataLimitWarningPercent: number;
}

export interface TelemetryAlert {
	id: string;
	at: number;
	kind: 'data-limit' | 'connection';
	severity: 'info' | 'warn' | 'danger';
	message: string;
	acknowledged?: boolean;
}

export type RouterEventType =
	| 'system'
	| 'connection'
	| 'wifi'
	| 'sms'
	| 'device'
	| 'diagnostic'
	| 'config'
	| 'alert'
	| 'reboot';

export interface RouterEvent {
	id: string;
	at: number;
	type: RouterEventType;
	severity: 'info' | 'warn' | 'danger';
	title: string;
	detail?: string;
}

export interface DeviceMetadata {
	mac: string;
	alias?: string;
	group?: string;
	firstSeen?: number;
	lastSeen?: number;
	lastIp?: string;
	lastHostname?: string;
	lastConnection?: ConnectionKind;
	online?: boolean;
	trafficUsage?: number;
}

export interface DevicePresenceChange {
	mac: string;
	at: number;
	online: boolean;
	ip?: string;
	hostname?: string;
}

export interface StoredDevice extends DeviceMetadata {
	vendor?: string;
	present: boolean;
	current?: Device;
	presence: DevicePresenceChange[];
}

/* -------------------------------------------------------------------------- */
/* Diagnostics                                                                 */
/* -------------------------------------------------------------------------- */

export interface DiagnosticStep {
	id: 'router' | 'gateway' | 'dns' | 'internet';
	label: string;
	status: 'ok' | 'fail' | 'unavailable';
	latencyMs?: number;
	detail: string;
}

export interface ConnectivityReport {
	at: string;
	steps: DiagnosticStep[];
	routerReachable: boolean;
	gatewayReachable: boolean;
	dnsAvailable: boolean;
	internetReachable: boolean;
	wanAddress?: string;
	cgnat: boolean;
	privateWan: boolean;
	note: string;
	simulated?: boolean;
}

export interface PingResult {
	at: string;
	target: string;
	available: boolean;
	transmitted?: number;
	received?: number;
	packetLossPercent?: number;
	minMs?: number;
	avgMs?: number;
	maxMs?: number;
	error?: string;
	simulated?: boolean;
}

export interface TracerouteHop {
	hop: number;
	host: string;
	latencyMs?: number;
}

export interface TracerouteResult {
	at: string;
	target: string;
	available: boolean;
	hops: TracerouteHop[];
	raw?: string;
	error?: string;
	simulated?: boolean;
}

export interface DnsLookupResult {
	at: string;
	hostname: string;
	type: string;
	available: boolean;
	records: string[];
	durationMs?: number;
	error?: string;
	simulated?: boolean;
}

export interface DiagnosticsOverview {
	connectivity: ConnectivityReport | null;
	interfaceStats: {
		lan: LanStatus;
		wan: WanStatus;
		lte: LteStatus;
		ipv6?: Ipv6WanStatus;
		deviceCount: number;
		wifiClients: number;
	} | null;
	signalHistory: Array<{
		t: number;
		rsrp: number | null;
		rsrq: number | null;
		snr: number | null;
		signalLevel: number | null;
	}>;
}
