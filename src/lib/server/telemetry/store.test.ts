import { Database } from 'bun:sqlite';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';
import type { RouterSnapshot } from '../../types';
import { TelemetryStore, type TelemetryStoreOptions } from './store';

let dir: string;
const stores: TelemetryStore[] = [];

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'router-telemetry-'));
});

afterEach(() => {
	for (const store of stores.splice(0)) {
		try {
			store.close();
		} catch {
			// already closed by the test
		}
	}
	rmSync(dir, { recursive: true, force: true });
});

function openStore(file: string, options: TelemetryStoreOptions = {}): TelemetryStore {
	const store = new TelemetryStore(file, options);
	stores.push(store);
	return store;
}

function snapshot(overrides: Partial<RouterSnapshot> = {}): RouterSnapshot {
	return {
		mode: 'live',
		fetchedAt: new Date(1_700_000_000_000).toISOString(),
		routerHost: '192.168.1.1',
		firmware: { hardwareVersion: 'v1', model: 'MB115-4G', softwareVersion: '1.10.0' },
		wan: { connected: true, ipv4: '10.42.18.73', gateway: '10.42.0.1', dns: ['1.1.1.1'] },
		lan: { ipv4: '192.168.1.1' },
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
			simStatusLabel: 'Ready',
			roaming: false,
			unreadSms: 0,
			dataUsedBytes: 1000,
			dataLimitBytes: 10_000,
			rxSpeedBps: 1000,
			txSpeedBps: 500,
		},
		devices: [
			{
				mac: 'AA:BB:CC:DD:EE:01',
				ip: '192.168.1.10',
				hostname: 'laptop',
				connection: 'host-2g',
				active: true,
				trafficUsage: 100,
			},
		],
		wifi: [],
		sms: { unread: 0, latest: [] },
		system: {},
		warnings: [],
		...overrides,
	};
}

