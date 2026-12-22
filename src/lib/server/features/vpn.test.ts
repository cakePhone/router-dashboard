import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { ACT, type Act } from '../router/act';
import type { RouterClient } from '../router/client';
import {
	deleteVpnClient,
	loadVpn,
	resetMockVpnState,
	saveOpenVpnServer,
	saveVpnClient,
	setVpnClientEntryEnabled,
} from './vpn';

function mockClient(): RouterClient {
	return { mode: 'mock' } as unknown as RouterClient;
}

function liveClient(onBatch: (acts: Act[]) => void): RouterClient {
	return {
		mode: 'live',
		actBatch: async (acts: Act[]) => {
			onBatch(acts);
			return {};
		},
	} as unknown as RouterClient;
}

describe('VPN feature', () => {
	beforeEach(() => {
		resetMockVpnState();
	});

	it('loads realistic mock data without exposing passwords', async () => {
		const data = await loadVpn(mockClient());

		expect(data.mode).toBe('mock');
		expect(data.openVpnServer.enabled).toBe(true);
		expect(data.openVpnServer.certificateReady).toBe(true);
		expect(data.clients.some((client) => client.type === 'openvpn')).toBe(true);
		expect(data.devices.length).toBeGreaterThan(0);
		expect(JSON.stringify(data)).not.toContain('demo-openvpn-password');
		expect(JSON.stringify(data)).not.toContain('demo-pptp-password');
	});

	it('writes the exact OpenVPN server act payload', async () => {
		const batches: Act[][] = [];
		const client = liveClient((acts) => batches.push(acts));

		await saveOpenVpnServer(client, {
			enabled: true,
			proto: 'UDP',
			port: '1194',
			subnetAddress: '10.8.0.0',
			subnetMask: '255.255.255.0',
			access: '2',
		});

		expect(batches[0][0]).toEqual({
			type: ACT.SET,
			oid: 'OPENVPN',
			attrs: [
				'enable=1',
				'proto=UDP',
				'port=1194',
				'subnetAddress=10.8.0.0',
				'subnetMask=255.255.255.0',
				'access=2',
			],
		});
	});

	it('validates OpenVPN port, subnet and netmask', async () => {
		const client = liveClient(() => {});
		const base = {
			enabled: true,
			proto: 'UDP',
			port: 1194,
			subnetAddress: '10.8.0.0',
			subnetMask: '255.255.255.0',
			access: 1,
		};

		await expect(saveOpenVpnServer(client, { ...base, port: 22 })).rejects.toThrow();
		await expect(
			saveOpenVpnServer(client, { ...base, subnetAddress: '10.8.0.5' }),
		).rejects.toThrow();
		await expect(
			saveOpenVpnServer(client, { ...base, subnetMask: '255.0.255.0' }),
		).rejects.toThrow();
	});

	it('supports mock VPN client CRUD and connect/disconnect', async () => {
		const client = mockClient();

		await saveVpnClient(client, {
			mode: 'add',
			type: 'pptp',
			description: 'Test PPTP',
			enabled: true,
			killSwitch: true,
			username: 'tester',
			password: 'secret-password',
			server: 'vpn.example.net',
			encryption: 'max',
		});

		let data = await loadVpn(client);
		const added = data.clients.find((entry) => entry.description === 'Test PPTP');
		expect(added).toBeTruthy();
		expect(added?.status).toBe('Connected');
		expect(JSON.stringify(data)).not.toContain('secret-password');
		expect(data.clients.filter((entry) => entry.enabled).length).toBe(1);

		await setVpnClientEntryEnabled(client, 'pptp', added!.stack, false);
		data = await loadVpn(client);
		expect(data.clients.find((entry) => entry.description === 'Test PPTP')?.status).toBe(
			'Disconnected',
		);

		await deleteVpnClient(client, 'pptp', added!.stack);
		data = await loadVpn(client);
		expect(data.clients.some((entry) => entry.description === 'Test PPTP')).toBe(false);
	});

	it('adds PPTP client profiles with the exact live act schema', async () => {
		const batches: Act[][] = [];
		const client = liveClient((acts) => batches.push(acts));

		await saveVpnClient(client, {
			mode: 'add',
			type: 'pptp',
			description: 'Live PPTP',
			enabled: false,
			killSwitch: false,
			username: 'tester',
			password: 'secret',
			server: 'vpn.example.net',
			encryption: 'auto',
		});

		const add = batches.flat().find((act) => act.type === ACT.ADD);
		expect(add).toEqual({
			type: ACT.ADD,
			oid: 'PPTPVPN_CLIENT',
			attrs: [
				'enable=0',
				'enableKillSwitch=0',
				'description=Live PPTP',
				'username=tester',
				'password=secret',
				'serverIpOrName=vpn.example.net',
				'encryption=auto',
			],
		});
	});
});
