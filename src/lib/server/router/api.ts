import type {
	CloudAccountStatus,
	Device,
	DhcpConfiguration,
	DhcpLease,
	DhcpReservation,
	FirewallSettings,
	FirmwareInfo,
	GuestWifiConfiguration,
	Ipv6WanStatus,
	LanStatus,
	LteSettings,
	LteStatus,
	ServingCell,
	SmsMessage,
	SystemStats,
	WanStatus,
	WifiBand,
	WifiConfiguration,
} from '../../types';
import {
	ACT,
	attr,
	escapeActAttr,
	firstRecord,
	numberAttr,
	recordsOf,
	unescapeActAttr,
	type Act,
	type ActRecord,
	type ActResponse,
} from './act';
import { RouterError, RouterProtocolError } from './errors';
import {
	LTE_ACTIVE_BANDS,
	LTE_CONNECTED_STATUS,
	NETWORK_TYPES,
	SIM_STATUSES,
	WIFI_TARGETS,
	bandFromValue,
	cleanIpv6,
	formatLeaseTime,
	isValidIpv4,
	isValidMac,
	mergeDevices,
	normalizeDate,
	normalizeMac,
	normalizeSnr,
	parseDnsList,
	parseIpv6List,
	validatePhoneNumber,
	validateSmsMessage,
} from './protocol';

/**
 * Low-level contract between the typed Mercusys API and a live session.
 * RouterClient owns authentication, serialization and transport; MercusysApi
 * owns endpoint payloads, response parsing and validation.
 */
export interface ActTransport {
	act(acts: Act[]): Promise<ActResponse>;
}

export interface StatusBundle {
	wan: WanStatus;
	lan: LanStatus;
	wifi: WifiBand[];
	devices: Device[];
}

export interface DeviceTrafficStat {
	mac: string;
	rxSpeed?: number;
	txSpeed?: number;
	totalBytes?: number;
}

export interface CellLockInfo {
	locked: boolean;
	earfcn?: number;
	pci?: number;
	cellId?: number;
}

export interface UssdPollResult {
	sessionStatus: string;
	sendResult: string;
	response: string;
	ussdStatus: string;
}

export interface SmsOperationTarget {
	page?: number;
	stack?: string;
}

const MAX_SMS_PAGES = 20;
const SMS_STACK_PATTERN = /^\d+(?:,\d+){5}$/;
const SMS_SEND_POLL_ATTEMPTS = 60;
const SMS_SEND_POLL_INTERVAL_MS = 500;

function wait(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function optionalInt(record: ActRecord | undefined, key: string): number | undefined {
	return numberAttr(record, key);
}

function stringOrUndefined(record: ActRecord | undefined, key: string): string | undefined {
	const value = attr(record, key);
	return value ? value : undefined;
}

function findRecordKey(record: ActRecord | undefined, key: string): string | undefined {
	if (!record) return undefined;
	if (key in record) return key;
	const lower = key.toLowerCase();
	for (const candidate of Object.keys(record)) {
		if (candidate.toLowerCase() === lower) return candidate;
	}
	return undefined;
}

function recordAttr(record: ActRecord | undefined, ...keys: string[]): string {
	if (!record) return '';
	for (const key of keys) {
		const found = findRecordKey(record, key);
		if (found && record[found] !== undefined && record[found] !== '') return record[found];
	}
	return '';
}

function recordNumber(record: ActRecord | undefined, ...keys: string[]): number | undefined {
	const raw = recordAttr(record, ...keys);
	if (raw === '') return undefined;
	const parsed = Number(raw);
	return Number.isFinite(parsed) ? parsed : undefined;
}

function formatActAttrs(values: Record<string, string | number | undefined | null>): string[] {
	const attrs: string[] = [];
	for (const [key, value] of Object.entries(values)) {
		if (value === undefined || value === null) continue;
		attrs.push(`${key}=${value}`);
	}
	return attrs;
}

function parseChannelList(raw: string): number[] {
	const channels = new Set<number>();
	for (const part of raw.split(',')) {
		const token = part.trim();
		if (!token) continue;
		const range = token.match(/^(\d+)\s*-\s*(\d+)$/);
		if (range) {
			const start = Number(range[1]);
			const end = Number(range[2]);
			if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
				for (let channel = start; channel <= end; channel += 1) channels.add(channel);
			}
			continue;
		}
		const single = Number(token);
		if (Number.isInteger(single) && single > 0) channels.add(single);
	}
	return [...channels].sort((a, b) => a - b);
}

function hasControlChars(value: string): boolean {
	return /[\r\n\0]/.test(value);
}

function validateSsid(value: string): string {
	if (hasControlChars(value)) {
		throw new RouterError('SSID contains unsupported characters.', 'unsupported');
	}
	const length = new TextEncoder().encode(value).length;
	if (length < 1 || length > 32) {
		throw new RouterError('SSID must be between 1 and 32 bytes.', 'unsupported');
	}
	return value;
}

function validateWifiPassword(value: string): string {
	if (hasControlChars(value) || /[^\x20-\x7e]/.test(value)) {
		throw new RouterError('Wi-Fi password must contain printable ASCII characters.', 'unsupported');
	}
	if (value.length < 8 || value.length > 63) {
		throw new RouterError('Wi-Fi password must be between 8 and 63 characters.', 'unsupported');
	}
	return value;
}

function wifiSecurityLabel(record: ActRecord | undefined): string {
	const beacon = recordAttr(record, 'beaconType', 'BeaconType').toLowerCase();
	if (beacon === '11i') return 'WPA2-PSK';
	if (beacon === 'wpaand11i') return 'WPA/WPA2-PSK';
	if (beacon === 'wpa') return 'WPA-PSK';
	if (beacon === 'wpa3') return 'WPA3-Personal';
	if (beacon === '11iadwpa3') return 'WPA2/WPA3-Personal';
	if (beacon === 'basic') {
		const enc = recordAttr(record, 'basicEncryptionModes', 'BasicEncryptionModes').toLowerCase();
		return enc === 'none' || !enc ? 'Open' : 'WEP';
	}
	return beacon || 'Unknown';
}

/**
 * Fully typed wrapper for the Mercusys MB115-4G (TP-Link MR-derived) act API.
 * Every endpoint payload and response shape lives here so RouterClient only has
 * to deal with session/auth/mock concerns.
 */
export class MercusysApi {
	constructor(
		private readonly transport: ActTransport,
		private readonly sleep: (ms: number) => Promise<void> = wait,
	) {}

	private async act(acts: Act[]): Promise<ActResponse> {
		return this.transport.act(acts);
	}

	async getFirmware(): Promise<FirmwareInfo> {
		const response = await this.act([
			{
				type: ACT.GET,
				oid: 'IGD_DEV_INFO',
				attrs: ['hardwareVersion', 'modelName', 'softwareVersion', 'description', 'X_TP_IsFD'],
			},
		]);
		const record = firstRecord(response);
		if (!record) throw new RouterProtocolError('Firmware information was not reported.');

		return {
			hardwareVersion: attr(record, 'hardwareVersion'),
			model: attr(record, 'modelName', 'Mercusys MB115-4G'),
			softwareVersion: attr(record, 'softwareVersion'),
			description: stringOrUndefined(record, 'description'),
			isFactoryDefault:
				attr(record, 'X_TP_IsFD') === '' ? undefined : attr(record, 'X_TP_IsFD') === '1',
		};
	}

