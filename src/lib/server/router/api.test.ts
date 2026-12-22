import { describe, expect, it } from 'vite-plus/test';
import type { Act, ActResponse } from './act';
import { MercusysApi, type ActTransport } from './api';
import { RouterError } from './errors';

function makeApi(handler: (acts: Act[]) => ActResponse | Promise<ActResponse>): {
	api: MercusysApi;
	calls: Act[][];
} {
	const calls: Act[][] = [];
	const transport: ActTransport = {
		async act(acts) {
			calls.push(acts);
			return handler(acts);
		},
	};
	return { api: new MercusysApi(transport), calls };
}

describe('MercusysApi firmware and system endpoints', () => {
	it('requests and types firmware/device info', async () => {
		const { api, calls } = makeApi(() => ({
			'0': {
				hardwareVersion: 'MB115-4G v1.0',
				modelName: 'MB115-4G',
				softwareVersion: '1.10.0 Build 250101',
				description: '300 Mbps Wireless N 4G LTE Router',
				X_TP_IsFD: '0',
			},
		}));

		const firmware = await api.getFirmware();

		expect(firmware).toMatchObject({
			hardwareVersion: 'MB115-4G v1.0',
			model: 'MB115-4G',
			softwareVersion: '1.10.0 Build 250101',
			description: '300 Mbps Wireless N 4G LTE Router',
			isFactoryDefault: false,
		});
		expect(calls[0][0]).toMatchObject({
			type: 1,
			oid: 'IGD_DEV_INFO',
			attrs: ['hardwareVersion', 'modelName', 'softwareVersion', 'description', 'X_TP_IsFD'],
		});
	});

	it('parses CPU and memory statistics', async () => {
		const { api } = makeApi(() => ({
			'0': { CPUUsage: '12,3,' },
			'1': { total: '134217728', free: '83214874' },
		}));

		const stats = await api.getSystemStats();

		expect(stats.cpuUsage).toBeCloseTo(0.12);
		expect(stats.memoryTotalBytes).toBe(134_217_728);
		expect(stats.memoryFreeBytes).toBe(83_214_874);
		expect(stats.memoryUsage).toBeCloseTo((134_217_728 - 83_214_874) / 134_217_728);
	});
});