describe('TelemetryStore', () => {
	it('persists measured router counter, limit and speeds across restarts', () => {
		const file = join(dir, 'telemetry.sqlite');
		const day = Date.UTC(2026, 11, 20, 10, 0, 0);
		const store = openStore(file, { now: () => day });

		store.recordSnapshot(snapshot(), day);
		store.recordSnapshot(
			snapshot({
				lte: {
					...snapshot().lte,
					dataUsedBytes: 2500,
					dataLimitBytes: 20_000,
					rxSpeedBps: 2000,
				},
			}),
			day + 60_000,
		);

		const summary = store.getSummary(day + 60_000);
		expect(summary.measured.routerCounterBytes).toBe(2500);
		expect(summary.measured.dataLimitBytes).toBe(20_000);
		expect(summary).not.toHaveProperty('daily');
		expect(summary.lastSample).toMatchObject({
			rxSpeedBps: 2000,
			dataUsedBytes: 2500,
			dataLimitBytes: 20_000,
		});
		expect(store.getLatestSample()).toMatchObject({
			rxSpeedBps: 2000,
			dataUsedBytes: 2500,
			dataLimitBytes: 20_000,
		});

		store.close();
		const reloaded = openStore(file, { now: () => day + 60_000 });
		const reloadedSummary = reloaded.getSummary(day + 60_000);
		expect(reloadedSummary.measured.routerCounterBytes).toBe(2500);
		expect(reloadedSummary.measured.dataLimitBytes).toBe(20_000);
		expect(reloadedSummary.lastSample?.rxSpeedBps).toBe(2000);
		expect(reloaded.getLatestSample()?.rxSpeedBps).toBe(2000);
		expect(reloaded.getEvents().length).toBe(0);
	});

	it('records a reset event when the router data counter decreases', () => {
		const file = join(dir, 'telemetry.sqlite');
		const day = Date.UTC(2026, 11, 20, 10, 0, 0);
		const store = openStore(file, { now: () => day });

		store.recordSnapshot(snapshot(), day);
		store.recordSnapshot(
			snapshot({ lte: { ...snapshot().lte, dataUsedBytes: 100 } }),
			day + 60_000,
		);

		expect(store.getSummary(day + 60_000).measured.routerCounterBytes).toBe(100);
		expect(store.getEvents().some((event) => event.title === 'Router data counter reset')).toBe(
			true,
		);
	});

	it('tracks device aliases, groups and presence transitions', () => {
		const file = join(dir, 'telemetry.sqlite');
		const day = Date.UTC(2026, 11, 20, 10, 0, 0);
		const store = openStore(file, { now: () => day });

		store.recordSnapshot(snapshot(), day);
		store.setDeviceMetadata('aa-bb-cc-dd-ee-01', { alias: 'Living room laptop', group: 'Family' });
		store.recordSnapshot(snapshot({ devices: [] }), day + 60_000);

		const meta = store.getDeviceMetadataFor('AA:BB:CC:DD:EE:01');
		expect(meta).toMatchObject({
			mac: 'AA:BB:CC:DD:EE:01',
			alias: 'Living room laptop',
			group: 'Family',
			online: false,
			lastHostname: 'laptop',
		});
		const presence = store.getDevicePresence('AA:BB:CC:DD:EE:01');
		expect(presence.map((item) => item.online)).toEqual([false, true]);
		expect(store.getDevicePresenceMap(20).get('AA:BB:CC:DD:EE:01')).toEqual(presence);
		expect(store.getSignalHistory(24, day + 60_000)).toEqual([
			{ t: day, rsrp: -78, rsrq: -9, snr: 18, signalLevel: 4 },
			{ t: day + 60_000, rsrp: -78, rsrq: -9, snr: 18, signalLevel: 4 },
		]);

		store.close();
		const reloaded = openStore(file, { now: () => day + 60_000 });
		expect(reloaded.getDeviceMetadataFor('AA:BB:CC:DD:EE:01')?.alias).toBe('Living room laptop');
	});

	it('fires data-limit alerts once per rate-limit window and honours thresholds', () => {
		const file = join(dir, 'telemetry.sqlite');
		const day = Date.UTC(2026, 11, 20, 10, 0, 0);
		const store = openStore(file, { now: () => day });

		store.setThresholds({ dataLimitWarningPercent: 80 });
		store.recordSnapshot(
			snapshot({ lte: { ...snapshot().lte, dataUsedBytes: 9000, dataLimitBytes: 10_000 } }),
			day,
		);
		store.recordSnapshot(
			snapshot({ lte: { ...snapshot().lte, dataUsedBytes: 9500, dataLimitBytes: 10_000 } }),
			day + 60_000,
		);

		const alerts = store.getAlerts();
		expect(alerts.filter((alert) => alert.kind === 'data-limit')).toHaveLength(1);
		expect(alerts[0].severity).toBe('warn');
		expect(store.getEvents().some((event) => event.type === 'alert')).toBe(true);

		const updated = store.setThresholds({ dataLimitWarningPercent: 999 });
		expect(updated.dataLimitWarningPercent).toBe(100);

		store.close();
		const reloaded = openStore(file, { now: () => day + 60_000 });
		expect(reloaded.getThresholds()).toEqual(updated);
	});

	it('seeds measured sample history for demo mode without estimated rollups', () => {
		const file = join(dir, 'telemetry.sqlite');
		const day = Date.UTC(2026, 11, 20, 10, 0, 0);
		const store = openStore(file, { now: () => day });
		store.seedDemoHistory(day);

		const summary = store.getSummary(day);
		expect(summary.hourly.length).toBeGreaterThan(10);
		expect(summary.measured.routerCounterBytes).not.toBeNull();
		expect(summary).not.toHaveProperty('daily');
		expect(store.getEvents()[0].title).toBe('Demo data loaded');
	});

	it('migrates legacy telemetry.json samples, devices and state without estimates', () => {
		const dbFile = join(dir, 'telemetry.sqlite');
		const legacyFile = join(dir, 'telemetry.json');
		const day = Date.UTC(2026, 11, 20, 10, 0, 0);
		const legacy = {
			version: 1,
			samples: [
				{
					t: day - 60_000,
					rxSpeedBps: 1200,
					txSpeedBps: 300,
					dataUsedBytes: 1000,
					connected: true,
					signalLevel: 4,
					rsrp: -80,
					rsrq: -10,
					snr: 15,
					networkType: '4G+ LTE',
					wanIp: '10.42.18.73',
				},
			],
			usageDaily: {
				'2026-12-18': { totalBytes: 8192, estimated: false },
				'2026-12-19': { totalBytes: 4096, estimated: true },
			},
			events: [
				{
					id: 'legacy-event',
					at: day - 120_000,
					type: 'connection',
					severity: 'warn',
					title: 'Legacy link change',
					detail: 'Imported from JSON',
				},
			],
			devices: {
				'aa-bb-cc-dd-ee-02': {
					mac: 'aa-bb-cc-dd-ee-02',
					alias: 'Old phone',
					group: 'Family',
					firstSeen: day - 500_000,
					lastSeen: day - 100_000,
					lastIp: '192.168.1.20',
					lastHostname: 'phone',
					lastConnection: 'host-5g',
					online: true,
					trafficUsage: 777,
				},
			},
			presence: [
				{
					mac: 'AA:BB:CC:DD:EE:02',
					at: day - 100_000,
					online: true,
					ip: '192.168.1.20',
					hostname: 'phone',
				},
			],
			thresholds: { dataLimitWarningPercent: 70, monthlyLimitBytes: 123_456_789 },
			alerts: [
				{
					id: 'legacy-alert',
					at: day - 90_000,
					kind: 'data-limit',
					severity: 'warn',
					message: 'Old alert',
					acknowledged: true,
				},
				{
					id: 'legacy-monthly',
					at: day - 80_000,
					kind: 'monthly-limit',
					severity: 'warn',
					message: 'Dropped estimated alert',
					acknowledged: false,
				},
			],
			alertState: {
				'data-limit:2026-12-19:warn': day - 90_000,
				'monthly-limit:2026-12': day - 80_000,
			},
			lastCounters: { totalUsedBytes: 1000 },
			connection: { connected: true },
		};
		writeFileSync(legacyFile, JSON.stringify(legacy));
		const originalLegacy = readFileSync(legacyFile, 'utf8');

		const store = openStore(dbFile, { now: () => day });
		expect(store.getThresholds()).toEqual({ dataLimitWarningPercent: 70 });
		expect(store.getSamples(24, day)).toEqual([
			{
				t: day - 60_000,
				rxSpeedBps: 1200,
				txSpeedBps: 300,
				dataUsedBytes: 1000,
				dataLimitBytes: null,
				connected: true,
				signalLevel: 4,
				rsrp: -80,
				rsrq: -10,
				snr: 15,
				networkType: '4G+ LTE',
				wanIp: '10.42.18.73',
			},
		]);

		const summary = store.getSummary(day);
		expect(summary).not.toHaveProperty('daily');
		expect(summary.measured.routerCounterBytes).toBe(1000);
		expect(store.getEvents()).toHaveLength(1);
		expect(store.getEvents()[0]).toMatchObject({
			id: 'legacy-event',
			at: day - 120_000,
			title: 'Legacy link change',
		});
		expect(store.getDeviceMetadataFor('AA:BB:CC:DD:EE:02')).toMatchObject({
			alias: 'Old phone',
			group: 'Family',
			online: true,
			lastHostname: 'phone',
			lastConnection: 'host-5g',
			trafficUsage: 777,
		});
		expect(store.getDevicePresence('AA:BB:CC:DD:EE:02')).toEqual([
			{
				mac: 'AA:BB:CC:DD:EE:02',
				at: day - 100_000,
				online: true,
				ip: '192.168.1.20',
				hostname: 'phone',
			},
		]);
		expect(store.getAlerts()).toHaveLength(1);
		expect(store.getAlerts()[0]).toMatchObject({
			id: 'legacy-alert',
			acknowledged: true,
			message: 'Old alert',
		});

		// The imported router counter remains the measured source of truth.
		store.recordSnapshot(snapshot({ lte: { ...snapshot().lte, dataUsedBytes: 1500 } }), day);
		expect(store.getSummary(day).measured.routerCounterBytes).toBe(1500);

		store.close();
		const reloaded = new TelemetryStore(dbFile, { now: () => day });
		stores.push(reloaded);
		expect(reloaded.getSamples(24, day)).toHaveLength(2);
		// Offline + online transitions from the new snapshot are appended after the legacy row.
		expect(reloaded.getDevicePresence('AA:BB:CC:DD:EE:02')).toHaveLength(2);
		expect(reloaded.getEvents()).toHaveLength(1);
		expect(reloaded.getThresholds().dataLimitWarningPercent).toBe(70);
		expect(readFileSync(legacyFile, 'utf8')).toBe(originalLegacy);
		expect(existsSync(legacyFile)).toBe(true);
		reloaded.close();

		const raw = new Database(dbFile, { readonly: true });
		try {
			const mapped = raw
				.query(
					"SELECT t, rxSpeedBps, dataUsedBytes, connected, origin FROM legacy_samples WHERE origin = 'legacy-json'",
				)
				.get() as Record<string, unknown>;
			expect(mapped).toEqual({
				t: day - 60_000,
				rxSpeedBps: 1200,
				dataUsedBytes: 1000,
				connected: 1,
				origin: 'legacy-json',
			});
			const alias = raw
				.query("SELECT metric, unit FROM metric_aliases WHERE alias = 'rxSpeedBps'")
				.get() as Record<string, unknown>;
			expect(alias).toEqual({ metric: 'lte_rx_bps', unit: 'bytes/s' });
			const tables = raw
				.query("SELECT name FROM sqlite_master WHERE name IN ('usage_daily', 'legacy_usage_daily')")
				.all() as Array<{ name: string }>;
			expect(tables).toEqual([]);
			const legacyMeta = raw
				.query("SELECT value FROM meta WHERE key = 'legacy_json_samples'")
				.get() as { value: string };
			expect(legacyMeta.value).toBe('1');
		} finally {
			raw.close();
		}
	});

	it('removes legacy estimate tables and alerts when upgrading an existing database', () => {
		const file = join(dir, 'telemetry.sqlite');
		const day = Date.UTC(2026, 11, 20, 10, 0, 0);
		const store = openStore(file, { now: () => day });
		store.close();

		const raw = new Database(file);
		try {
			raw.exec(`
				CREATE TABLE IF NOT EXISTS usage_daily (
					date TEXT PRIMARY KEY,
					total_bytes INTEGER NOT NULL DEFAULT 0,
					down_bytes INTEGER,
					up_bytes INTEGER,
					estimated INTEGER NOT NULL DEFAULT 1,
					source TEXT NOT NULL DEFAULT 'router-counter-delta'
				) WITHOUT ROWID;
				CREATE VIEW IF NOT EXISTS legacy_usage_daily AS
					SELECT date, total_bytes AS totalBytes, estimated FROM usage_daily;
				INSERT INTO usage_daily (date, total_bytes, estimated, source)
					VALUES ('2026-12-19', 4096, 1, 'legacy');
				INSERT INTO metric_aliases (alias, metric, unit, description)
					VALUES ('usageDaily.totalBytes', 'usage_daily.total_bytes', 'bytes', 'old');
				INSERT INTO alerts (id, ts, kind, severity, message, acknowledged, source)
					VALUES ('old-monthly', ${day}, 'monthly-limit', 'warn', 'old', 0, 'legacy');
				UPDATE meta SET value = '1' WHERE key = 'schema_version';
			`);
		} finally {
			raw.close();
		}

		const upgraded = openStore(file, { now: () => day });
		expect(upgraded.getAlerts()).toEqual([]);
		upgraded.close();

		const check = new Database(file, { readonly: true });
		try {
			const objects = check
				.query("SELECT name FROM sqlite_master WHERE name IN ('usage_daily', 'legacy_usage_daily')")
				.all() as Array<{ name: string }>;
			expect(objects).toEqual([]);
			const alias = check
				.query("SELECT alias FROM metric_aliases WHERE alias = 'usageDaily.totalBytes'")
				.get();
			expect(alias).toBeNull();
			const version = check.query("SELECT value FROM meta WHERE key = 'schema_version'").get() as {
				value: string;
			};
			expect(version.value).toBe('2');
		} finally {
			check.close();
		}
	});

	it('batches commits per flush window and persists settings across restarts', () => {
		const file = join(dir, 'telemetry.sqlite');
		const day = Date.UTC(2026, 11, 20, 10, 0, 0);
		const store = openStore(file, { now: () => day, flushIntervalMs: 60_000 });
		const observer = new Database(file, { readonly: true });
		try {
			expect(store.getThresholds()).toEqual({ dataLimitWarningPercent: 80 });
			expect((observer.query('SELECT COUNT(*) AS c FROM samples').get() as { c: number }).c).toBe(
				0,
			);

			store.recordSnapshot(snapshot(), day);
			store.recordSnapshot(
				snapshot({ lte: { ...snapshot().lte, dataUsedBytes: 2000 } }),
				day + 60_000,
			);
			store.addEvent({ type: 'config', title: 'Batched event' });
			store.setThresholds({ dataLimitWarningPercent: 75 });

			expect((observer.query('SELECT COUNT(*) AS c FROM samples').get() as { c: number }).c).toBe(
				0,
			);

			store.flush();
			expect((observer.query('SELECT COUNT(*) AS c FROM samples').get() as { c: number }).c).toBe(
				2,
			);
			expect((observer.query('SELECT COUNT(*) AS c FROM events').get() as { c: number }).c).toBe(1);
		} finally {
			observer.close();
		}

		store.close();
		const reloaded = openStore(file, { now: () => day + 60_000 });
		expect(reloaded.getSamples(24, day + 60_000)).toHaveLength(2);
		expect(reloaded.getEvents()).toHaveLength(1);
		expect(reloaded.getSummary(day + 60_000).measured.routerCounterBytes).toBe(2000);
		expect(reloaded.getThresholds()).toEqual({ dataLimitWarningPercent: 75 });
		const raw = new Database(file, { readonly: true });
		try {
			expect(
				(raw.query('PRAGMA journal_mode').get() as { journal_mode: string }).journal_mode,
			).toBe('wal');
		} finally {
			raw.close();
		}
	});

	it('rolls old raw samples into merged hourly aggregates and trims device history', () => {
		const file = join(dir, 'telemetry.sqlite');
		const day = Date.UTC(2026, 11, 20, 12, 0, 0);
		const oldBase = day - 2 * 86_400_000;
		const store = openStore(file, {
			now: () => day,
			retentionDays: 1,
			rollupRetentionDays: 365,
			maxSamples: 100,
		});

		const sampleAt = (
			at: number,
			rx: number,
			tx: number,
			rsrp: number,
			snr: number,
			used: number,
		) =>
			snapshot({
				lte: {
					...snapshot().lte,
					rxSpeedBps: rx,
					txSpeedBps: tx,
					rsrp,
					snr,
					dataUsedBytes: used,
				},
			});

		store.recordSnapshot(sampleAt(oldBase, 1000, 500, -80, 20, 1000), oldBase);
		store.recordSnapshot(sampleAt(oldBase + 60_000, 2000, 700, -70, 10, 2000), oldBase + 60_000);

		const firstPrune = store.pruneHistory(day);
		expect(firstPrune).toEqual({ rolledUpHours: 1, deletedSamples: 2 });
		expect(store.getHourlyRollups(24 * 30, day)).toHaveLength(1);

		// A late old sample in the same hour merges into the existing hourly rollup.
		store.recordSnapshot(sampleAt(oldBase + 120_000, 6000, 900, -60, 5, 3000), oldBase + 120_000);
		const secondPrune = store.pruneHistory(day);
		expect(secondPrune).toEqual({ rolledUpHours: 1, deletedSamples: 1 });

		store.recordSnapshot(sampleAt(day, 100, 50, -78, 18, 4000), day);

		expect(store.getSamples(48, day).map((sample) => sample.t)).toEqual([day]);
		const series = store.getTrafficSeries(24 * 30, day);
		const rollupT = Math.floor(oldBase / 3_600_000) * 3_600_000;
		expect(series).toEqual([
			{ t: rollupT, rx: 3000, tx: 700 },
			{ t: day, rx: 100, tx: 50 },
		]);
		expect(store.getTrafficSeries(24, day)).toEqual([{ t: day, rx: 100, tx: 50 }]);
		const rollups = store.getHourlyRollups(24 * 30, day);
		expect(rollups).toHaveLength(1);
		expect(rollups[0]).toMatchObject({
			t: Math.floor(oldBase / 3_600_000) * 3_600_000,
			samples: 3,
			avgRxSpeedBps: 3000,
			maxRxSpeedBps: 6000,
			avgTxSpeedBps: 700,
			maxTxSpeedBps: 900,
			avgRsrp: -70,
			minSnr: 5,
			connectedPercent: 100,
		});
		expect(rollups[0].avgSnr).toBeCloseTo(35 / 3, 6);

		store.flush();
		store.close();
		const raw = new Database(file, { readonly: true });
		try {
			const count = (table: string) =>
				(raw.query(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c;
			expect(count('samples')).toBe(1);
			expect(count('sample_hourly')).toBe(1);
			expect(count('device_samples')).toBe(1);
		} finally {
			raw.close();
		}
	});
});