	async getEthernetPorts(): Promise<number | undefined> {
		const response = await this.act([
			{
				type: ACT.GET,
				oid: 'ETH_SWITCH',
				attrs: ['numberOfVirtualPorts'],
			},
		]);
		const record = firstRecord(response);
		return optionalInt(record, 'numberOfVirtualPorts');
	}

	async getStatusBundle(): Promise<StatusBundle> {
		const response = await this.act([
			{
				type: ACT.GS,
				oid: 'LAN_IP_INTF',
				attrs: ['X_TP_MACAddress', 'IPInterfaceIPAddress', 'IPInterfaceSubnetMask'],
			},
			{
				type: ACT.GS,
				oid: 'WAN_IP_CONN',
				attrs: [
					'enable',
					'MACAddress',
					'externalIPAddress',
					'defaultGateway',
					'name',
					'connectionStatus',
					'X_TP_IfName',
					'subnetMask',
					'DNSServers',
				],
			},
			{ type: ACT.GL, oid: 'LAN_WLAN', attrs: ['enable', 'X_TP_Band'] },
			{ type: ACT.GL, oid: 'LAN_WLAN_GUESTNET', attrs: ['enable', 'name'] },
			{
				type: ACT.GL,
				oid: 'LAN_HOST_ENTRY',
				attrs: ['IPAddress', 'MACAddress', 'hostName', 'X_TP_ConnType', 'active'],
			},
			{
				type: ACT.GS,
				oid: 'LAN_WLAN_ASSOC_DEV',
				attrs: ['associatedDeviceMACAddress', 'X_TP_TotalPacketsSent', 'X_TP_TotalPacketsReceived'],
			},
			{
				type: ACT.GET,
				oid: 'LAN_HOST_CFG',
				stack: '1,0,0,0,0,0',
				attrs: ['DHCPServerEnable'],
			},
		]);

		const lanRecord = firstRecord(response, '0');
		const dhcpRecord = firstRecord(response, '6');
		const lan: LanStatus = {
			mac: normalizeMac(attr(lanRecord, 'X_TP_MACAddress')) || undefined,
			ipv4: attr(lanRecord, 'IPInterfaceIPAddress') || undefined,
			netmask: attr(lanRecord, 'IPInterfaceSubnetMask') || undefined,
			dhcpEnabled: dhcpRecord ? attr(dhcpRecord, 'DHCPServerEnable') === '1' : undefined,
		};

		const wanRecords = recordsOf(response, '1');
		const wanRecord = wanRecords.find((record) => attr(record, 'enable') === '1') ?? wanRecords[0];
		const wanIp = attr(wanRecord, 'externalIPAddress');
		const wan: WanStatus = {
			connected:
				attr(wanRecord, 'connectionStatus') === 'Connected' || (!!wanIp && wanIp !== '0.0.0.0'),
			ipv4: wanIp && wanIp !== '0.0.0.0' ? wanIp : undefined,
			gateway: attr(wanRecord, 'defaultGateway') || undefined,
			netmask: attr(wanRecord, 'subnetMask') || undefined,
			dns: parseDnsList(attr(wanRecord, 'DNSServers')),
			mac: normalizeMac(attr(wanRecord, 'MACAddress')) || undefined,
			connectionType: attr(wanRecord, 'name') || undefined,
		};

		const wifi: WifiBand[] = [];
		recordsOf(response, '2').forEach((record, index) => {
			const band = bandFromValue(attr(record, 'X_TP_Band')) ?? (index === 1 ? '5GHz' : '2.4GHz');
			wifi.push({
				id: band === '5GHz' ? 'host-5g' : 'host-2g',
				band,
				guest: false,
				enabled: attr(record, 'enable') === '1',
				clients: 0,
			});
		});

		recordsOf(response, '3').forEach((record, index) => {
			const band: '2.4GHz' | '5GHz' = index === 1 ? '5GHz' : '2.4GHz';
			wifi.push({
				id: band === '5GHz' ? 'guest-5g' : 'guest-2g',
				band,
				guest: true,
				enabled: attr(record, 'enable') === '1',
				ssid: attr(record, 'name') || undefined,
				clients: 0,
			});
		});

		const devices = mergeDevices(
			recordsOf(response, '4'),
			recordsOf(response, '5'),
			attr,
			numberAttr,
		);

		const wifiWithClients = wifi.map((band) => ({
			...band,
			clients: devices.filter((device) => device.connection === band.id).length,
		}));

		return { wan, lan, wifi: wifiWithClients, devices };
	}

	async getDeviceTrafficStats(): Promise<DeviceTrafficStat[]> {
		const response = await this.act([{ type: ACT.GL, oid: 'STAT_ENTRY' }]);
		const stats: DeviceTrafficStat[] = [];
		for (const record of recordsOf(response, '0')) {
			const mac = normalizeMac(attr(record, 'macAddress'));
			if (!mac) continue;
			const rx = numberAttr(record, 'totalBytesRx') ?? 0;
			const tx = numberAttr(record, 'totalBytesTx') ?? 0;
			stats.push({
				mac,
				rxSpeed: numberAttr(record, 'currBytesRx'),
				txSpeed: numberAttr(record, 'currBytesTx'),
				totalBytes: rx + tx,
			});
		}
		return stats;
	}

	async getSystemStats(): Promise<SystemStats> {
		const response = await this.act([
			{ type: ACT.GET, oid: 'DAILY_PROC_STAT', attrs: ['CPUUsage'] },
			{ type: ACT.GET, oid: 'DAILY_MEM_STAT', attrs: ['total', 'free'] },
		]);
		const cpuRecord = firstRecord(response, '0');
		const memoryRecord = firstRecord(response, '1');
		if (!cpuRecord && !memoryRecord) {
			throw new RouterProtocolError('System statistics were not reported.');
		}

		const system: SystemStats = {};
		const cpuValue = attr(cpuRecord, 'CPUUsage').split(',')[0];
		const cpu = Number(cpuValue);
		if (cpuValue !== '' && Number.isFinite(cpu)) system.cpuUsage = cpu / 100;

		const total = numberAttr(memoryRecord, 'total');
		const free = numberAttr(memoryRecord, 'free');
		if (total && free !== undefined) {
			system.memoryTotalBytes = total;
			system.memoryFreeBytes = free;
			system.memoryUsage = (total - free) / total;
		}
		return system;
	}