describe('MercusysApi network endpoints', () => {
	it('parses LAN, WAN, WiFi and devices from the status batch', async () => {
		const { api, calls } = makeApi(() => ({
			'0': {
				X_TP_MACAddress: 'a4-2b-b0-7c-41-11',
				IPInterfaceIPAddress: '192.168.1.1',
				IPInterfaceSubnetMask: '255.255.255.0',
			},
			'1': {
				enable: '1',
				MACAddress: 'A4:2B:B0:7C:41:10',
				externalIPAddress: '10.42.18.73',
				defaultGateway: '10.42.0.1',
				name: 'LTE',
				connectionStatus: 'Connected',
				X_TP_IfName: 'lte0',
				subnetMask: '255.255.255.0',
				DNSServers: '100.90.1.1,100.100.1.1',
			},
			'2': [{ enable: '1', X_TP_Band: '2.4GHz' }],
			'3': [{ enable: '1', name: 'Guest' }],
			'4': [
				{
					IPAddress: '192.168.1.101',
					MACAddress: '3c:22:fb:8a:11:01',
					hostName: 'macbook',
					X_TP_ConnType: '1',
					active: '1',
				},
			],
			'5': {
				associatedDeviceMACAddress: '3C:22:FB:8A:11:01',
				X_TP_TotalPacketsSent: '10',
				X_TP_TotalPacketsReceived: '20',
			},
			'6': { DHCPServerEnable: '1' },
		}));

		const bundle = await api.getStatusBundle();

		expect(calls[0]).toHaveLength(7);
		expect(bundle.lan).toMatchObject({
			ipv4: '192.168.1.1',
			netmask: '255.255.255.0',
			mac: 'A4:2B:B0:7C:41:11',
			dhcpEnabled: true,
		});
		expect(bundle.wan).toMatchObject({
			connected: true,
			ipv4: '10.42.18.73',
			gateway: '10.42.0.1',
			netmask: '255.255.255.0',
			dns: ['100.90.1.1', '100.100.1.1'],
			connectionType: 'LTE',
		});
		expect(bundle.wifi.map((band) => band.id)).toEqual(['host-2g', 'guest-2g']);
		expect(bundle.wifi[0].clients).toBe(1);
		expect(bundle.devices[0]).toMatchObject({
			mac: '3C:22:FB:8A:11:01',
			connection: 'host-2g',
			packetsSent: 10,
			packetsReceived: 20,
		});
	});

	it('parses IPv4 DNS/netmask/DHCP and IPv6 status', async () => {
		const { api } = makeApi((acts): ActResponse => {
			if (acts[0].oid === 'LAN_IP_INTF') {
				return {
					'0': {
						X_TP_MACAddress: 'A4:2B:B0:7C:41:11',
						IPInterfaceIPAddress: '192.168.1.1',
						IPInterfaceSubnetMask: '255.255.255.0',
					},
					'1': { DHCPServerEnable: '1' },
					'2': {
						enable: '1',
						MACAddress: 'A4:2B:B0:7C:41:10',
						externalIPAddress: '10.42.18.73',
						defaultGateway: '10.42.0.1',
						name: 'LTE',
						subnetMask: '255.255.255.0',
						DNSServers: '212.113.192.2,212.113.192.3',
					},
				};
			}
			return {
				'0': {
					enable: '1',
					X_TP_IPv6Enabled: '1',
					X_TP_IPv6ConnStatus: 'Connected',
					X_TP_ExternalIPv6Address: '2001:db8::10',
					X_TP_DefaultIPv6Gateway: 'fe80::1',
					X_TP_IPv6DNSServers: '2001:db8::53,2001:db8::54',
					X_TP_SitePrefix: '2001:db8::',
					X_TP_SitePrefixLength: '64',
					connectionType: 'LTE',
				},
			};
		});

		const ipv4 = await api.getIpv4Status();
		expect(ipv4.lan.dhcpEnabled).toBe(true);
		expect(ipv4.wan.dns).toEqual(['212.113.192.2', '212.113.192.3']);
		expect(ipv4.wan.netmask).toBe('255.255.255.0');

		const ipv6 = await api.getIpv6Status();
		expect(ipv6).toMatchObject({
			enabled: true,
			connected: true,
			address: '2001:db8::10',
			gateway: 'fe80::1',
			prefixLength: 64,
		});
		expect(ipv6.dns).toEqual(['2001:db8::53', '2001:db8::54']);
	});

	it('filters unspecified IPv6 placeholders', async () => {
		const { api } = makeApi(() => ({
			'0': {
				enable: '1',
				X_TP_IPv6Enabled: '1',
				X_TP_IPv6ConnStatus: 'Disconnected',
				X_TP_ExternalIPv6Address: '::',
				X_TP_DefaultIPv6Gateway: '::',
				X_TP_IPv6DNSServers: '::,::',
				X_TP_SitePrefix: '::',
				X_TP_SitePrefixLength: '64',
			},
		}));
		const ipv6 = await api.getIpv6Status();
		expect(ipv6).toMatchObject({ enabled: true, connected: false });
		expect(ipv6.address).toBeUndefined();
		expect(ipv6.gateway).toBeUndefined();
		expect(ipv6.prefix).toBeUndefined();
		expect(ipv6.dns).toEqual([]);
	});

	it('parses DHCP leases and static reservations', async () => {
		const { api } = makeApi((acts): ActResponse => {
			if (acts[0].oid === 'LAN_HOST_ENTRY') {
				return {
					'0': [
						{
							IPAddress: '192.168.1.101',
							MACAddress: '3c:22:fb:8a:11:01',
							hostName: 'macbook',
							leaseTimeRemaining: '3600',
						},
						{ IPAddress: '192.168.1.102', MACAddress: '', hostName: 'bad' },
					],
				};
			}
			return {
				'0': [
					{
						chaddr: '24-5e-be-70-19-88',
						yiaddr: '192.168.1.110',
						description: 'nas',
						enable: '1',
					},
				],
			};
		});

		const leases = await api.getDhcpLeases();
		expect(leases).toEqual([
			{ mac: '3C:22:FB:8A:11:01', ip: '192.168.1.101', hostname: 'macbook', leaseTime: '1h 0m' },
		]);

		const reservations = await api.getDhcpReservations();
		expect(reservations).toEqual([
			{ mac: '24:5E:BE:70:19:88', ip: '192.168.1.110', description: 'nas', enabled: true },
		]);
	});
});

