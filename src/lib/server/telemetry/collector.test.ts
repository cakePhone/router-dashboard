import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';
import type { Result, RouterSnapshot } from '../../types';
import { collectOnce, type TelemetryClient } from './collector';
import { TelemetryStore } from './store';

let dir: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'router-collector-'));
});

afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

function snapshot(): RouterSnapshot {
	return {
		mode: 'live',
		fetchedAt: new Date().toISOString(),
		routerHost: '192.168.1.1',
		firmware: { hardwareVersion: 'v1', model: 'MB115-4G', softwareVersion: '1.10.0' },
		wan: { connected: true, ipv4: '10.42.18.73', dns: [] },
		lan: {},
		lte: {
			enabled: true,
			connected: true,
			networkType: '7',
			networkTypeLabel: '4G+ LTE',
			signalLevel: 4,
			isp: 'MEO',
			simStatus: '5',
			simStatusLabel: 'Ready',
			roaming: false,
			unreadSms: 0,
			dataUsedBytes: 1000,
		},
		devices: [],
		wifi: [],
		sms: { unread: 0, latest: [] },
		system: {},
		warnings: [],
	};
}

describe('telemetry collector', () => {
	it('records successful snapshots and reports failures once per outage', async () => {
		const store = new TelemetryStore(join(dir, 'telemetry.sqlite'));
		const state = { lastOk: null as boolean | null, timer: null, started: false };
		const okClient: TelemetryClient = {
			mode: 'live',
			getTelemetrySampleSafe: async () => ({ ok: true, data: snapshot() }),
		};

		expect(await collectOnce(okClient, store, state)).toBe(true);
		expect(store.getSummary().lastSample?.dataUsedBytes).toBe(1000);

		const failResult: Result<RouterSnapshot> = {
			ok: false,
			error: { code: 'network', message: 'Could not reach the router.' },
		};
		const failClient: TelemetryClient = {
			mode: 'live',
			getTelemetrySampleSafe: async () => failResult,
		};
		expect(await collectOnce(failClient, store, state)).toBe(false);
		expect(await collectOnce(failClient, store, state)).toBe(false);

		expect(store.getEvents().filter((event) => event.title === 'Router poll failed')).toHaveLength(
			1,
		);

		expect(await collectOnce(okClient, store, state)).toBe(true);
		expect(store.getEvents().some((event) => event.title === 'Router polling recovered')).toBe(
			true,
		);
		store.close();
	});
});
