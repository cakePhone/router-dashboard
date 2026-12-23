import { describe, expect, it } from 'vite-plus/test';
import { REALTIME_TOPICS, type RealtimeEnvelope } from '../../realtime/protocol';
import type { Result, RouterSnapshot } from '../../types';
import { RealtimeHub } from './hub';

function snapshot(): RouterSnapshot {
	return {
		mode: 'live',
		fetchedAt: '2026-12-23T14:00:00.000Z',
		routerHost: '192.168.1.1',
		firmware: { hardwareVersion: 'v1', model: 'MB115-4G', softwareVersion: '1.10.0' },
		wan: { connected: true, dns: [] },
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
		},
		devices: [],
		wifi: [],
		sms: { unread: 0, latest: [] },
		system: {},
		warnings: [],
	};
}

function okSnapshot(): Result<RouterSnapshot> {
	return { ok: true, data: snapshot() };
}

async function settle(): Promise<void> {
	await Promise.resolve();
	await Promise.resolve();
}

describe('RealtimeHub', () => {
	it('retains state topics, filters subscribers and drops unsubscribed clients', () => {
		const hub = new RealtimeHub({ now: () => 1000 });
		hub.publish(
			REALTIME_TOPICS.telemetryThresholds,
			{ dataLimitWarningPercent: 80 },
			{ retain: true },
		);
		hub.publish('route.event', { n: 1 });

		const all: RealtimeEnvelope[] = [];
		const filtered: RealtimeEnvelope[] = [];
		const stopAll = hub.subscribe((message) => all.push(message));
		const stopFiltered = hub.subscribe((message) => filtered.push(message), {
			topics: ['route.event'],
		});

		hub.publish('route.event', { n: 2 });

		expect(filtered.map((message) => message.data)).toEqual([{ n: 2 }]);
		expect(all.map((message) => message.topic)).toEqual([
			REALTIME_TOPICS.telemetryThresholds,
			'route.event',
		]);
		expect(hub.getRetained(REALTIME_TOPICS.telemetryThresholds)?.data).toEqual({
			dataLimitWarningPercent: 80,
		});

		stopFiltered();
		hub.publish('route.event', { n: 3 });
		expect(filtered.map((message) => message.data)).toEqual([{ n: 2 }]);
		expect(all.filter((message) => message.topic === 'route.event')).toHaveLength(2);

		stopAll();
		expect(hub.subscriberCount).toBe(0);
	});

	it('shares one snapshot poll across subscribers and stops when empty', async () => {
		let calls = 0;
		const hub = new RealtimeHub({
			snapshotIntervalMs: 60_000,
			fetchSnapshot: async () => {
				calls += 1;
				return okSnapshot();
			},
		});

		const first: RealtimeEnvelope[] = [];
		const second: RealtimeEnvelope[] = [];
		const stopFirst = hub.subscribe((message) => first.push(message));
		const stopSecond = hub.subscribe((message) => second.push(message));
		await settle();

		expect(calls).toBe(1);
		expect(first.at(-1)?.topic).toBe(REALTIME_TOPICS.snapshot);
		expect(second.at(-1)?.topic).toBe(REALTIME_TOPICS.snapshot);
		expect(hub.pollingSnapshot).toBe(true);

		stopFirst();
		expect(hub.pollingSnapshot).toBe(true);
		stopSecond();
		expect(hub.pollingSnapshot).toBe(false);
		expect(hub.subscriberCount).toBe(0);
	});

	it('does not poll the router for topic-only subscribers', async () => {
		let calls = 0;
		const hub = new RealtimeHub({
			snapshotIntervalMs: 60_000,
			fetchSnapshot: async () => {
				calls += 1;
				return okSnapshot();
			},
		});

		const received: RealtimeEnvelope[] = [];
		const stop = hub.subscribe((message) => received.push(message), {
			topics: [REALTIME_TOPICS.signalSample],
		});
		hub.publish(REALTIME_TOPICS.snapshot, okSnapshot());
		hub.publish(REALTIME_TOPICS.signalSample, {
			t: 10,
			rsrp: -90,
			rsrq: -8,
			snr: 15,
			signalLevel: 4,
		});
		await settle();

		expect(calls).toBe(0);
		expect(hub.pollingSnapshot).toBe(false);
		expect(received).toHaveLength(1);
		expect(received[0].topic).toBe(REALTIME_TOPICS.signalSample);
		stop();
	});
});