describe('MercusysApi LTE endpoints', () => {
	it('parses LTE link, signal, data and SMS result fields', async () => {
		const { api, calls } = makeApi(() => ({
			'0': {
				enable: '1',
				connectStatus: '4',
				networkType: '7',
				roamingStatus: '0',
				simStatus: '5',
			},
			'1': {
				totalStatistics: '12400000000',
				limitation: '50000000000',
				curRxSpeed: '3200000',
				curTxSpeed: '1100000',
				enableDataLimit: '1',
			},
			'2': {
				smsUnreadCount: '2',
				ussdStatus: '0',
				smsSendResult: '1',
				sigLevel: '4',
				rfInfoRsrp: '-78',
				rfInfoRsrq: '-9',
				rfInfoSnr: '18',
			},
			'3': { spn: '', ispName: 'MEO' },
		}));

		const lte = await api.getLteStatus();

		expect(calls[0]).toHaveLength(4);
		expect(lte).toMatchObject({
			enabled: true,
			connected: true,
			networkType: '7',
			networkTypeLabel: '4G+ LTE',
			simStatusLabel: 'SIM unlocked. Authentication succeeded',
			roaming: false,
			isp: 'MEO',
			signalLevel: 4,
			rsrp: -78,
			rsrq: -9,
			snr: 18,
			dataUsedBytes: 12_400_000_000,
			dataLimitBytes: 50_000_000_000,
			rxSpeedBps: 3_200_000,
			txSpeedBps: 1_100_000,
			smsSendResult: '1',
		});
	});

	it('normalises tenths-of-a-dB SNR values from live firmware', async () => {
		const { api } = makeApi(() => ({
			'0': { enable: '1', connectStatus: '4', networkType: '3', simStatus: '3' },
			'1': { totalStatistics: '1000' },
			'2': { sigLevel: '4', rfInfoRsrp: '-93', rfInfoRsrq: '-10', rfInfoSnr: '140' },
			'3': { ispName: '' },
		}));
		const lte = await api.getLteStatus();
		expect(lte.snr).toBe(14);
	});

	it('maps QMI band values and parses cell lock identity', async () => {
		const { api } = makeApi((acts): ActResponse => {
			if (acts[0].oid === 'WAN_LTE_LINK_CFG') {
				return {
					'0': { networkType: '7' },
					'1': {
						rfInfoBand: '122',
						rfInfoChannel: '1650',
						rfInfoRssi: '-55',
						rfInfoRsrp: '-78',
						rfInfoRsrq: '0',
					},
				};
			}
			return {
				'0': {
					rfInfoCellIDLock: '0',
					rfInfoEARFCN: '1650',
					rfInfoPCI: '142',
					rfInfoCellID: '12D687',
				},
			};
		});

		const cell = await api.getLteServingCell();
		expect(cell).toEqual({
			networkType: 7,
			band: 3,
			arfcn: 1650,
			rsrp: -78,
			rsrq: undefined,
			rssi: -55,
			pci: undefined,
			cellId: undefined,
		});

		const lock = await api.getCellLockInfo();
		expect(lock).toEqual({ locked: false, earfcn: 1650, pci: 142, cellId: 0x12d687 });
	});

	it('returns null when the modem is not on LTE', async () => {
		const { api } = makeApi(() => ({
			'0': { networkType: '3' },
			'1': { rfInfoBand: '122', rfInfoChannel: '1650' },
		}));
		const { api: api2 } = makeApi(() => ({
			'0': { networkType: '1' },
			'1': { rfInfoBand: '122', rfInfoChannel: '1650' },
		}));
		expect(await api.getLteServingCell()).not.toBeNull();
		expect(await api2.getLteServingCell()).toBeNull();
	});
});