	async getIpv4Status(): Promise<{ wan: WanStatus; lan: LanStatus }> {
		const response = await this.act([
			{
				type: ACT.GS,
				oid: 'LAN_IP_INTF',
				attrs: ['X_TP_MACAddress', 'IPInterfaceIPAddress', 'IPInterfaceSubnetMask'],
			},
			{
				type: ACT.GET,
				oid: 'LAN_HOST_CFG',
				stack: '1,0,0,0,0,0',
				attrs: ['DHCPServerEnable'],
			},
			{
				type: ACT.GS,
				oid: 'WAN_IP_CONN',
				attrs: [
					'enable',
					'MACAddress',
					'externalIPAddress',
					'defaultGateway',
					'name',
					'subnetMask',
					'DNSServers',
				],
			},
		]);

		const lanRecord = firstRecord(response, '0');
		const dhcpRecord = firstRecord(response, '1');
		const wanRecords = recordsOf(response, '2');
		const wanRecord = wanRecords.find((record) => attr(record, 'enable') === '1') ?? wanRecords[0];
		const wanIp = attr(wanRecord, 'externalIPAddress');

		return {
			lan: {
				mac: normalizeMac(attr(lanRecord, 'X_TP_MACAddress')) || undefined,
				ipv4: attr(lanRecord, 'IPInterfaceIPAddress') || undefined,
				netmask: attr(lanRecord, 'IPInterfaceSubnetMask') || undefined,
				dhcpEnabled: attr(dhcpRecord, 'DHCPServerEnable') === '1',
			},
			wan: {
				connected:
					attr(wanRecord, 'connectionStatus') === 'Connected' || (!!wanIp && wanIp !== '0.0.0.0'),
				ipv4: wanIp && wanIp !== '0.0.0.0' ? wanIp : undefined,
				gateway: attr(wanRecord, 'defaultGateway') || undefined,
				netmask: attr(wanRecord, 'subnetMask') || undefined,
				dns: parseDnsList(attr(wanRecord, 'DNSServers')),
				mac: normalizeMac(attr(wanRecord, 'MACAddress')) || undefined,
				connectionType: attr(wanRecord, 'name') || undefined,
			},
		};
	}

	async getIpv6Status(): Promise<Ipv6WanStatus> {
		const response = await this.act([
			{
				type: ACT.GS,
				oid: 'WAN_IP_CONN',
				attrs: [
					'enable',
					'X_TP_IPv6Enabled',
					'X_TP_IPv6ConnStatus',
					'X_TP_IPv6AddressingType',
					'connectionType',
					'X_TP_ExternalIPv6Address',
					'X_TP_DefaultIPv6Gateway',
					'X_TP_IPv6DNSServers',
					'X_TP_SitePrefix',
					'X_TP_SitePrefixLength',
				],
			},
		]);
		const records = recordsOf(response, '0');
		const record = records.find((item) => attr(item, 'enable') === '1') ?? records[0];
		if (!record) {
			return { enabled: false, connected: false, dns: [] };
		}
		const address = cleanIpv6(attr(record, 'X_TP_ExternalIPv6Address'));
		const enabled = attr(record, 'X_TP_IPv6Enabled') === '1';
		const connStatus = attr(record, 'X_TP_IPv6ConnStatus');
		const prefixLengthRaw = attr(record, 'X_TP_SitePrefixLength');
		const prefixLength = Number(prefixLengthRaw);

		return {
			enabled,
			connected: connStatus.toLowerCase() === 'connected' || (enabled && !!address),
			address,
			gateway: cleanIpv6(attr(record, 'X_TP_DefaultIPv6Gateway')),
			dns: parseIpv6List(attr(record, 'X_TP_IPv6DNSServers')),
			prefix: cleanIpv6(attr(record, 'X_TP_SitePrefix')),
			prefixLength:
				prefixLengthRaw !== '' && Number.isFinite(prefixLength) ? prefixLength : undefined,
			connectionType: attr(record, 'connectionType') || undefined,
		};
	}

	async getDhcpLeases(): Promise<DhcpLease[]> {
		const response = await this.act([
			{
				type: ACT.GL,
				oid: 'LAN_HOST_ENTRY',
				attrs: ['IPAddress', 'MACAddress', 'hostName', 'leaseTimeRemaining'],
			},
		]);

		return recordsOf(response, '0')
			.map((record) => ({
				mac: normalizeMac(attr(record, 'MACAddress')),
				ip: attr(record, 'IPAddress'),
				hostname: attr(record, 'hostName') || 'unknown',
				leaseTime: formatLeaseTime(attr(record, 'leaseTimeRemaining')),
			}))
			.filter((lease) => lease.mac && lease.ip);
	}

	async getDhcpReservations(): Promise<DhcpReservation[]> {
		const response = await this.act([{ type: ACT.GL, oid: 'LAN_DHCP_STATIC_ADDR' }]);
		return recordsOf(response, '0')
			.map((record) => ({
				mac: normalizeMac(attr(record, 'chaddr')),
				ip: attr(record, 'yiaddr'),
				description: attr(record, 'description'),
				enabled: attr(record, 'enable') === '1',
				stack: attr(record, '__stack') || undefined,
			}))
			.filter((reservation) => reservation.mac && reservation.ip);
	}

	async getLteStatus(): Promise<LteStatus> {
		const response = await this.act([
			{
				type: ACT.GET,
				oid: 'WAN_LTE_LINK_CFG',
				stack: '2,1,0,0,0,0',
				attrs: ['enable', 'connectStatus', 'networkType', 'roamingStatus', 'simStatus'],
			},
			{
				type: ACT.GET,
				oid: 'WAN_LTE_INTF_CFG',
				stack: '2,0,0,0,0,0',
				attrs: [
					'dataLimit',
					'enablePaymentDay',
					'curStatistics',
					'totalStatistics',
					'enableDataLimit',
					'limitation',
					'curRxSpeed',
					'curTxSpeed',
				],
			},
			{
				type: ACT.GET,
				oid: 'LTE_NET_STATUS',
				stack: '2,1,0,0,0,0',
				attrs: [
					'smsUnreadCount',
					'ussdStatus',
					'smsSendResult',
					'sigLevel',
					'rfInfoRsrp',
					'rfInfoRsrq',
					'rfInfoSnr',
				],
			},
			{
				type: ACT.GET,
				oid: 'LTE_PROF_STAT',
				stack: '2,1,0,0,0,0',
				attrs: ['spn', 'ispName'],
			},
		]);

		const link = firstRecord(response, '0');
		const intf = firstRecord(response, '1');
		const net = firstRecord(response, '2');
		const profile = firstRecord(response, '3');
		if (!link) throw new RouterProtocolError('LTE status was not reported.');

		const networkType = attr(link, 'networkType', '0');
		const simStatus = attr(link, 'simStatus', '0');
		const limitation = attr(intf, 'limitation');
		const dataLimit = attr(intf, 'dataLimit');
		const limitRaw = limitation || dataLimit || undefined;
		const limitNumber = limitRaw ? Number(limitRaw) : undefined;

		return {
			enabled: attr(link, 'enable') === '1',
			connected: attr(link, 'connectStatus') === LTE_CONNECTED_STATUS,
			networkType,
			networkTypeLabel: NETWORK_TYPES[networkType] ?? 'Unknown',
			signalLevel: Math.max(0, Math.min(5, numberAttr(net, 'sigLevel') ?? 0)),
			rsrp: numberAttr(net, 'rfInfoRsrp'),
			rsrq: numberAttr(net, 'rfInfoRsrq'),
			snr: normalizeSnr(numberAttr(net, 'rfInfoSnr')),
			isp: attr(profile, 'ispName') || attr(profile, 'spn'),
			simStatus,
			simStatusLabel: SIM_STATUSES[simStatus] ?? 'Unknown',
			roaming: attr(link, 'roamingStatus') === '1',
			unreadSms: numberAttr(net, 'smsUnreadCount') ?? 0,
			dataUsedBytes: numberAttr(intf, 'totalStatistics'),
			dataLimitBytes:
				limitNumber !== undefined && Number.isFinite(limitNumber) && limitNumber > 1_000_000
					? limitNumber
					: undefined,
			dataLimitRaw: limitRaw,
			rxSpeedBps: numberAttr(intf, 'curRxSpeed'),
			txSpeedBps: numberAttr(intf, 'curTxSpeed'),
			smsSendResult: stringOrUndefined(net, 'smsSendResult'),
		};
	}

