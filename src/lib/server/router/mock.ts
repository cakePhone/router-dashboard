import type {
	CloudAccountStatus,
	Device,
	DhcpConfiguration,
	DhcpLease,
	DhcpReservation,
	FirewallSettings,
	GuestWifiConfiguration,
	LanStatus,
	LteSettings,
	RouterSnapshot,
	SmsMessage,
	WanStatus,
	WifiBand,
	WifiConfiguration,
} from '../../types';

interface MockState {
	messages: SmsMessage[];
	wifi: WifiBand[];
	wifiConfig: { host: WifiConfiguration; guest: GuestWifiConfiguration };
	dhcpConfig: DhcpConfiguration;
	reservations: DhcpReservation[];
	lteSettings: LteSettings;
	firewallSettings: FirewallSettings;
	devices: Device[];
	rebootedAt?: number;
}

const MOCK_KEY = Symbol.for('router-dashboard.mock-state');

function initialMessages(): SmsMessage[] {
	const now = Date.now();
	return [
		{
			id: 1,
			from: 'MEO',
			content: 'O seu plafond de dados esta a 25%. Tem 37,5 GB disponiveis este mes.',
			receivedAt: new Date(now - 2 * 3600_000).toISOString(),
			unread: true,
		},
		{
			id: 2,
			from: '+351 912 345 678',
			content: 'Cheguei a casa. Podes trazer o pao quando vieres?',
			receivedAt: new Date(now - 5 * 3600_000).toISOString(),
			unread: true,
		},
		{
			id: 3,
			from: 'Banco',
			content: 'Codigo de confirmacao: 482913. Nao partilhe este codigo com ninguem.',
			receivedAt: new Date(now - 26 * 3600_000).toISOString(),
			unread: false,
		},
		{
			id: 4,
			from: 'MEO',
			content: 'Bem-vindo ao servico 4G. Consulte a sua conta em meo.pt.',
			receivedAt: new Date(now - 3 * 24 * 3600_000).toISOString(),
			unread: false,
		},
	];
}

function initialWifi(): WifiBand[] {
	return [
		{
			id: 'host-2g',
			band: '2.4GHz',
			guest: false,
			enabled: true,
			ssid: 'Demo-Home',
			channel: 6,
			encryption: 'WPA2-PSK',
			clients: 0,
		},
		{
			id: 'guest-2g',
			band: '2.4GHz',
			guest: true,
			enabled: false,
			ssid: 'Demo-Home-Guest',
			channel: 6,
			encryption: 'WPA2-PSK',
			clients: 0,
		},
	];
}

function initialDevices(): Device[] {
	return [
		{
			mac: '3C:22:FB:8A:11:01',
			ip: '192.168.1.101',
			hostname: 'demo-laptop',
			connection: 'host-2g',
			active: true,
			signal: 5,
			rxRate: 144,
			txRate: 130,
			downSpeed: 2_400_000,
			upSpeed: 420_000,
			trafficUsage: 8_420_000_000,
			onlineTime: 18_240,
			packetsSent: 184_233,
			packetsReceived: 921_440,
		},
		{
			mac: 'A8:51:AB:22:74:9C',
			ip: '192.168.1.102',
			hostname: 'demo-phone',
			connection: 'host-2g',
			active: true,
			signal: 4,
			rxRate: 72,
			txRate: 65,
			downSpeed: 640_000,
			upSpeed: 180_000,
			trafficUsage: 3_140_000_000,
			onlineTime: 7_380,
			packetsSent: 64_100,
			packetsReceived: 318_200,
		},
		{
			mac: 'D4:6A:6A:19:33:7E',
			ip: '192.168.1.103',
			hostname: 'tv-sala',
			connection: 'host-2g',
			active: true,
			signal: 3,
			rxRate: 65,
			txRate: 39,
			downSpeed: 1_120_000,
			upSpeed: 24_000,
			trafficUsage: 21_800_000_000,
			onlineTime: 32_100,
			packetsSent: 22_400,
			packetsReceived: 1_842_000,
		},
		{
			mac: '9C:5C:8E:41:AA:02',
			ip: '192.168.1.104',
			hostname: 'demo-tablet',
			connection: 'host-2g',
			active: true,
			signal: 3,
			rxRate: 72,
			txRate: 58,
			downSpeed: 180_000,
			upSpeed: 60_000,
			trafficUsage: 1_240_000_000,
			onlineTime: 3_600,
			packetsSent: 12_800,
			packetsReceived: 98_200,
		},
		{
			mac: '00:1B:A9:5D:22:10',
			ip: '192.168.1.105',
			hostname: 'impressora-hp',
			connection: 'wired',
			active: true,
			downSpeed: 0,
			upSpeed: 0,
			trafficUsage: 42_000_000,
			onlineTime: 190_000,
			packetsSent: 1_240,
			packetsReceived: 3_800,
		},
		{
			mac: '50:02:91:77:3C:4D',
			ip: '192.168.1.106',
			hostname: 'tomada-cozinha',
			connection: 'host-2g',
			active: true,
			signal: 2,
			rxRate: 1,
			txRate: 1,
			downSpeed: 0,
			upSpeed: 1_200,
			trafficUsage: 8_400_000,
			onlineTime: 180_000,
			packetsSent: 420,
			packetsReceived: 610,
		},
		{
			mac: '24:5E:BE:70:19:88',
			ip: '192.168.1.110',
			hostname: 'nas-home',
			connection: 'wired',
			active: true,
			downSpeed: 0,
			upSpeed: 0,
			trafficUsage: 64_200_000_000,
			onlineTime: 300_000,
			packetsSent: 4_820_000,
			packetsReceived: 9_120_000,
		},
	];
}