describe('MercusysApi SMS and USSD endpoints', () => {
	it('aggregates inbox pages, stops on repeats and unescapes content', async () => {
		const { api, calls } = makeApi((acts): ActResponse => {
			const page = (acts[0].attrs ?? [])
				.find((value) => value.startsWith('PageNumber='))
				?.split('=')[1];
			if (page === '1') {
				return {
					'1': [
						{
							__stack: '1,0,0,0,0,0',
							index: '1',
							from: 'MEO',
							content: 'line 1\x11\x12line 2',
							receivedTime: '2026-12-20 10:00:00',
							unread: '1',
						},
						{
							index: '2',
							from: 'Bank',
							content: 'code',
							receivedTime: '2026-12-19 09:00:00',
							unread: '0',
						},
					],
				};
			}
			if (page === '2') {
				return {
					'1': [
						{
							index: '3',
							from: 'MEO',
							content: 'third',
							receivedTime: '2026-12-18 09:00:00',
							unread: '0',
						},
					],
				};
			}
			return {};
		});

		const messages = await api.getSms();

		expect(messages).toHaveLength(3);
		expect(messages[0]).toMatchObject({
			id: 1,
			from: 'MEO',
			content: 'line 1\r\nline 2',
			unread: true,
			page: 1,
			stack: '1,0,0,0,0,0',
		});
		expect(messages[1].stack).toBe('2,0,0,0,0,0');
		expect(messages[2].id).toBe(3);
		expect(messages[2]).toMatchObject({ page: 2, stack: '1,0,0,0,0,0' });
		expect(calls.length).toBe(3);
		expect(calls[0][0]).toMatchObject({
			type: 2,
			oid: 'LTE_SMS_RECVMSGBOX',
			attrs: ['PageNumber=1'],
		});
		expect(calls[0][1]).toMatchObject({
			type: 5,
			oid: 'LTE_SMS_RECVMSGENTRY',
			attrs: ['index', 'from', 'content', 'receivedTime', 'unread'],
		});
	});

	it('does not duplicate messages when the router ignores page changes', async () => {
		const { api, calls } = makeApi(() => ({
			'1': [
				{
					index: '1',
					from: 'MEO',
					content: 'same',
					receivedTime: '2026-12-20 10:00:00',
					unread: '0',
				},
			],
		}));

		const messages = await api.getSms();
		expect(messages).toHaveLength(1);
		expect(calls.length).toBe(2);
	});

	it('validates and escapes outgoing SMS, mark-read and delete payloads', async () => {
		const { api, calls } = makeApi((acts): ActResponse => {
			if (acts[0].type === 1 && acts[0].oid === 'LTE_SMS_SENDNEWMSG') {
				return { '0': { sendResult: '1' } };
			}
			return {};
		});

		await expect(api.sendSms('bad', 'hello')).rejects.toBeInstanceOf(RouterError);
		await expect(api.sendSms('+351912345678', '')).rejects.toBeInstanceOf(RouterError);

		await api.sendSms('+351 912-345-678', 'hello\r\nworld');
		const sendAct = calls[0][0];
		expect(sendAct.oid).toBe('LTE_SMS_SENDNEWMSG');
		expect(sendAct.attrs).toEqual([
			'index=1',
			'to=+351912345678',
			'textContent=hello\x11\x12world',
		]);
		expect(calls[1][0]).toMatchObject({
			type: 1,
			oid: 'LTE_SMS_SENDNEWMSG',
			attrs: ['sendResult'],
		});

		await api.markSmsRead(4);
		expect(calls[2][0]).toMatchObject({
			type: 2,
			oid: 'LTE_SMS_RECVMSGENTRY',
			stack: '4,0,0,0,0,0',
			attrs: ['unread=0'],
		});

		await api.deleteSms(4);
		expect(calls[3][0]).toMatchObject({
			type: 4,
			oid: 'LTE_SMS_RECVMSGENTRY',
			stack: '4,0,0,0,0,0',
		});

		await api.markSmsRead(3, { page: 1, stack: '1,0,0,0,0,0' });
		expect(calls[4]).toHaveLength(2);
		expect(calls[4][0]).toMatchObject({
			type: 2,
			oid: 'LTE_SMS_RECVMSGBOX',
			attrs: ['PageNumber=1'],
		});
		expect(calls[4][1]).toMatchObject({
			type: 2,
			oid: 'LTE_SMS_RECVMSGENTRY',
			stack: '1,0,0,0,0,0',
			attrs: ['unread=0'],
		});

		await api.deleteSms(3, { page: 2, stack: '2,0,0,0,0,0' });
		expect(calls[5]).toHaveLength(2);
		expect(calls[5][0]).toMatchObject({
			type: 2,
			oid: 'LTE_SMS_RECVMSGBOX',
			attrs: ['PageNumber=2'],
		});
		expect(calls[5][1]).toMatchObject({
			type: 4,
			oid: 'LTE_SMS_RECVMSGENTRY',
			stack: '2,0,0,0,0,0',
		});

		await api.markSmsRead(4, { stack: '1;evil' });
		expect(calls[6][0].stack).toBe('4,0,0,0,0,0');
		await expect(api.markSmsRead(0)).rejects.toBeInstanceOf(RouterError);
	});

	it('polls LTE_SMS_SENDNEWMSG until the modem confirms success', async () => {
		const calls: Act[][] = [];
		const results = ['3', '3', '1'];
		let poll = 0;
		const api = new MercusysApi(
			{
				async act(acts): Promise<ActResponse> {
					calls.push(acts);
					if (acts[0].type === 1) {
						return { '0': { sendResult: results[Math.min(poll++, results.length - 1)] } };
					}
					return {};
				},
			},
			async () => undefined,
		);

		await api.sendSms('916692279', 'hello');
		expect(calls).toHaveLength(4);
		expect(calls.filter((call) => call[0].type === 1)).toHaveLength(3);
	});

	it('reports modem send failures and busy responses instead of claiming success', async () => {
		const { api } = makeApi((acts): ActResponse => {
			if (acts[0].type === 1) return { '0': { sendResult: '0' } };
			return {};
		});
		await expect(api.sendSms('916692279', 'hello')).rejects.toThrow(/modem result 0/);

		const busy = makeApi((acts): ActResponse => {
			if (acts[0].type === 1) return { '0': { sendResult: '2' } };
			return {};
		});
		await expect(busy.api.sendSms('916692279', 'hello')).rejects.toThrow(/busy/);
	});

	it('starts USSD and parses poll results', async () => {
		const { api, calls } = makeApi(() => ({
			'0': {
				sessionStatus: '1',
				sendResult: '0',
				response: 'Saldo: 12,40 EUR',
				ussdStatus: '1',
			},
		}));

		await api.startUssd('*#100#');
		expect(calls[0][0]).toMatchObject({
			type: 2,
			oid: 'LTE_USSD',
			attrs: ['action=1', 'reqContent=*#100#'],
		});
		const result = await api.pollUssd();
		expect(result).toMatchObject({ ussdStatus: '1', response: 'Saldo: 12,40 EUR' });
	});
});

