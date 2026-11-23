import type {
	Device,
	DhcpLease,
	LanStatus,
	RouterSnapshot,
	SmsMessage,
	WanStatus,
	WifiBand,
} from '../../types';

interface MockState {
	messages: SmsMessage[];
	wifi: WifiBand[];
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

function createState(): MockState {
	return {
		messages: initialMessages(),
		wifi: initialWifi(),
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
			ipv6Enabled: false,
		},
		lan: {
			ipv4: '192.168.1.1',
			netmask: '255.255.255.0',
			mac: 'A4:2B:B0:7C:41:11',
			dhcpEnabled: true,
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
			roaming: false,
			unreadSms: unread,
			dataUsedBytes: 12_400_000_000,
			dataLimitBytes: 50_000_000_000,
			rxSpeedBps: 3_200_000,
			txSpeedBps: 1_100_000,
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
}

export function mockReboot(): void {
	state().rebootedAt = Date.now();
}