function initialReservations(): DhcpReservation[] {
	return [
		{
			mac: '24:5E:BE:70:19:88',
			ip: '192.168.1.110',
			description: 'nas-home',
			enabled: true,
			stack: 'mock-1',
		},
		{
			mac: '00:1B:A9:5D:22:10',
			ip: '192.168.1.105',
			description: 'impressora-hp',
			enabled: true,
			stack: 'mock-2',
		},
	];
}

function createState(): MockState {
	const wifi = initialWifi();
	return {
		messages: initialMessages(),
		wifi,
		wifiConfig: {
			host: {
				id: 'host-2g',
				band: '2.4GHz',
				enabled: true,
				ssid: wifi[0].ssid || 'Demo-Home',
				hideSsid: false,
				channel: 6,
				autoChannel: true,
				possibleChannels: Array.from({ length: 13 }, (_, index) => index + 1),
				standard: 'n',
				bandwidth: 'Auto',
				transmitPower: '100',
				security: 'WPA2-PSK',
				hasPassword: true,
			},
			guest: {
				id: 'guest-2g',
				band: '2.4GHz',
				enabled: false,
				ssid: wifi[1].ssid || 'Demo-Home-Guest',
				hideSsid: false,
				hasPassword: true,
			},
		},
		dhcpConfig: {
			enabled: true,
			minAddress: '192.168.1.100',
			maxAddress: '192.168.1.199',
			leaseMinutes: 1440,
			gateway: '192.168.1.1',
			dnsServers: ['192.168.1.100', '1.1.1.1'],
			domainName: '',
		},
		reservations: initialReservations(),
		lteSettings: { mobileData: true, roaming: false, natEnabled: true },
		firewallSettings: { dmzEnabled: false, dmzIp: '', upnpEnabled: false },
		devices: initialDevices(),
	};
}

function state(): MockState {
	const globalState = globalThis as typeof globalThis & { [MOCK_KEY]?: MockState };
	if (!globalState[MOCK_KEY]) globalState[MOCK_KEY] = createState();
	return globalState[MOCK_KEY];
}

export function resetMockState(): void {
	(globalThis as typeof globalThis & { [MOCK_KEY]?: MockState })[MOCK_KEY] = createState();
}

function uptimeSeconds(): number {
	const rebootedAt = state().rebootedAt;
	if (rebootedAt) return Math.max(0, Math.floor((Date.now() - rebootedAt) / 1000));
	return 3 * 24 * 3600 + 14 * 3600 + 22 * 60;
}

function publicHost(routerHost: string): string {
	try {
		return new URL(routerHost).host;
	} catch {
		return routerHost;
	}
}

export function getMockWifi(): WifiBand[] {
	const devices = state().devices;
	return state().wifi.map((band) => ({
		...band,
		clients: devices.filter((device) => device.connection === band.id).length,
	}));
}

export function getMockDevices(): Device[] {
	return state().devices.map((device) => ({ ...device }));
}

export function getMockSms(): SmsMessage[] {
	return state().messages.map((message) => ({ ...message }));
}