	async getLteServingCell(): Promise<ServingCell | null> {
		const response = await this.act([
			{
				type: ACT.GET,
				oid: 'WAN_LTE_LINK_CFG',
				stack: '2,1,0,0,0,0',
				attrs: ['networkType'],
			},
			{
				type: ACT.GET,
				oid: 'LTE_NET_STATUS',
				stack: '2,1,0,0,0,0',
				attrs: ['rfInfoBand', 'rfInfoChannel', 'rfInfoRssi', 'rfInfoRsrp', 'rfInfoRsrq'],
			},
		]);
		const link = firstRecord(response, '0');
		const net = firstRecord(response, '1');
		const rawNetworkType = optionalInt(link, 'networkType');
		if (rawNetworkType !== 3 && rawNetworkType !== 7) return null;

		const rawBand = optionalInt(net, 'rfInfoBand');
		const band = rawBand !== undefined ? LTE_ACTIVE_BANDS[rawBand] : undefined;
		const arfcn = optionalInt(net, 'rfInfoChannel');
		if (band === undefined || !arfcn) return null;

		const level = (key: string): number | undefined => {
			const value = optionalInt(net, key);
			return value !== undefined && value !== 0 ? value : undefined;
		};

		return {
			networkType: rawNetworkType,
			band,
			arfcn,
			rsrp: level('rfInfoRsrp'),
			rsrq: level('rfInfoRsrq'),
			rssi: level('rfInfoRssi'),
		};
	}

	async getCellLockInfo(): Promise<CellLockInfo> {
		const response = await this.act([
			{
				type: ACT.GET,
				oid: 'LTE_CELL_LOCK',
				stack: '0,0,0,0,0,0',
				attrs: ['rfInfoCellIDLock', 'rfInfoEARFCN', 'rfInfoPCI', 'rfInfoCellID'],
			},
		]);
		const record = firstRecord(response);
		if (!record) throw new RouterProtocolError('Cell lock information was not reported.');
		const rawCellId = attr(record, 'rfInfoCellID');
		const cellId = rawCellId ? Number.parseInt(rawCellId, 16) : undefined;
		return {
			locked: attr(record, 'rfInfoCellIDLock') === '1',
			earfcn: optionalInt(record, 'rfInfoEARFCN'),
			pci: optionalInt(record, 'rfInfoPCI'),
			cellId: cellId !== undefined && Number.isFinite(cellId) ? cellId : undefined,
		};
	}

	/** Requests one page of the SIM inbox. Page numbers start at 1. */
	async getSmsPage(page: number, idOffset = 0): Promise<SmsMessage[]> {
		const safePage = Math.max(1, Math.trunc(page));
		const response = await this.act([
			{ type: ACT.SET, oid: 'LTE_SMS_RECVMSGBOX', attrs: [`PageNumber=${safePage}`] },
			{
				type: ACT.GL,
				oid: 'LTE_SMS_RECVMSGENTRY',
				attrs: ['index', 'from', 'content', 'receivedTime', 'unread'],
			},
		]);

		let records = recordsOf(response, '1');
		if (records.length === 0) records = recordsOf(response, '0');

		return records.map((record, index) => {
			const routerIndex = numberAttr(record, 'index');
			const stack = attr(record, '__stack') || `${index + 1},0,0,0,0,0`;
			return {
				id:
					routerIndex !== undefined && Number.isInteger(routerIndex) && routerIndex >= 1
						? routerIndex
						: idOffset + index + 1,
				from: attr(record, 'from') || 'Unknown',
				content: unescapeActAttr(attr(record, 'content')),
				receivedAt: normalizeDate(attr(record, 'receivedTime')),
				unread: attr(record, 'unread') === '1',
				box: 'inbox' as const,
				page: safePage,
				stack,
			};
		});
	}

	/** Retrieves the inbox across pages, stopping on empty or repeated pages. */
	async getSms(): Promise<SmsMessage[]> {
		const messages: SmsMessage[] = [];
		const usedIds = new Set<number>();
		const seen = new Set<string>();
		let previousSignature = '';
		let fallbackId = 0;

		for (let page = 1; page <= MAX_SMS_PAGES; page += 1) {
			const entries = await this.getSmsPage(page, messages.length);
			if (entries.length === 0) break;

			const signature = entries
				.map((entry) => `${entry.id}|${entry.from}|${entry.receivedAt}|${entry.content}`)
				.join('\u0001');
			if (signature === previousSignature) break;
			previousSignature = signature;

			let added = 0;
			for (const entry of entries) {
				const key = `${entry.from}|${entry.receivedAt}|${entry.content}|${entry.unread}`;
				if (seen.has(key)) continue;
				seen.add(key);
				added += 1;

				let id = entry.id;
				if (usedIds.has(id)) {
					fallbackId = Math.max(fallbackId, ...usedIds) + 1;
					id = fallbackId;
				}
				usedIds.add(id);
				fallbackId = Math.max(fallbackId, id);
				messages.push({ ...entry, id });
			}

			// A non-empty page with no new messages means the router ignored Paging.
			if (added === 0) break;
		}

		return messages;
	}

	async sendSms(phone: string, message: string): Promise<void> {
		let normalized: string;
		let body: string;
		try {
			normalized = validatePhoneNumber(phone);
			body = validateSmsMessage(message);
		} catch (error) {
			throw new RouterError(
				error instanceof Error ? error.message : 'Invalid SMS input.',
				'unsupported',
				{
					hint: 'Use digits and an optional leading + for the number, and 1-480 characters for the message.',
				},
			);
		}

		await this.act([
			{
				type: ACT.SET,
				oid: 'LTE_SMS_SENDNEWMSG',
				attrs: ['index=1', `to=${normalized}`, `textContent=${escapeActAttr(body)}`],
			},
		]);

		// The router UI sends the act above and then polls LTE_SMS_SENDNEWMSG.sendResult:
		// 1 = sent, 2 = modem busy, 3 = pending (retry every 500 ms), anything else = failed.
		for (let attempt = 0; attempt < SMS_SEND_POLL_ATTEMPTS; attempt += 1) {
			const response = await this.act([
				{ type: ACT.GET, oid: 'LTE_SMS_SENDNEWMSG', attrs: ['sendResult'] },
			]);
			const record = firstRecord(response, '0') ?? firstRecord(response);
			const result = attr(record, 'sendResult');

			if (result === '1') return;
			if (result === '2') {
				throw new RouterError(
					'The modem is busy and could not send the SMS. Try again later.',
					'unsupported',
					{
						hint: 'Wait a moment before retrying; the modem rejected this request as busy.',
					},
				);
			}
			if (result === '3') {
				await this.sleep(SMS_SEND_POLL_INTERVAL_MS);
				continue;
			}
			throw new RouterError(
				`The router could not send the SMS (modem result ${result || 'empty'}).`,
				'unsupported',
				{
					hint: 'Check the SIM SMS service, Message Center settings and signal in the router UI. The router log may show the modem error.',
				},
			);
		}

		throw new RouterError('The router did not confirm the SMS send in time.', 'unsupported', {
			hint: 'The modem stayed busy; check the router UI and SIM SMS status before retrying.',
		});
	}