describe('MercusysApi actions', () => {
	it('maps Wi-Fi targets to the verified stacks and rejects unknown ids', async () => {
		const { api, calls } = makeApi(() => ({}));

		await api.setWifiEnabled('guest-2g', true);
		expect(calls[0][0]).toEqual({
			type: 2,
			oid: 'LAN_WLAN_MSSIDENTRY',
			stack: '1,1,1,0,0,0',
			attrs: ['enable=1'],
		});
		await api.setWifiEnabled('host-2g', false);
		expect(calls[1][0]).toMatchObject({
			oid: 'LAN_WLAN',
			stack: '1,1,0,0,0,0',
			attrs: ['enable=0'],
		});
		await expect(api.setWifiEnabled('bogus', true)).rejects.toBeInstanceOf(RouterError);
	});

	it('sends the verified reboot op and parses device traffic stats', async () => {
		const { api, calls } = makeApi((acts): ActResponse => {
			if (acts[0].oid === 'ACT_REBOOT') return {};
			return {
				'0': [
					{
						macAddress: '3c:22:fb:8a:11:01',
						currBytesRx: '2400000',
						currBytesTx: '420000',
						totalBytesRx: '100',
						totalBytesTx: '50',
					},
				],
			};
		});

		await api.reboot();
		expect(calls[0][0]).toMatchObject({ type: 7, oid: 'ACT_REBOOT' });

		const stats = await api.getDeviceTrafficStats();
		expect(stats).toEqual([
			{
				mac: '3C:22:FB:8A:11:01',
				rxSpeed: 2_400_000,
				txSpeed: 420_000,
				totalBytes: 150,
			},
		]);
	});
});