export function getMockSnapshot(routerHost = '192.168.1.1'): RouterSnapshot {
	const devices = getMockDevices();
	const wifi = getMockWifi();
	const messages = getMockSms();
	const unread = messages.filter((message) => message.unread).length;
	const uptime = uptimeSeconds();

	return {
		mode: 'mock',
		fetchedAt: new Date().toISOString(),
		routerHost: publicHost(routerHost),
		firmware: {
			hardwareVersion: 'MB115-4G v1.0',
			model: 'MB115-4G',
			softwareVersion: '1.0.4 Build 240415 Rel. 12345n',
			description: '300 Mbps Wireless N 4G LTE Router',
			isFactoryDefault: false,
			ethernetPorts: 4,
		},
		wan: {
			connected: true,
			ipv4: '10.42.18.73',
			gateway: '10.42.0.1',
			netmask: '255.255.255.0',
			dns: ['212.113.192.2', '212.113.192.3'],
			mac: 'A4:2B:B0:7C:41:10',
			connectionType: 'LTE',
			uptimeSeconds: uptime,
			ipv6Enabled: true,
		},
		ipv6: {
			enabled: true,
			connected: true,
			address: '2001:db8:4f2a::10',
			gateway: 'fe80::1',
			dns: ['2001:db8::53', '2001:db8::54'],
			prefix: '2001:db8:4f2a::',
			prefixLength: 64,
			connectionType: 'LTE',
		},
		servingCell: {
			networkType: 7,
			band: 3,
			arfcn: 1650,
			rsrp: -78,
			rsrq: -9,
			rssi: -55,
			pci: 142,
			cellId: 1234567,
		},
		lan: {
			ipv4: '192.168.1.1',
			netmask: '255.255.255.0',
			mac: 'A4:2B:B0:7C:41:11',
			dhcpEnabled: state().dhcpConfig.enabled,
		},
		lte: {
			enabled: true,
			connected: true,
			networkType: '7',
			networkTypeLabel: '4G+ LTE',
			signalLevel: 4,
			rsrp: -78,
			rsrq: -9,
			snr: 18,
			isp: 'MEO',
			simStatus: '5',
			simStatusLabel: 'SIM unlocked. Authentication succeeded.',
			roaming: state().lteSettings.roaming,
			unreadSms: unread,
			dataUsedBytes: 12_400_000_000,
			dataLimitBytes: 50_000_000_000,
			rxSpeedBps: 3_200_000,
			txSpeedBps: 1_100_000,
			band: 3,
			earfcn: 1650,
			pci: 142,
			cellId: 1234567,
			rssi: -55,
			smsSendResult: '0',
		},
		devices,
		wifi,
		sms: { unread, latest: messages.slice(0, 3) },
		system: {
			cpuUsage: 0.12,
			memoryUsage: 0.38,
			memoryTotalBytes: 134_217_728,
			memoryFreeBytes: 83_214_874,
			uptimeSeconds: uptime,
		},
		warnings: [],
	};
}

export function getMockLeases(): DhcpLease[] {
	return state()
		.devices.filter((device) => device.ip && device.ip !== '0.0.0.0')
		.map((device) => ({
			mac: device.mac,
			ip: device.ip,
			hostname: device.hostname || 'unknown',
			leaseTime: device.connection === 'wired' ? 'Permanent' : '23:41:07',
		}));
}

export function getMockIpv4(): { wan: WanStatus; lan: LanStatus } {
	const snapshot = getMockSnapshot();
	return { wan: snapshot.wan, lan: snapshot.lan };
}

export function getMockReservations(): DhcpReservation[] {
	return state().reservations.map((reservation) => ({ ...reservation }));
}

export function getMockWifiConfiguration(): {
	host: WifiConfiguration;
	guest: GuestWifiConfiguration;
} {
	const { host, guest } = state().wifiConfig;
	return {
		host: { ...host, possibleChannels: [...host.possibleChannels] },
		guest: { ...guest },
	};
}