	private smsRowActs(
		id: number,
		target: SmsOperationTarget | undefined,
		operation: 'read' | 'delete',
	): Act[] {
		const stack =
			target?.stack && SMS_STACK_PATTERN.test(target.stack) ? target.stack : `${id},0,0,0,0,0`;
		const acts: Act[] = [];
		if (target?.page !== undefined && Number.isInteger(target.page) && target.page > 0) {
			acts.push({
				type: ACT.SET,
				oid: 'LTE_SMS_RECVMSGBOX',
				attrs: [`PageNumber=${target.page}`],
			});
		}
		if (operation === 'read') {
			acts.push({
				type: ACT.SET,
				oid: 'LTE_SMS_RECVMSGENTRY',
				stack,
				attrs: ['unread=0'],
			});
		} else {
			acts.push({
				type: ACT.DEL,
				oid: 'LTE_SMS_RECVMSGENTRY',
				stack,
			});
		}
		return acts;
	}

	async markSmsRead(id: number, target?: SmsOperationTarget): Promise<void> {
		if (!Number.isInteger(id) || id < 1) {
			throw new RouterError('Invalid message id.', 'unsupported');
		}
		await this.act(this.smsRowActs(id, target, 'read'));
	}

	async deleteSms(id: number, target?: SmsOperationTarget): Promise<void> {
		if (!Number.isInteger(id) || id < 1) {
			throw new RouterError('Invalid message id.', 'unsupported');
		}
		await this.act(this.smsRowActs(id, target, 'delete'));
	}

	async startUssd(command: string): Promise<void> {
		if (!command.trim() || command.length > 180) {
			throw new RouterError('Invalid USSD command.', 'unsupported', {
				hint: 'The command must be between 1 and 180 characters.',
			});
		}
		await this.act([
			{
				type: ACT.SET,
				oid: 'LTE_USSD',
				attrs: ['action=1', `reqContent=${escapeActAttr(command)}`],
			},
		]);
	}

	async pollUssd(): Promise<UssdPollResult> {
		const response = await this.act([
			{
				type: ACT.GET,
				oid: 'LTE_USSD',
				attrs: ['sessionStatus', 'sendResult', 'response', 'ussdStatus'],
			},
		]);
		const record = firstRecord(response);
		return {
			sessionStatus: attr(record, 'sessionStatus', '0'),
			sendResult: attr(record, 'sendResult', '0'),
			response: unescapeActAttr(attr(record, 'response')),
			ussdStatus: attr(record, 'ussdStatus', '0'),
		};
	}

	async setWifiEnabled(id: string, enabled: boolean): Promise<void> {
		const target = WIFI_TARGETS[id];
		if (!target) throw new RouterError('Unknown Wi-Fi band.', 'unsupported');
		await this.act([
			{
				type: ACT.SET,
				oid: target.oid,
				stack: target.stack,
				attrs: [`enable=${enabled ? 1 : 0}`],
			},
		]);
	}

	private async readPrimaryWlan(): Promise<ActRecord> {
		const response = await this.act([
			{
				type: ACT.GL,
				oid: 'LAN_WLAN',
				attrs: [
					'Name',
					'Standard',
					'SSID',
					'X_TP_Band',
					'RegulatoryDomain',
					'PossibleChannels',
					'AutoChannelEnable',
					'Channel',
					'X_TP_Bandwidth',
					'Enable',
					'SSIDAdvertisementEnabled',
					'BeaconType',
					'BasicEncryptionModes',
					'BasicAuthenticationMode',
					'WPAEncryptionModes',
					'WPAAuthenticationMode',
					'IEEE11iEncryptionModes',
					'IEEE11iAuthenticationMode',
					'X_TP_PreSharedKey',
					'TransmitPowerSupported',
					'TransmitPower',
				],
			},
		]);
		const records = recordsOf(response, '0');
		const primary =
			records.find((record) => recordAttr(record, 'X_TP_Band') === '2.4GHz') ?? records[0];
		if (!primary) throw new RouterProtocolError('Wi-Fi configuration was not reported.');
		return primary;
	}

	private async readGuestWlan(): Promise<{ guestNet?: ActRecord; guestRow?: ActRecord }> {
		const primary = await this.readPrimaryWlan();
		const stack = attr(primary, '__stack') || '1,1,0,0,0,0';
		const response = await this.act([
			{
				type: ACT.GET,
				oid: 'LAN_WLAN_GUESTNET',
				stack,
				attrs: [
					'Enable',
					'Name',
					'IsModified',
					'LANAccessEnable',
					'USBAccessEnable',
					'EachOtherAccessEnable',
					'TCEnable',
				],
			},
			{
				type: ACT.GS,
				oid: 'LAN_WLAN_MSSIDENTRY',
				pstack: stack,
				attrs: [
					'Name',
					'Enable',
					'SSID',
					'SSIDAdvertisementEnable',
					'isolateClients',
					'BeaconType',
					'BasicAuthenticationMode',
					'WEPKeyIndex',
					'BasicEncryptionModes',
					'WPAEncryptionModes',
					'WPAAuthenticationMode',
					'IEEE11iEncryptionModes',
					'IEEE11iAuthenticationMode',
					'PreSharedKey',
				],
			},
		]);
		const guestNet = firstRecord(response, '0');
		const rows = recordsOf(response, '1');
		const guestName = recordAttr(guestNet, 'name', 'Name');
		const guestRow = rows.find((row) => recordAttr(row, 'name', 'Name') === guestName) ?? rows[0];
		return { guestNet, guestRow };
	}