describe('MercusysApi settings endpoints', () => {
	const hostRecord = {
		__stack: '1,1,0,0,0,0',
		SSID: 'MERCUSYS_5E88',
		enable: '1',
		standard: 'n',
		autoChannelEnable: '0',
		channel: '6',
		possibleChannels: '1-13',
		X_TP_Band: '2.4GHz',
		X_TP_Bandwidth: 'Auto',
		SSIDAdvertisementEnabled: '1',
		BeaconType: '11i',
		BasicEncryptionModes: 'None',
		WPAEncryptionModes: 'TKIPandAESEncryption',
		WPAAuthenticationMode: 'PSKAuthentication',
		IEEE11iEncryptionModes: 'AESEncryption',
		IEEE11iAuthenticationMode: 'PSKAuthentication',
		X_TP_PreSharedKey: 'secret-pass',
		transmitPower: '100',
	};
	const guestRow = {
		__stack: '1,1,1,0,0,0',
		name: 'wlan1',
		Enable: '0',
		SSID: 'MERCUSYS_Guest_5E88',
		SSIDAdvertisementEnable: '1',
		isolateClients: '0',
		BeaconType: '11i',
		PreSharedKey: '',
		IEEE11iAuthenticationMode: 'PSKAuthentication',
		IEEE11iEncryptionModes: 'AESEncryption',
	};
	const otherRow = {
		__stack: '1,1,2,0,0,0',
		name: 'wlan2',
		Enable: '1',
		SSID: 'MERCUSYS_805E88_01',
	};

	it('parses host and guest Wi-Fi configuration without exposing the password', async () => {
		const { api } = makeApi((acts): ActResponse => {
			if (acts.length === 1 && acts[0].oid === 'LAN_WLAN') {
				return { '0': hostRecord };
			}
			return {
				'0': { Enable: '0', Name: 'wlan1' },
				'1': [guestRow, otherRow],
			};
		});

		const config = await api.getWifiConfiguration();

		expect(config.host).toMatchObject({
			id: 'host-2g',
			band: '2.4GHz',
			enabled: true,
			ssid: 'MERCUSYS_5E88',
			hideSsid: false,
			channel: 6,
			autoChannel: false,
			standard: 'n',
			bandwidth: 'Auto',
			transmitPower: '100',
			security: 'WPA2-PSK',
			hasPassword: true,
		});
		expect(config.host.possibleChannels).toEqual(
			Array.from({ length: 13 }, (_, index) => index + 1),
		);
		expect(config.guest).toEqual({
			id: 'guest-2g',
			band: '2.4GHz',
			enabled: false,
			ssid: 'MERCUSYS_Guest_5E88',
			hideSsid: false,
			hasPassword: false,
		});
		expect(JSON.stringify(config)).not.toContain('secret-pass');
	});

	it('builds host and guest Wi-Fi save payloads with verified stacks', async () => {
		const { api, calls } = makeApi((acts): ActResponse => {
			if (acts.length === 1 && acts[0].oid === 'LAN_WLAN') {
				return { '0': hostRecord };
			}
			if (acts.length === 2) {
				return {
					'0': { Enable: '0', Name: 'wlan1' },
					'1': [guestRow, otherRow],
				};
			}
			return {};
		});

		await api.setWifiConfiguration({
			kind: 'host',
			enabled: true,
			ssid: 'Casa',
			password: 'new-password',
			hideSsid: true,
			autoChannel: false,
			channel: 11,
		});
		expect(calls[1][0]).toMatchObject({
			type: 2,
			oid: 'LAN_WLAN',
			stack: '1,1,0,0,0,0',
		});
		expect(calls[1][0].attrs).toEqual(
			expect.arrayContaining([
				'enable=1',
				'SSID=Casa',
				'SSIDAdvertisementEnabled=0',
				'autoChannelEnable=0',
				'channel=11',
				'X_TP_PreSharedKey=new-password',
				'IEEE11iEncryptionModes=AESEncryption',
			]),
		);

		await api.setWifiConfiguration({
			kind: 'guest',
			enabled: true,
			ssid: 'Casa-Guest',
			hideSsid: false,
		});
		expect(calls[4][0]).toMatchObject({
			type: 2,
			oid: 'LAN_WLAN_MSSIDENTRY',
			stack: '1,1,1,0,0,0',
		});
		expect(calls[4][0].attrs).toEqual(
			expect.arrayContaining(['enable=1', 'SSID=Casa-Guest', 'SSIDAdvertisementEnable=1']),
		);
		expect(calls[4][0].attrs?.some((attr) => attr.startsWith('preSharedKey='))).toBe(false);
	});

	it('validates Wi-Fi SSIDs and passwords before sending writes', async () => {
		const { api, calls } = makeApi(() => ({ '0': hostRecord }));
		await expect(
			api.setWifiConfiguration({
				kind: 'host',
				enabled: true,
				ssid: '',
				hideSsid: false,
			}),
		).rejects.toBeInstanceOf(RouterError);
		await expect(
			api.setWifiConfiguration({
				kind: 'host',
				enabled: true,
				ssid: 'Casa',
				password: 'short',
				hideSsid: false,
			}),
		).rejects.toBeInstanceOf(RouterError);
		expect(calls).toHaveLength(0);
	});

	it('reads and writes DHCP configuration with verified attributes', async () => {
		const { api, calls } = makeApi((acts): ActResponse => {
			if (acts[0].oid === 'L2_BRIDGING_ENTRY') {
				return { '0': [{ __stack: '1,0,0,0,0,0', bridgeName: 'Default' }] };
			}
			if (acts[0].type === 1) {
				return {
					'0': {
						__stack: '1,0,0,0,0,0',
						DHCPServerEnable: '1',
						DHCPRelay: '0',
						minAddress: '192.168.1.100',
						maxAddress: '192.168.1.199',
						DHCPLeaseTime: '86400',
						IPRouters: '192.168.1.1',
						domainName: 'home',
						DNSServers: '1.1.1.1,8.8.8.8',
					},
				};
			}
			return {};
		});

		const config = await api.getDhcpConfiguration();
		expect(config).toEqual({
			enabled: true,
			minAddress: '192.168.1.100',
			maxAddress: '192.168.1.199',
			leaseMinutes: 1440,
			gateway: '192.168.1.1',
			dnsServers: ['1.1.1.1', '8.8.8.8'],
			domainName: 'home',
		});

		await api.setDhcpConfiguration({ ...config, leaseMinutes: 60 });
		const setCall = calls.find((call) => call[0].type === 2);
		expect(setCall?.[0]).toMatchObject({
			oid: 'LAN_HOST_CFG',
			stack: '1,0,0,0,0,0',
		});
		expect(setCall?.[0].attrs).toEqual(
			expect.arrayContaining([
				'DHCPServerEnable=1',
				'DHCPRelay=0',
				'minAddress=192.168.1.100',
				'maxAddress=192.168.1.199',
				'DHCPLeaseTime=3600',
				'IPRouters=192.168.1.1',
				'domainName=home',
				'DNSServers=1.1.1.1,8.8.8.8',
			]),
		);
	});

	it('adds, updates, toggles and deletes static DHCP reservations', async () => {
		const make = () =>
			makeApi((acts): ActResponse => {
				if (acts[0].oid === 'L2_BRIDGING_ENTRY') {
					return { '0': [{ __stack: '1,0,0,0,0,0', bridgeName: 'Default' }] };
				}
				if (acts[0].oid === 'LAN_DHCP_STATIC_ADDR' && acts[0].type === 5) {
					return {
						'0': [
							{
								__stack: '1,1,0,0,0,0',
								enable: '1',
								chaddr: '24:5E:BE:70:19:88',
								yiaddr: '192.168.1.110',
							},
						],
					};
				}
				return {};
			});

		{
			const { api, calls } = make();
			await api.addDhcpReservation({
				mac: 'aa-bb-cc-dd-ee-ff',
				ip: '192.168.1.50',
				enabled: true,
			});
			expect(calls[0][0].oid).toBe('LAN_DHCP_STATIC_ADDR');
			expect(calls[1][0].oid).toBe('L2_BRIDGING_ENTRY');
			expect(calls[2][0]).toMatchObject({
				type: 3,
				oid: 'LAN_DHCP_STATIC_ADDR',
				pstack: '1,0,0,0,0,0',
				attrs: ['chaddr=AA:BB:CC:DD:EE:FF', 'yiaddr=192.168.1.50', 'enable=1'],
			});
		}
		{
			const { api, calls } = make();
			await api.updateDhcpReservation('24:5E:BE:70:19:88', {
				mac: 'aa-bb-cc-dd-ee-01',
				ip: '192.168.1.120',
				enabled: false,
			});
			expect(calls[1][0]).toMatchObject({
				type: 2,
				oid: 'LAN_DHCP_STATIC_ADDR',
				stack: '1,1,0,0,0,0',
				attrs: ['chaddr=AA:BB:CC:DD:EE:01', 'yiaddr=192.168.1.120', 'enable=0'],
			});
		}
		{
			const { api, calls } = make();
			await expect(
				api.updateDhcpReservation('24:5E:BE:70:19:88', {
					mac: 'not-a-mac',
					ip: '192.168.1.120',
					enabled: true,
				}),
			).rejects.toBeInstanceOf(RouterError);
			expect(calls).toHaveLength(0);
		}
		{
			const { api, calls } = make();
			await api.setDhcpReservationEnabled('24:5E:BE:70:19:88', false);
			expect(calls[1][0]).toMatchObject({
				type: 2,
				oid: 'LAN_DHCP_STATIC_ADDR',
				stack: '1,1,0,0,0,0',
				attrs: ['enable=0'],
			});
		}
		{
			const { api, calls } = make();
			await api.deleteDhcpReservation('24:5E:BE:70:19:88');
			expect(calls[1][0]).toEqual({
				type: 4,
				oid: 'LAN_DHCP_STATIC_ADDR',
				stack: '1,1,0,0,0,0',
			});
		}
	});

	it('reads and writes LTE toggles using the LTE_WAN_CFG stack', async () => {
		const lteRecord = {
			__stack: '2,1,0,0,0,0',
			dataSwitchStatusBackup: '1',
			roamingEnabled: '0',
			NATEnabled: '1',
		};
		const { api, calls } = makeApi((acts): ActResponse => {
			if (acts[0].oid === 'WAN_COMMON_INTF_CFG') {
				return {
					'0': [
						{ __stack: '1,0,0,0,0,0', WANAccessType: 'Ethernet' },
						{ __stack: '2,0,0,0,0,0', WANAccessType: 'LTE' },
					],
				};
			}
			if (acts[0].oid === 'LTE_WAN_CFG' && acts[0].type === 5) {
				return { '0': [{ __stack: '2,1,0,0,0,0', dataSwitchStatusBackup: '1' }] };
			}
			if (acts[0].oid === 'LTE_WAN_CFG' && acts[0].type === 1) {
				return { '0': lteRecord };
			}
			return {};
		});

		expect(await api.getLteSettings()).toEqual({
			mobileData: true,
			roaming: false,
			natEnabled: true,
		});

		await api.setLteSettings({ mobileData: true, roaming: true });
		const setCall = calls.find((call) => call[0].type === 2);
		expect(setCall?.[0]).toMatchObject({ oid: 'LTE_WAN_CFG', stack: '2,1,0,0,0,0' });
		expect(setCall?.[0].attrs).toEqual(
			expect.arrayContaining(['profileAction=0', 'roamingEnabled=1']),
		);
		expect(setCall?.[0].attrs?.some((attr) => attr.startsWith('dataSwitchStatusBackup='))).toBe(
			false,
		);
	});

	it('reads and writes DMZ and UPnP settings', async () => {
		const { api, calls } = makeApi((acts): ActResponse => {
			if (acts[0].type === 2) return {};
			if (acts[0].oid === 'DMZ_HOST_CFG') {
				return { '0': { __stack: '0,0,0,0,0,0', enable: '0', IPAddress: '' } };
			}
			return { '0': { __stack: '0,0,0,0,0,0', enable: '1' } };
		});

		expect(await api.getFirewallSettings()).toEqual({
			dmzEnabled: false,
			dmzIp: '',
			upnpEnabled: true,
		});

		await api.setFirewallSettings({
			dmzEnabled: true,
			dmzIp: '192.168.1.50',
			upnpEnabled: false,
		});
		const setCall = calls.find((call) => call[0].type === 2);
		expect(setCall).toHaveLength(2);
		expect(setCall?.[0]).toMatchObject({
			type: 2,
			oid: 'DMZ_HOST_CFG',
			stack: '0,0,0,0,0,0',
			attrs: ['enable=1', 'IPAddress=192.168.1.50'],
		});
		expect(setCall?.[1]).toMatchObject({
			type: 2,
			oid: 'UPNP_CFG',
			stack: '0,0,0,0,0,0',
			attrs: ['Enable=0'],
		});
	});

	it('parses router cloud account status', async () => {
		const { api } = makeApi(() => ({
			'0': {
				userSetting: '2',
				loginStatus: '2',
				userRole: '1',
				logInCloud: '0',
			},
			'1': {
				bindStatus: '1',
				role: '-1',
				nickname: 'Miguel',
				ewebURL: 'https://euw1-deviceweb.mercusyscloud.com',
			},
			'2': { switchStatus: '1' },
		}));

		expect(await api.getCloudStatus()).toEqual({
			available: true,
			loggedIn: false,
			userSetting: 2,
			loginStatus: 2,
			bindStatus: 1,
			role: 1,
			nickname: 'Miguel',
			cloudOrigin: 'https://euw1-deviceweb.mercusyscloud.com',
			serviceEnabled: true,
		});
	});
});