export function mockSetWifiConfiguration(input: {
	kind: 'host' | 'guest';
	enabled: boolean;
	ssid: string;
	password?: string;
	hideSsid: boolean;
	autoChannel?: boolean;
	channel?: number;
}): void {
	const current = state();
	if (input.kind === 'host') {
		current.wifiConfig.host.enabled = input.enabled;
		current.wifiConfig.host.ssid = input.ssid;
		current.wifiConfig.host.hideSsid = input.hideSsid;
		if (input.autoChannel !== undefined) current.wifiConfig.host.autoChannel = input.autoChannel;
		if (!input.autoChannel && input.channel !== undefined) {
			current.wifiConfig.host.channel = input.channel;
		}
		if (input.password) current.wifiConfig.host.hasPassword = true;
		const band = current.wifi.find((item) => item.id === 'host-2g');
		if (band) {
			band.enabled = input.enabled;
			band.ssid = input.ssid;
			band.channel = current.wifiConfig.host.channel;
		}
	} else {
		current.wifiConfig.guest.enabled = input.enabled;
		current.wifiConfig.guest.ssid = input.ssid;
		current.wifiConfig.guest.hideSsid = input.hideSsid;
		if (input.password) current.wifiConfig.guest.hasPassword = true;
		const band = current.wifi.find((item) => item.id === 'guest-2g');
		if (band) {
			band.enabled = input.enabled;
			band.ssid = input.ssid;
		}
	}
}

export function getMockDhcpConfiguration(): DhcpConfiguration {
	return {
		...state().dhcpConfig,
		dnsServers: [...state().dhcpConfig.dnsServers],
	};
}

export function mockSetDhcpConfiguration(input: DhcpConfiguration): void {
	state().dhcpConfig = { ...input, dnsServers: [...input.dnsServers] };
}

export function mockSaveReservation(
	originalMac: string | undefined,
	input: { mac: string; ip: string; enabled: boolean },
): void {
	const normalized = input.mac.toUpperCase();
	const existing = originalMac
		? state().reservations.find((item) => item.mac.toUpperCase() === originalMac.toUpperCase())
		: undefined;
	if (existing) {
		existing.mac = normalized;
		existing.ip = input.ip;
		existing.enabled = input.enabled;
		return;
	}
	state().reservations.push({
		mac: normalized,
		ip: input.ip,
		description: '',
		enabled: input.enabled,
		stack: `mock-${state().reservations.length + 1}`,
	});
}

export function mockSetReservationEnabled(mac: string, enabled: boolean): void {
	const existing = state().reservations.find(
		(item) => item.mac.toUpperCase() === mac.toUpperCase(),
	);
	if (existing) existing.enabled = enabled;
}

export function mockDeleteReservation(mac: string): void {
	state().reservations = state().reservations.filter(
		(item) => item.mac.toUpperCase() !== mac.toUpperCase(),
	);
}

export function getMockLteSettings(): LteSettings {
	return { ...state().lteSettings };
}

export function mockSetLteSettings(patch: Partial<LteSettings>): void {
	const current = state().lteSettings;
	if (patch.mobileData !== undefined) current.mobileData = patch.mobileData;
	if (patch.roaming !== undefined) current.roaming = patch.roaming;
	if (patch.natEnabled !== undefined) current.natEnabled = patch.natEnabled;
}

export function getMockFirewallSettings(): FirewallSettings {
	return { ...state().firewallSettings };
}

export function mockSetFirewallSettings(input: FirewallSettings): void {
	state().firewallSettings = { ...input };
}

export function getMockCloudStatus(): CloudAccountStatus {
	return {
		available: false,
		loggedIn: false,
		userSetting: 0,
		loginStatus: 0,
		bindStatus: 0,
		role: 0,
		serviceEnabled: false,
	};
}

export function mockMarkSmsRead(id: number): void {
	const message = state().messages.find((item) => item.id === id);
	if (message) message.unread = false;
}

export function mockDeleteSms(id: number): void {
	const messages = state().messages.filter((item) => item.id !== id);
	state().messages = messages.map((item, index) => ({ ...item, id: index + 1 }));
}

export function mockSendSms(_phone: string, _message: string): void {
	// Demo mode does not add sent messages to the received inbox.
}

export function mockSendUssd(command: string): string {
	if (/saldo|balance/i.test(command)) {
		return 'Saldo: 12,40 EUR. Validade: 2026-12-01. Plafond: 37,5 GB.';
	}
	if (/numero|number/i.test(command)) {
		return 'O seu numero: +351 912 345 678.';
	}
	return `Pedido processado. Resposta simulada para "${command}".`;
}

export function mockSetWifi(id: string, enabled: boolean): void {
	const band = state().wifi.find((item) => item.id === id);
	if (band) band.enabled = enabled;
	if (id === 'host-2g') state().wifiConfig.host.enabled = enabled;
	if (id === 'guest-2g') state().wifiConfig.guest.enabled = enabled;
}

export function mockReboot(): void {
	state().rebootedAt = Date.now();
}