	async getWifiConfiguration(): Promise<{
		host: WifiConfiguration;
		guest: GuestWifiConfiguration | null;
	}> {
		const primary = await this.readPrimaryWlan();
		const stack = attr(primary, '__stack') || '1,1,0,0,0,0';
		const extra = await this.act([
			{
				type: ACT.GET,
				oid: 'LAN_WLAN_GUESTNET',
				stack,
				attrs: [
					'Enable',
					'Name',
					'IsModified',
					'LANAccessEnable',
					'USBAccessEnable',
					'EachOtherAccessEnable',
					'TCEnable',
				],
			},
			{
				type: ACT.GS,
				oid: 'LAN_WLAN_MSSIDENTRY',
				pstack: stack,
				attrs: [
					'Name',
					'Enable',
					'SSID',
					'SSIDAdvertisementEnable',
					'isolateClients',
					'BeaconType',
					'BasicAuthenticationMode',
					'WEPKeyIndex',
					'BasicEncryptionModes',
					'WPAEncryptionModes',
					'WPAAuthenticationMode',
					'IEEE11iEncryptionModes',
					'IEEE11iAuthenticationMode',
					'PreSharedKey',
				],
			},
		]);
		const guestNet = firstRecord(extra, '0');
		const mssidRows = recordsOf(extra, '1');
		const guestName = recordAttr(guestNet, 'name', 'Name');
		const guestRow =
			mssidRows.find((row) => recordAttr(row, 'name', 'Name') === guestName) ?? mssidRows[0];
		const channel = recordNumber(primary, 'Channel', 'channel') ?? 0;
		const host: WifiConfiguration = {
			id: 'host-2g',
			band: recordAttr(primary, 'X_TP_Band') || '2.4GHz',
			enabled: recordAttr(primary, 'enable', 'Enable') === '1',
			ssid: recordAttr(primary, 'SSID'),
			hideSsid: recordAttr(primary, 'SSIDAdvertisementEnabled') === '0',
			channel: channel > 0 ? channel : 1,
			autoChannel: recordAttr(primary, 'autoChannelEnable', 'AutoChannelEnable') === '1',
			possibleChannels: parseChannelList(
				recordAttr(primary, 'possibleChannels', 'PossibleChannels'),
			),
			standard: recordAttr(primary, 'standard', 'Standard') || undefined,
			bandwidth: recordAttr(primary, 'X_TP_Bandwidth') || undefined,
			transmitPower: recordAttr(primary, 'transmitPower', 'TransmitPower') || undefined,
			security: wifiSecurityLabel(primary),
			hasPassword: Boolean(recordAttr(primary, 'X_TP_PreSharedKey')),
		};

		let guest: GuestWifiConfiguration | null = null;
		if (guestRow) {
			guest = {
				id: 'guest-2g',
				band: '2.4GHz',
				enabled: recordAttr(guestRow, 'enable', 'Enable') === '1',
				ssid: recordAttr(guestRow, 'SSID'),
				hideSsid: recordAttr(guestRow, 'SSIDAdvertisementEnable') === '0',
				hasPassword: Boolean(recordAttr(guestRow, 'preSharedKey', 'PreSharedKey')),
			};
		}
		return { host, guest };
	}

	async setWifiConfiguration(input: {
		kind: 'host' | 'guest';
		enabled: boolean;
		ssid: string;
		password?: string;
		hideSsid: boolean;
		autoChannel?: boolean;
		channel?: number;
	}): Promise<void> {
		const ssid = validateSsid(input.ssid);
		const password = input.password ? validateWifiPassword(input.password) : undefined;

		if (input.kind === 'host') {
			const primary = await this.readPrimaryWlan();
			const stack = attr(primary, '__stack') || '1,1,0,0,0,0';
			const possible = parseChannelList(
				recordAttr(primary, 'possibleChannels', 'PossibleChannels'),
			);
			const autoChannel = input.autoChannel !== false;
			const channel = input.channel ?? recordNumber(primary, 'Channel', 'channel') ?? 1;
			if (!autoChannel && !Number.isInteger(channel)) {
				throw new RouterError('Invalid Wi-Fi channel.', 'unsupported');
			}
			if (!autoChannel && possible.length > 0 && !possible.includes(channel)) {
				throw new RouterError(`Channel ${channel} is not available on this band.`, 'unsupported');
			}

			const originalBeacon = recordAttr(primary, 'beaconType', 'BeaconType') || '11i';
			const isBasic = originalBeacon.toLowerCase() === 'basic';
			const values: Record<string, string | number | undefined> = {
				enable: input.enabled ? 1 : 0,
				SSID: ssid,
				SSIDAdvertisementEnabled: input.hideSsid ? 0 : 1,
				standard: recordAttr(primary, 'standard', 'Standard') || 'n',
				X_TP_Bandwidth: recordAttr(primary, 'X_TP_Bandwidth') || 'Auto',
				autoChannelEnable: autoChannel ? 1 : 0,
				transmitPower: recordAttr(primary, 'transmitPower', 'TransmitPower') || '100',
				beaconType: originalBeacon,
			};
			if (!autoChannel) values.channel = channel;
			if (isBasic) {
				values.basicEncryptionModes =
					recordAttr(primary, 'basicEncryptionModes', 'BasicEncryptionModes') || 'None';
				values.basicAuthenticationMode =
					recordAttr(primary, 'basicAuthenticationMode', 'BasicAuthenticationMode') || 'None';
				if (password) {
					values.beaconType = '11i';
					values.WPAEncryptionModes = 'AESEncryption';
					values.WPAAuthenticationMode = 'PSKAuthentication';
					values.IEEE11iEncryptionModes = 'AESEncryption';
					values.IEEE11iAuthenticationMode = 'PSKAuthentication';
					values.X_TP_PreSharedKey = password;
				}
			} else {
				values.basicEncryptionModes =
					recordAttr(primary, 'basicEncryptionModes', 'BasicEncryptionModes') || 'None';
				values.WPAEncryptionModes =
					recordAttr(primary, 'WPAEncryptionModes') || 'TKIPandAESEncryption';
				values.WPAAuthenticationMode =
					recordAttr(primary, 'WPAAuthenticationMode') || 'PSKAuthentication';
				values.IEEE11iEncryptionModes =
					recordAttr(primary, 'IEEE11iEncryptionModes') || 'AESEncryption';
				values.IEEE11iAuthenticationMode =
					recordAttr(primary, 'IEEE11iAuthenticationMode') || 'PSKAuthentication';
				if (password) values.X_TP_PreSharedKey = password;
			}
			await this.act([{ type: ACT.SET, oid: 'LAN_WLAN', stack, attrs: formatActAttrs(values) }]);
			return;
		}

		const { guestRow } = await this.readGuestWlan();
		if (!guestRow)
			throw new RouterError('Guest Wi-Fi is not reported by the router.', 'unsupported');
		const rowStack = attr(guestRow, '__stack');
		if (!rowStack) throw new RouterProtocolError('Could not resolve the guest Wi-Fi row.');
		const originalBeacon = recordAttr(guestRow, 'BeaconType', 'beaconType') || '11i';
		const isBasic = originalBeacon.toLowerCase() === 'basic';
		const values: Record<string, string | number | undefined> = {
			enable: input.enabled ? 1 : 0,
			SSID: ssid,
			SSIDAdvertisementEnable: input.hideSsid ? 0 : 1,
			isolateClients: recordAttr(guestRow, 'isolateClients') || '0',
			beaconType: originalBeacon,
		};
		if (!isBasic) {
			values.IEEE11iAuthenticationMode =
				recordAttr(guestRow, 'IEEE11iAuthenticationMode') || 'PSKAuthentication';
			values.IEEE11iEncryptionModes =
				recordAttr(guestRow, 'IEEE11iEncryptionModes') || 'AESEncryption';
		}
		if (password) {
			values.preSharedKey = password;
			values.beaconType = '11i';
			values.IEEE11iAuthenticationMode = 'PSKAuthentication';
			values.IEEE11iEncryptionModes = 'AESEncryption';
		}
		await this.act([
			{
				type: ACT.SET,
				oid: 'LAN_WLAN_MSSIDENTRY',
				stack: rowStack,
				attrs: formatActAttrs(values),
			},
		]);
	}

