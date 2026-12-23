import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';
import { REALTIME_TOPICS, type RealtimeEnvelope } from '../../realtime/protocol';
import type { RouterSnapshot } from '../../types';
import { TelemetryStore } from '../telemetry/store';
import { resetRealtimeBridge } from './bridge';
import { getRealtimeHub, resetRealtimeHub } from './hub';

let dir: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'router-realtime-bridge-'));
	resetRealtimeHub();
});

afterEach(() => {
	resetRealtimeHub();
	resetRealtimeBridge();
	rmSync(dir, { recursive: true, force: true });
});

function snapshot(): RouterSnapshot {
	return {
		mode: 'live',
		fetchedAt: '2026-12-23T14:00:00.000Z',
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
			rsrp: -90,
			rsrq: -8,
			snr: 15,
			dataUsedBytes: 1000,
		},
		devices: [],
		wifi: [],
		sms: { unread: 0, latest: [] },
		system: {},
		warnings: [],
	};
}

describe('telemetry change tracking', () => {
	it('emits sample, event, thresholds, alerts and device changes after mutation', () => {
		const store = new TelemetryStore(join(dir, 'telemetry.sqlite'), { flushIntervalMs: 0 });
		const changes: string[] = [];
		const stop = store.subscribeChanges((change) => changes.push(change.type));

		store.recordSnapshot(snapshot(), 1000);
		store.addEvent({ type: 'config', title: 'Updated' });
		store.setThresholds({ dataLimitWarningPercent: 60 });
		store.setDeviceMetadata('AA:BB:CC:DD:EE:FF', { alias: 'Laptop' });

		expect(changes).toEqual(['sample', 'event', 'thresholds', 'device']);
		stop();

		store.setThresholds({ dataLimitWarningPercent: 70 });
		expect(changes).toHaveLength(4);
		store.close();
	});

	it('publishes core topics when attached to the realtime hub', async () => {
		const { attachTelemetryBridge } = await import('./bridge');
		const store = new TelemetryStore(join(dir, 'telemetry.sqlite'), { flushIntervalMs: 0 });
		attachTelemetryBridge(store);

		const received: RealtimeEnvelope[] = [];
		const stop = getRealtimeHub().subscribe((message) => received.push(message), {
			topics: [
				REALTIME_TOPICS.signalSample,
				REALTIME_TOPICS.trafficSample,
				REALTIME_TOPICS.telemetryEvent,
				REALTIME_TOPICS.telemetryThresholds,
				REALTIME_TOPICS.telemetryAlerts,
			],
		});

		store.recordSnapshot(snapshot(), 1000);
		store.addEvent({ type: 'config', title: 'Updated' });
		store.setThresholds({ dataLimitWarningPercent: 60 });

		expect(received.map((message) => message.topic)).toEqual([
			REALTIME_TOPICS.signalSample,
			REALTIME_TOPICS.trafficSample,
			REALTIME_TOPICS.telemetryEvent,
			REALTIME_TOPICS.telemetryThresholds,
		]);
		expect(received[0].data).toMatchObject({ t: 1000, rsrp: -90, snr: 15 });
		expect(received[1].data).toMatchObject({ t: 1000, dataUsedBytes: 1000 });
		expect(received[2].data).toMatchObject({ title: 'Updated' });

		stop();
		store.close();
	});
});
