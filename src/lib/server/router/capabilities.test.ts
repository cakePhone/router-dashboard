import { describe, expect, it } from 'vite-plus/test';
import { AREA_LABELS, FEATURE_MATRIX, STATUS_LABELS } from './capabilities';

describe('feature availability matrix', () => {
	it('has unique ids and labels for every status and area', () => {
		const ids = new Set<string>();
		for (const entry of FEATURE_MATRIX) {
			expect(ids.has(entry.id)).toBe(false);
			ids.add(entry.id);
			expect(entry.label.length).toBeGreaterThan(0);
			expect(entry.detail.length).toBeGreaterThan(0);
			expect(entry.source.length).toBeGreaterThan(0);
			expect(STATUS_LABELS[entry.status]).toBeTruthy();
			expect(AREA_LABELS[entry.area]).toBeTruthy();
		}
	});

	it('marks unverified OID features without claiming supported write controls', () => {
		const byId = new Map(FEATURE_MATRIX.map((entry) => [entry.id, entry]));
		expect(byId.get('wifi.config')?.status).toBe('supported');
		expect(byId.get('network.dhcp-config')?.status).toBe('supported');
		expect(byId.get('network.dhcp-reservations')?.status).toBe('supported');
		expect(byId.get('network.lte-config')?.status).toBe('supported');
		expect(byId.get('security.dmz-upnp')?.status).toBe('supported');
		expect(byId.get('cloud.mercusys-id')?.status).toBe('supported');
		expect(byId.get('security.firewall')?.status).toBe('supported');
		expect(byId.get('network.ddns')?.status).toBe('supported');
		expect(byId.get('network.lan-edit')?.status).toBe('supported');
		expect(byId.get('vpn.server')?.status).toBe('supported');
		expect(byId.get('vpn.client')?.status).toBe('supported');
		expect(byId.get('vpn.wireguard')?.status).toBe('unsupported');
		expect(byId.get('network.static-routes')?.status).toBe('unverified');
		expect(byId.get('devices.block')?.status).toBe('unverified');
		expect(byId.get('system.cpu-memory')?.status).toBe('unsupported');
		expect(byId.get('system.uptime')?.status).toBe('unsupported');
		expect(byId.get('wifi.toggle')?.status).toBe('supported');
		expect(byId.get('sms.inbox')?.status).toBe('supported');
		expect(byId.get('traffic.history')?.status).toBe('supported');
	});
});