	private async defaultBridgeStack(): Promise<string> {
		const response = await this.act([
			{ type: ACT.GL, oid: 'L2_BRIDGING_ENTRY', attrs: ['bridgeName'] },
		]);
		const rows = recordsOf(response, '0');
		const record = rows.find((row) => recordAttr(row, 'bridgeName') === 'Default') ?? rows[0];
		const stack = attr(record, '__stack');
		if (stack) return stack;
		return '1,0,0,0,0,0';
	}

	private async readDhcpRecord(): Promise<{ stack: string; record: ActRecord }> {
		const stack = await this.defaultBridgeStack();
		const response = await this.act([{ type: ACT.GET, oid: 'LAN_HOST_CFG', stack, attrs: [] }]);
		const record = firstRecord(response, '0');
		if (!record) throw new RouterProtocolError('DHCP configuration was not reported.');
		return { stack: attr(record, '__stack') || stack, record };
	}

	async getDhcpConfiguration(): Promise<DhcpConfiguration> {
		const { record } = await this.readDhcpRecord();
		const leaseSeconds = recordNumber(record, 'DHCPLeaseTime') ?? 86400;
		const dns = recordAttr(record, 'DNSServers')
			.split(',')
			.map((value) => value.trim())
			.filter((value) => value !== '');
		return {
			enabled: recordAttr(record, 'DHCPServerEnable') === '1',
			minAddress: recordAttr(record, 'minAddress'),
			maxAddress: recordAttr(record, 'maxAddress'),
			leaseMinutes: Math.max(1, Math.round(leaseSeconds / 60)),
			gateway: recordAttr(record, 'IPRouters'),
			dnsServers: dns,
			domainName: recordAttr(record, 'domainName'),
		};
	}

	async setDhcpConfiguration(input: DhcpConfiguration): Promise<void> {
		const { stack, record } = await this.readDhcpRecord();
		const values: Record<string, string | number | undefined> = {
			DHCPServerEnable: input.enabled ? 1 : 0,
			DHCPRelay: recordAttr(record, 'DHCPRelay') || '0',
		};
		if (input.enabled) {
			for (const [label, value] of [
				['start address', input.minAddress],
				['end address', input.maxAddress],
			] as const) {
				if (!isValidIpv4(value)) {
					throw new RouterError(`Invalid DHCP ${label}.`, 'unsupported');
				}
			}
			if (!isValidIpv4(input.gateway)) {
				throw new RouterError('Invalid DHCP gateway address.', 'unsupported');
			}
			if (
				!Number.isFinite(input.leaseMinutes) ||
				input.leaseMinutes < 1 ||
				input.leaseMinutes > 2880
			) {
				throw new RouterError('DHCP lease must be between 1 and 2880 minutes.', 'unsupported');
			}
			for (const dns of input.dnsServers) {
				if (dns && !isValidIpv4(dns)) {
					throw new RouterError('Invalid DHCP DNS server address.', 'unsupported');
				}
			}
			if (hasControlChars(input.domainName) || input.domainName.length > 64) {
				throw new RouterError('Invalid DHCP domain name.', 'unsupported');
			}
			values.minAddress = input.minAddress;
			values.maxAddress = input.maxAddress;
			values.IPRouters = input.gateway;
			values.DHCPLeaseTime = Math.round(input.leaseMinutes * 60);
			values.domainName = input.domainName;
			values.DNSServers = `${input.dnsServers[0] || '0.0.0.0'},${input.dnsServers[1] || '0.0.0.0'}`;
			if (values.DHCPRelay === '1') {
				values.X_TP_DhcpRelayServer = recordAttr(record, 'X_TP_DhcpRelayServer');
			}
		}
		await this.act([{ type: ACT.SET, oid: 'LAN_HOST_CFG', stack, attrs: formatActAttrs(values) }]);
	}

	private async findDhcpReservation(macInput: string): Promise<DhcpReservation> {
		const normalized = normalizeMac(macInput);
		const reservations = await this.getDhcpReservations();
		const found = reservations.find((item) => normalizeMac(item.mac) === normalized);
		if (!found || !found.stack) {
			throw new RouterError('DHCP reservation was not found.', 'unsupported');
		}
		return found;
	}

	async addDhcpReservation(input: { mac: string; ip: string; enabled: boolean }): Promise<void> {
		const mac = normalizeMac(input.mac);
		if (!isValidMac(mac)) throw new RouterError('Invalid reservation MAC address.', 'unsupported');
		if (!isValidIpv4(input.ip))
			throw new RouterError('Invalid reserved IP address.', 'unsupported');
		const reservations = await this.getDhcpReservations();
		if (reservations.some((item) => normalizeMac(item.mac) === mac)) {
			throw new RouterError('A reservation for this MAC address already exists.', 'unsupported');
		}
		if (reservations.some((item) => item.ip.trim() === input.ip)) {
			throw new RouterError(
				`${input.ip} is already reserved for another MAC address.`,
				'unsupported',
			);
		}
		const bridgeStack = await this.defaultBridgeStack();
		await this.act([
			{
				type: ACT.ADD,
				oid: 'LAN_DHCP_STATIC_ADDR',
				pstack: bridgeStack,
				attrs: formatActAttrs({
					chaddr: mac,
					yiaddr: input.ip,
					enable: input.enabled ? 1 : 0,
				}),
			},
		]);
	}

	async updateDhcpReservation(
		macInput: string,
		input: { mac: string; ip: string; enabled: boolean },
	): Promise<void> {
		const mac = normalizeMac(input.mac);
		if (!isValidMac(mac)) throw new RouterError('Invalid reservation MAC address.', 'unsupported');
		if (!isValidIpv4(input.ip))
			throw new RouterError('Invalid reserved IP address.', 'unsupported');
		const normalizedOriginal = normalizeMac(macInput);
		const reservations = await this.getDhcpReservations();
		const existing = reservations.find((item) => normalizeMac(item.mac) === normalizedOriginal);
		if (!existing || !existing.stack) {
			throw new RouterError('DHCP reservation was not found.', 'unsupported');
		}
		const others = reservations.filter((item) => normalizeMac(item.mac) !== normalizedOriginal);
		if (mac !== normalizedOriginal && others.some((item) => normalizeMac(item.mac) === mac)) {
			throw new RouterError('A reservation for this MAC address already exists.', 'unsupported');
		}
		if (others.some((item) => item.ip.trim() === input.ip)) {
			throw new RouterError(
				`${input.ip} is already reserved for another MAC address.`,
				'unsupported',
			);
		}
		await this.act([
			{
				type: ACT.SET,
				oid: 'LAN_DHCP_STATIC_ADDR',
				stack: existing.stack,
				attrs: formatActAttrs({
					chaddr: mac,
					yiaddr: input.ip,
					enable: input.enabled ? 1 : 0,
				}),
			},
		]);
	}

	async setDhcpReservationEnabled(macInput: string, enabled: boolean): Promise<void> {
		const existing = await this.findDhcpReservation(macInput);
		await this.act([
			{
				type: ACT.SET,
				oid: 'LAN_DHCP_STATIC_ADDR',
				stack: existing.stack,
				attrs: [`enable=${enabled ? 1 : 0}`],
			},
		]);
	}

	async deleteDhcpReservation(macInput: string): Promise<void> {
		const existing = await this.findDhcpReservation(macInput);
		await this.act([{ type: ACT.DEL, oid: 'LAN_DHCP_STATIC_ADDR', stack: existing.stack }]);
	}

	private async readLteWanRecord(): Promise<{ stack: string; record: ActRecord }> {
		const common = await this.act([
			{ type: ACT.GL, oid: 'WAN_COMMON_INTF_CFG', attrs: ['WANAccessType'] },
		]);
		const lteCommon = recordsOf(common, '0').find(
			(record) => recordAttr(record, 'WANAccessType') === 'LTE',
		);
		let stack = '2,1,0,0,0,0';
		if (lteCommon && attr(lteCommon, '__stack')) {
			const top = attr(lteCommon, '__stack').split(',')[0];
			const list = await this.act([
				{ type: ACT.GL, oid: 'LTE_WAN_CFG', attrs: ['dataSwitchStatusBackup'] },
			]);
			const row = recordsOf(list, '0').find((item) => attr(item, '__stack').split(',')[0] === top);
			if (row && attr(row, '__stack')) stack = attr(row, '__stack');
		}
		const response = await this.act([{ type: ACT.GET, oid: 'LTE_WAN_CFG', stack, attrs: [] }]);
		const record = firstRecord(response, '0');
		if (!record) throw new RouterProtocolError('LTE settings were not reported.');
		return { stack: attr(record, '__stack') || stack, record };
	}

	async getLteSettings(): Promise<LteSettings> {
		const { record } = await this.readLteWanRecord();
		return {
			mobileData: recordAttr(record, 'dataSwitchStatusBackup') === '1',
			roaming: recordAttr(record, 'roamingEnabled') === '1',
			natEnabled: recordAttr(record, 'NATEnabled') === '1',
		};
	}

	async setLteSettings(patch: Partial<LteSettings>): Promise<void> {
		const { stack, record } = await this.readLteWanRecord();
		const values: Record<string, string | number> = {};
		const mobileData = recordAttr(record, 'dataSwitchStatusBackup') === '1';
		const roaming = recordAttr(record, 'roamingEnabled') === '1';
		const natEnabled = recordAttr(record, 'NATEnabled') === '1';
		if (patch.mobileData !== undefined && patch.mobileData !== mobileData) {
			values.dataSwitchStatusBackup = patch.mobileData ? 1 : 0;
		}
		if (patch.roaming !== undefined && patch.roaming !== roaming) {
			values.roamingEnabled = patch.roaming ? 1 : 0;
		}
		if (patch.natEnabled !== undefined && patch.natEnabled !== natEnabled) {
			values.NATEnabled = patch.natEnabled ? 1 : 0;
		}
		if (Object.keys(values).length === 0) return;
		values.profileAction = 0;
		await this.act([{ type: ACT.SET, oid: 'LTE_WAN_CFG', stack, attrs: formatActAttrs(values) }]);
	}

	async getFirewallSettings(): Promise<FirewallSettings> {
		const dmzResponse = await this.act([{ type: ACT.GET, oid: 'DMZ_HOST_CFG', attrs: [] }]);
		const upnpResponse = await this.act([{ type: ACT.GET, oid: 'UPNP_CFG', attrs: [] }]);
		const dmz = firstRecord(dmzResponse, '0');
		const upnp = firstRecord(upnpResponse, '0');
		return {
			dmzEnabled: recordAttr(dmz, 'enable') === '1',
			dmzIp: recordAttr(dmz, 'IPAddress'),
			upnpEnabled: recordAttr(upnp, 'enable') === '1',
		};
	}

	async setFirewallSettings(input: FirewallSettings): Promise<void> {
		if (input.dmzEnabled && !isValidIpv4(input.dmzIp)) {
			throw new RouterError('Enter a valid DMZ host IPv4 address.', 'unsupported');
		}
		if (input.dmzIp && !isValidIpv4(input.dmzIp)) {
			throw new RouterError('Invalid DMZ host IPv4 address.', 'unsupported');
		}
		const dmzResponse = await this.act([{ type: ACT.GET, oid: 'DMZ_HOST_CFG', attrs: [] }]);
		const upnpResponse = await this.act([{ type: ACT.GET, oid: 'UPNP_CFG', attrs: [] }]);
		const dmz = firstRecord(dmzResponse, '0');
		const upnp = firstRecord(upnpResponse, '0');
		const currentDmzEnabled = recordAttr(dmz, 'enable') === '1';
		const currentDmzIp = recordAttr(dmz, 'IPAddress');
		const nextDmzIp = input.dmzIp || '0.0.0.0';
		const currentUpnpEnabled =
			recordAttr(upnp, 'enable') === '1' || recordAttr(upnp, 'Enable') === '1';
		const acts: Act[] = [];
		if (
			currentDmzEnabled !== input.dmzEnabled ||
			(input.dmzEnabled && currentDmzIp !== nextDmzIp)
		) {
			acts.push({
				type: ACT.SET,
				oid: 'DMZ_HOST_CFG',
				stack: attr(dmz, '__stack') || '0,0,0,0,0,0',
				attrs: formatActAttrs({
					enable: input.dmzEnabled ? 1 : 0,
					IPAddress: nextDmzIp,
				}),
			});
		}
		if (currentUpnpEnabled !== input.upnpEnabled) {
			acts.push({
				type: ACT.SET,
				oid: 'UPNP_CFG',
				stack: attr(upnp, '__stack') || '0,0,0,0,0,0',
				attrs: formatActAttrs({ Enable: input.upnpEnabled ? 1 : 0 }),
			});
		}
		if (acts.length === 0) return;
		await this.act(acts);
	}

	async getCloudStatus(): Promise<CloudAccountStatus> {
		const response = await this.act([
			{ type: ACT.GET, oid: 'CURRENT_USER' },
			{ type: ACT.GET, oid: 'CURRENT_USER_INFO' },
			{ type: ACT.GET, oid: 'CLOUD_SERVICE' },
		]);
		const user = firstRecord(response, '0');
		const info = firstRecord(response, '1');
		const service = firstRecord(response, '2');
		return {
			available: true,
			loggedIn: recordAttr(user, 'logInCloud') === '1',
			userSetting: recordNumber(user, 'userSetting') ?? 0,
			loginStatus: recordNumber(user, 'loginStatus') ?? 0,
			bindStatus: recordNumber(info, 'bindStatus') ?? -1,
			role: recordNumber(user, 'userRole') ?? -1,
			nickname: recordAttr(info, 'nickname') || undefined,
			cloudOrigin: recordAttr(info, 'ewebURL') || undefined,
			serviceEnabled: recordAttr(service, 'switchStatus') === '1',
		};
	}

	async reboot(): Promise<void> {
		await this.act([{ type: ACT.OP, oid: 'ACT_REBOOT' }]);
	}
}
