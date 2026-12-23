import { Database } from 'bun:sqlite';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type {
	ConnectionKind,
	DeviceMetadata,
	DevicePresenceChange,
	RouterEvent,
	RouterEventType,
	RouterSnapshot,
	SignalSample,
	TelemetryAlert,
	TelemetryThresholds,
	TrafficSample,
	TrafficSummary,
} from '../../types';
import { getRouterConfig } from '../config';
import { normalizeMac } from '../router/protocol';

type SqlValue = string | number | null | Uint8Array;
type DbRow = Record<string, unknown>;

export interface TelemetryStoreOptions {
	now?: () => number;
	retentionDays?: number;
	rollupRetentionDays?: number;
	maxSamples?: number;
	maxEvents?: number;
	maxPresence?: number;
	/** Commit interval for batched writes. 0 commits once per public mutation. */
	flushIntervalMs?: number;
	/** Optional legacy telemetry.json path to import on first open. */
	legacyJsonPath?: string;
}

export type TelemetryStoreChange =
	| { type: 'sample'; at: number; sample: TrafficSample; signal: SignalSample }
	| { type: 'event'; event: RouterEvent }
	| { type: 'thresholds'; thresholds: TelemetryThresholds }
	| { type: 'alerts' }
	| { type: 'device'; metadata: DeviceMetadata };

export interface HourlyRollup {
	t: number;
	samples: number;
	avgRxSpeedBps: number | null;
	maxRxSpeedBps: number | null;
	avgTxSpeedBps: number | null;
	maxTxSpeedBps: number | null;
	avgSignalLevel: number | null;
	avgRsrp: number | null;
	avgRsrq: number | null;
	avgSnr: number | null;
	minSnr: number | null;
	connectedPercent: number | null;
	minDataUsedBytes: number | null;
	maxDataUsedBytes: number | null;
}

export interface TrafficSeriesPoint {
	t: number;
	rx: number | null;
	tx: number | null;
}

const DEFAULT_THRESHOLDS: TelemetryThresholds = {
	dataLimitWarningPercent: 80,
};

const SCHEMA_VERSION = 2;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const ALERT_DEDUPE_MS = 6 * HOUR_MS;
const MAX_PENDING_WRITES = 200;

const SAMPLE_COLUMNS = [
	'ts',
	'lte_connected',
	'wan_connected',
	'lte_rx_bps',
	'lte_tx_bps',
	'lte_data_used_bytes',
	'lte_data_limit_bytes',
	'lte_signal_level',
	'lte_rsrp',
	'lte_rsrq',
	'lte_snr',
	'lte_rssi',
	'lte_band',
	'lte_earfcn',
	'lte_pci',
	'lte_cell_id',
	'lte_network_type',
	'lte_isp',
	'lte_roaming',
	'lte_sim_status',
	'lte_unread_sms',
	'wan_ip',
	'wan_gateway',
	'wan_dns',
	'wan_netmask',
	'wan_connection_type',
	'wan_ipv6_enabled',
	'wan_ipv6_address',
	'lan_ip',
	'device_count',
	'wifi_client_count',
	'guest_client_count',
	'sms_unread',
	'cpu_usage',
	'memory_usage',
	'memory_total_bytes',
	'memory_free_bytes',
	'uptime_seconds',
	'source',
] as const;

const SAMPLE_INSERT = `INSERT OR REPLACE INTO samples (${SAMPLE_COLUMNS.join(', ')}) VALUES (${SAMPLE_COLUMNS.map(() => '?').join(', ')})`;

const SAMPLE_HOURLY_UPSERT = `
INSERT INTO sample_hourly (
	hour_ts, samples, avg_rx_bps, max_rx_bps, avg_tx_bps, max_tx_bps,
	avg_signal_level, avg_rsrp, avg_rsrq, avg_snr, min_snr, connected_pct,
	min_data_used_bytes, max_data_used_bytes, source
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(hour_ts) DO UPDATE SET
	avg_rx_bps = CASE
		WHEN sample_hourly.avg_rx_bps IS NULL THEN excluded.avg_rx_bps
		WHEN excluded.avg_rx_bps IS NULL THEN sample_hourly.avg_rx_bps
		ELSE (sample_hourly.avg_rx_bps * sample_hourly.samples + excluded.avg_rx_bps * excluded.samples)
			/ (sample_hourly.samples + excluded.samples)
	END,
	max_rx_bps = CASE
		WHEN excluded.max_rx_bps IS NULL THEN sample_hourly.max_rx_bps
		WHEN sample_hourly.max_rx_bps IS NULL THEN excluded.max_rx_bps
		ELSE MAX(sample_hourly.max_rx_bps, excluded.max_rx_bps)
	END,
	avg_tx_bps = CASE
		WHEN sample_hourly.avg_tx_bps IS NULL THEN excluded.avg_tx_bps
		WHEN excluded.avg_tx_bps IS NULL THEN sample_hourly.avg_tx_bps
		ELSE (sample_hourly.avg_tx_bps * sample_hourly.samples + excluded.avg_tx_bps * excluded.samples)
			/ (sample_hourly.samples + excluded.samples)
	END,
	max_tx_bps = CASE
		WHEN excluded.max_tx_bps IS NULL THEN sample_hourly.max_tx_bps
		WHEN sample_hourly.max_tx_bps IS NULL THEN excluded.max_tx_bps
		ELSE MAX(sample_hourly.max_tx_bps, excluded.max_tx_bps)
	END,
	avg_signal_level = CASE
		WHEN sample_hourly.avg_signal_level IS NULL THEN excluded.avg_signal_level
		WHEN excluded.avg_signal_level IS NULL THEN sample_hourly.avg_signal_level
		ELSE (sample_hourly.avg_signal_level * sample_hourly.samples + excluded.avg_signal_level * excluded.samples)
			/ (sample_hourly.samples + excluded.samples)
	END,
	avg_rsrp = CASE
		WHEN sample_hourly.avg_rsrp IS NULL THEN excluded.avg_rsrp
		WHEN excluded.avg_rsrp IS NULL THEN sample_hourly.avg_rsrp
		ELSE (sample_hourly.avg_rsrp * sample_hourly.samples + excluded.avg_rsrp * excluded.samples)
			/ (sample_hourly.samples + excluded.samples)
	END,
	avg_rsrq = CASE
		WHEN sample_hourly.avg_rsrq IS NULL THEN excluded.avg_rsrq
		WHEN excluded.avg_rsrq IS NULL THEN sample_hourly.avg_rsrq
		ELSE (sample_hourly.avg_rsrq * sample_hourly.samples + excluded.avg_rsrq * excluded.samples)
			/ (sample_hourly.samples + excluded.samples)
	END,
	avg_snr = CASE
		WHEN sample_hourly.avg_snr IS NULL THEN excluded.avg_snr
		WHEN excluded.avg_snr IS NULL THEN sample_hourly.avg_snr
		ELSE (sample_hourly.avg_snr * sample_hourly.samples + excluded.avg_snr * excluded.samples)
			/ (sample_hourly.samples + excluded.samples)
	END,
	min_snr = CASE
		WHEN excluded.min_snr IS NULL THEN sample_hourly.min_snr
		WHEN sample_hourly.min_snr IS NULL THEN excluded.min_snr
		ELSE MIN(sample_hourly.min_snr, excluded.min_snr)
	END,
	connected_pct = CASE
		WHEN sample_hourly.connected_pct IS NULL THEN excluded.connected_pct
		WHEN excluded.connected_pct IS NULL THEN sample_hourly.connected_pct
		ELSE (sample_hourly.connected_pct * sample_hourly.samples + excluded.connected_pct * excluded.samples)
			/ (sample_hourly.samples + excluded.samples)
	END,
	min_data_used_bytes = CASE
		WHEN excluded.min_data_used_bytes IS NULL THEN sample_hourly.min_data_used_bytes
		WHEN sample_hourly.min_data_used_bytes IS NULL THEN excluded.min_data_used_bytes
		ELSE MIN(sample_hourly.min_data_used_bytes, excluded.min_data_used_bytes)
	END,
	max_data_used_bytes = CASE
		WHEN excluded.max_data_used_bytes IS NULL THEN sample_hourly.max_data_used_bytes
		WHEN sample_hourly.max_data_used_bytes IS NULL THEN excluded.max_data_used_bytes
		ELSE MAX(sample_hourly.max_data_used_bytes, excluded.max_data_used_bytes)
	END,
	source = excluded.source,
	samples = sample_hourly.samples + excluded.samples
`;

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS meta (
	key TEXT PRIMARY KEY,
	value TEXT
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS samples (
	ts INTEGER PRIMARY KEY,
	lte_connected INTEGER NOT NULL DEFAULT 0,
	wan_connected INTEGER NOT NULL DEFAULT 0,
	lte_rx_bps REAL,
	lte_tx_bps REAL,
	lte_data_used_bytes INTEGER,
	lte_data_limit_bytes INTEGER,
	lte_signal_level INTEGER,
	lte_rsrp INTEGER,
	lte_rsrq INTEGER,
	lte_snr REAL,
	lte_rssi INTEGER,
	lte_band INTEGER,
	lte_earfcn INTEGER,
	lte_pci INTEGER,
	lte_cell_id INTEGER,
	lte_network_type TEXT,
	lte_isp TEXT,
	lte_roaming INTEGER,
	lte_sim_status TEXT,
	lte_unread_sms INTEGER,
	wan_ip TEXT,
	wan_gateway TEXT,
	wan_dns TEXT,
	wan_netmask TEXT,
	wan_connection_type TEXT,
	wan_ipv6_enabled INTEGER,
	wan_ipv6_address TEXT,
	lan_ip TEXT,
	device_count INTEGER,
	wifi_client_count INTEGER,
	guest_client_count INTEGER,
	sms_unread INTEGER,
	cpu_usage REAL,
	memory_usage REAL,
	memory_total_bytes INTEGER,
	memory_free_bytes INTEGER,
	uptime_seconds INTEGER,
	source TEXT NOT NULL DEFAULT 'live'
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS sample_hourly (
	hour_ts INTEGER PRIMARY KEY,
	samples INTEGER NOT NULL,
	avg_rx_bps REAL,
	max_rx_bps REAL,
	avg_tx_bps REAL,
	max_tx_bps REAL,
	avg_signal_level REAL,
	avg_rsrp REAL,
	avg_rsrq REAL,
	avg_snr REAL,
	min_snr REAL,
	connected_pct REAL,
	min_data_used_bytes INTEGER,
	max_data_used_bytes INTEGER,
	source TEXT NOT NULL DEFAULT 'rollup'
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS events (
	id TEXT PRIMARY KEY,
	ts INTEGER NOT NULL,
	type TEXT NOT NULL,
	severity TEXT NOT NULL,
	title TEXT NOT NULL,
	detail TEXT,
	source TEXT NOT NULL DEFAULT 'dashboard'
);
CREATE INDEX IF NOT EXISTS idx_events_ts ON events(ts DESC);

CREATE TABLE IF NOT EXISTS devices (
	mac TEXT PRIMARY KEY,
	alias TEXT,
	grp TEXT,
	first_seen INTEGER,
	last_seen INTEGER,
	last_ip TEXT,
	last_hostname TEXT,
	last_connection TEXT,
	online INTEGER NOT NULL DEFAULT 0,
	traffic_usage INTEGER,
	source TEXT NOT NULL DEFAULT 'dashboard'
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS device_presence (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	mac TEXT NOT NULL,
	ts INTEGER NOT NULL,
	online INTEGER NOT NULL,
	ip TEXT,
	hostname TEXT,
	source TEXT NOT NULL DEFAULT 'live'
);
CREATE INDEX IF NOT EXISTS idx_presence_mac_ts ON device_presence(mac, ts DESC);

CREATE TABLE IF NOT EXISTS device_samples (
	ts INTEGER NOT NULL,
	mac TEXT NOT NULL,
	ip TEXT,
	hostname TEXT,
	connection TEXT,
	active INTEGER NOT NULL DEFAULT 1,
	signal INTEGER,
	rx_bps REAL,
	tx_bps REAL,
	total_bytes INTEGER,
	packets_sent INTEGER,
	packets_received INTEGER,
	source TEXT NOT NULL DEFAULT 'live',
	PRIMARY KEY (ts, mac)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_device_samples_mac_ts ON device_samples(mac, ts DESC);

CREATE TABLE IF NOT EXISTS alerts (
	id TEXT PRIMARY KEY,
	ts INTEGER NOT NULL,
	kind TEXT NOT NULL,
	severity TEXT NOT NULL,
	message TEXT NOT NULL,
	acknowledged INTEGER NOT NULL DEFAULT 0,
	source TEXT NOT NULL DEFAULT 'dashboard'
);

CREATE TABLE IF NOT EXISTS settings (
	key TEXT PRIMARY KEY,
	value TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS alert_state (
	key TEXT PRIMARY KEY,
	last_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS metric_aliases (
	alias TEXT PRIMARY KEY,
	metric TEXT NOT NULL,
	unit TEXT,
	description TEXT
) WITHOUT ROWID;

CREATE VIEW IF NOT EXISTS legacy_samples AS
SELECT
	ts AS t,
	lte_rx_bps AS rxSpeedBps,
	lte_tx_bps AS txSpeedBps,
	lte_data_used_bytes AS dataUsedBytes,
	CASE WHEN lte_connected = 1 OR wan_connected = 1 THEN 1 ELSE 0 END AS connected,
	lte_signal_level AS signalLevel,
	lte_rsrp AS rsrp,
	lte_rsrq AS rsrq,
	lte_snr AS snr,
	lte_network_type AS networkType,
	wan_ip AS wanIp,
	lte_band AS band,
	lte_earfcn AS earfcn,
	lte_pci AS pci,
	lte_cell_id AS cellId,
	source AS origin
FROM samples;

CREATE VIEW IF NOT EXISTS legacy_events AS
SELECT id, ts AS at, type, severity, title, detail FROM events;

CREATE VIEW IF NOT EXISTS legacy_devices AS
SELECT
	mac,
	alias,
	grp AS "group",
	first_seen AS firstSeen,
	last_seen AS lastSeen,
	last_ip AS lastIp,
	last_hostname AS lastHostname,
	last_connection AS lastConnection,
	online,
	traffic_usage AS trafficUsage
FROM devices;

CREATE VIEW IF NOT EXISTS legacy_presence AS
SELECT mac, ts AS at, online, ip, hostname FROM device_presence;
`;

const METRIC_ALIASES: ReadonlyArray<readonly [string, string, string, string]> = [
	['t', 'samples.ts', 'unix ms', 'Legacy JSON sample timestamp'],
	['rxSpeedBps', 'lte_rx_bps', 'bytes/s', 'Legacy JSON download throughput'],
	['txSpeedBps', 'lte_tx_bps', 'bytes/s', 'Legacy JSON upload throughput'],
	['dataUsedBytes', 'lte_data_used_bytes', 'bytes', 'Legacy JSON LTE data counter'],
	[
		'connected',
		'samples.connected',
		'bool',
		'Legacy combined link state (lte_connected OR wan_connected)',
	],
	['signalLevel', 'lte_signal_level', 'bars', 'Legacy JSON LTE signal bars'],
	['rsrp', 'lte_rsrp', 'dBm', 'Legacy JSON LTE RSRP'],
	['rsrq', 'lte_rsrq', 'dB', 'Legacy JSON LTE RSRQ'],
	['snr', 'lte_snr', 'dB', 'Legacy JSON LTE SNR'],
	['networkType', 'lte_network_type', 'text', 'Legacy JSON radio technology label'],
	['wanIp', 'wan_ip', 'text', 'Legacy JSON WAN IPv4 address'],
	['band', 'lte_band', '3GPP band', 'LTE serving-cell band alias'],
	['earfcn', 'lte_earfcn', 'ARFCN', 'LTE serving-cell channel alias'],
	['pci', 'lte_pci', 'PCI', 'LTE physical cell identity alias'],
	['cellId', 'lte_cell_id', 'cell id', 'LTE cell identity alias'],
	['events.at', 'events.ts', 'unix ms', 'Legacy JSON event timestamp'],
	['devices.group', 'devices.grp', 'text', 'Legacy JSON device group'],
	['devices.firstSeen', 'devices.first_seen', 'unix ms', 'Legacy JSON first seen'],
	['devices.lastSeen', 'devices.last_seen', 'unix ms', 'Legacy JSON last seen'],
	['devices.lastIp', 'devices.last_ip', 'text', 'Legacy JSON last IP'],
	['devices.lastHostname', 'devices.last_hostname', 'text', 'Legacy JSON last hostname'],
	['devices.lastConnection', 'devices.last_connection', 'text', 'Legacy JSON connection kind'],
	['devices.trafficUsage', 'devices.traffic_usage', 'bytes', 'Legacy JSON device usage counter'],
	['presence.at', 'device_presence.ts', 'unix ms', 'Legacy JSON presence timestamp'],
	[
		'lastCounters.totalUsedBytes',
		'meta.last_total_used_bytes',
		'bytes',
		'Legacy router counter state',
	],
	['connection.connected', 'meta.last_connected', 'bool', 'Legacy last connection state'],
	[
		'thresholds.dataLimitWarningPercent',
		'settings.thresholds',
		'percent',
		'Legacy data limit warning threshold',
	],
];

function clampThresholds(
	input: Partial<TelemetryThresholds>,
	base: TelemetryThresholds,
): TelemetryThresholds {
	const percentRaw = input.dataLimitWarningPercent;
	const percent =
		percentRaw !== undefined && Number.isFinite(percentRaw)
			? Math.min(100, Math.max(1, Math.round(percentRaw)))
			: base.dataLimitWarningPercent;
	return { dataLimitWarningPercent: percent };
}

function dayKey(t: number): string {
	return new Date(t).toISOString().slice(0, 10);
}

function toNumber(value: unknown): number | undefined {
	if (typeof value === 'bigint') return Number(value);
	if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
	if (typeof value === 'string' && value.trim() !== '') {
		const parsed = Number(value);
		return Number.isFinite(parsed) ? parsed : undefined;
	}
	return undefined;
}

function toNullableNumber(value: unknown): number | null {
	const n = toNumber(value);
	return n === undefined ? null : n;
}

function toNullableString(value: unknown): string | null {
	return typeof value === 'string' && value !== '' ? value : null;
}

function toBoolInt(value: unknown): number {
	return value === true || value === 1 || value === '1' ? 1 : 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function parseJsonObject(value: unknown): Record<string, unknown> {
	return isRecord(value) ? value : {};
}

function downsamplePoints(points: TrafficSeriesPoint[], maxPoints: number): TrafficSeriesPoint[] {
	if (points.length <= maxPoints) return points;
	const bucketMs = Math.max(
		1,
		Math.ceil((points[points.length - 1].t - points[0].t) / Math.max(1, maxPoints)),
	);
	const buckets = new Map<number, { rxSum: number; txSum: number; rxN: number; txN: number }>();
	for (const point of points) {
		const key = Math.floor(point.t / bucketMs) * bucketMs;
		const bucket = buckets.get(key) ?? { rxSum: 0, txSum: 0, rxN: 0, txN: 0 };
		if (point.rx !== null) {
			bucket.rxSum += point.rx;
			bucket.rxN += 1;
		}
		if (point.tx !== null) {
			bucket.txSum += point.tx;
			bucket.txN += 1;
		}
		buckets.set(key, bucket);
	}
	return Array.from(buckets.entries()).map(([t, bucket]) => ({
		t,
		rx: bucket.rxN ? bucket.rxSum / bucket.rxN : null,
		tx: bucket.txN ? bucket.txSum / bucket.txN : null,
	}));
}

function sampleFromRow(row: DbRow): TrafficSample {
	return {
		t: Number(row.ts),
		rxSpeedBps: toNullableNumber(row.lte_rx_bps),
		txSpeedBps: toNullableNumber(row.lte_tx_bps),
		dataUsedBytes: toNullableNumber(row.lte_data_used_bytes),
		dataLimitBytes: toNullableNumber(row.lte_data_limit_bytes),
		connected: Number(row.lte_connected) === 1 || Number(row.wan_connected) === 1,
		signalLevel: toNullableNumber(row.lte_signal_level),
		rsrp: toNullableNumber(row.lte_rsrp),
		rsrq: toNullableNumber(row.lte_rsrq),
		snr: toNullableNumber(row.lte_snr),
		networkType: toNullableString(row.lte_network_type),
		wanIp: toNullableString(row.wan_ip),
	};
}

function deviceConnection(value: unknown): ConnectionKind | undefined {
	return typeof value === 'string' ? (value as ConnectionKind) : undefined;
}

/**
 * SQLite-backed telemetry archive.
 *
 * Writes use one long-lived transaction that is committed in batches (default
 * once per minute, or after 200 mutations), with WAL + synchronous=NORMAL so
 * commits avoid per-write fsyncs and SSD wear stays low. Reads on the same
 * connection see uncommitted data immediately. Legacy `telemetry.json` data is
 * imported once on first open, with old field names aliased in `metric_aliases`
 * and the `legacy_samples` view.
 */
export class TelemetryStore {
	readonly filePath: string;
	private readonly db: Database;
	private readonly now: () => number;
	private readonly retentionDays: number;
	private readonly rollupRetentionDays: number;
	private readonly maxSamples: number;
	private readonly maxEvents: number;
	private readonly maxPresence: number;
	private readonly flushIntervalMs: number;
	private readonly legacyJsonPath: string;
	private readonly statements = new Map<string, ReturnType<Database['prepare']>>();
	private transactionOpen = false;
	private savepointSeq = 0;
	private pendingWrites = 0;
	private flushTimer: ReturnType<typeof setInterval> | null = null;
	private closed = false;
	private thresholds: TelemetryThresholds = { ...DEFAULT_THRESHOLDS };
	private lastTotalUsedBytes: number | null = null;
	private lastConnected: boolean | null = null;
	private lastPruneAt: number | null = null;
	private readonly changeListeners = new Set<(change: TelemetryStoreChange) => void>();
	private readonly pendingChanges: TelemetryStoreChange[] = [];
	private batchDepth = 0;

	constructor(filePath: string, options: TelemetryStoreOptions = {}) {
		this.filePath = filePath;
		this.now = options.now ?? (() => Date.now());
		this.retentionDays = options.retentionDays ?? 7;
		this.rollupRetentionDays = options.rollupRetentionDays ?? 365;
		// Seven days of raw samples at the default 15s sampling interval.
		this.maxSamples = options.maxSamples ?? 40_320;
		this.maxEvents = options.maxEvents ?? 500;
		this.maxPresence = options.maxPresence ?? 3000;
		this.flushIntervalMs = Math.max(0, options.flushIntervalMs ?? 60_000);
		this.legacyJsonPath = options.legacyJsonPath ?? join(dirname(filePath), 'telemetry.json');

		mkdirSync(dirname(filePath), { recursive: true });
		this.db = new Database(filePath, { create: true });
		this.db.exec(
			'PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000; PRAGMA temp_store = MEMORY; PRAGMA wal_autocheckpoint = 4000;',
		);

		this.initializeSchema();
		this.loadState();

		if (this.flushIntervalMs > 0) {
			this.flushTimer = setInterval(() => {
				try {
					this.flush();
				} catch (error) {
					console.error('[telemetry] periodic database commit failed', error);
				}
			}, this.flushIntervalMs);
			this.flushTimer.unref?.();
		}
	}

	get path(): string {
		return this.filePath;
	}

	private statement(sql: string): ReturnType<Database['prepare']> {
		let stmt = this.statements.get(sql);
		if (!stmt) {
			stmt = this.db.prepare(sql);
			this.statements.set(sql, stmt);
		}
		return stmt;
	}

	private run(sql: string, params: SqlValue[] = []): { changes?: number } {
		return this.statement(sql).run(...params) as { changes?: number };
	}

	private get<T extends DbRow = DbRow>(sql: string, params: SqlValue[] = []): T | null {
		const row = this.statement(sql).get(...params);
		return (row ?? null) as T | null;
	}

	private all<T extends DbRow = DbRow>(sql: string, params: SqlValue[] = []): T[] {
		return this.statement(sql).all(...params) as T[];
	}

	private getMeta(key: string): string | null {
		const row = this.get<{ value: string | null }>('SELECT value FROM meta WHERE key = ?', [key]);
		return row?.value ?? null;
	}

	private setMeta(key: string, value: string): void {
		this.run(
			'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
			[key, value],
		);
	}

	private getSetting(key: string): string | null {
		const row = this.get<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
		return row?.value ?? null;
	}

	private setSetting(key: string, value: string): void {
		this.run(
			'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
			[key, value],
		);
	}

	private initializeSchema(): void {
		this.db.exec('BEGIN IMMEDIATE');
		try {
			this.db.exec(SCHEMA_SQL);
			for (const [alias, metric, unit, description] of METRIC_ALIASES) {
				this.run(
					'INSERT OR IGNORE INTO metric_aliases (alias, metric, unit, description) VALUES (?, ?, ?, ?)',
					[alias, metric, unit, description],
				);
			}
			const version = Number(this.getMeta('schema_version') ?? '0');
			if (version < 2) {
				this.db.exec('DROP VIEW IF EXISTS legacy_usage_daily; DROP TABLE IF EXISTS usage_daily;');
				this.run(
					"DELETE FROM metric_aliases WHERE alias LIKE 'usageDaily.%' OR metric LIKE 'usage_daily.%' OR alias = 'thresholds.monthlyLimitBytes'",
				);
				this.run("DELETE FROM alerts WHERE kind = 'monthly-limit'");
				this.run("DELETE FROM alert_state WHERE key LIKE 'monthly-limit:%'");
				this.run(
					"UPDATE events SET detail = replace(detail, 'The dashboard server can read router snapshots again.', 'The router is responding again.') WHERE detail LIKE '%dashboard server can read router snapshots again.%'",
				);
				this.run(
					"UPDATE events SET detail = replace(detail, 'Run bun run probe for a protocol-level diagnosis.', 'Try again; restart the router if the problem continues.') WHERE detail LIKE '%bun run probe%'",
				);
				this.run(
					"UPDATE events SET detail = 'Counter decreased (reboot or SIM change).' WHERE title = 'Router data counter reset' AND detail LIKE '%Server-side%'",
				);
				this.run(
					"UPDATE events SET detail = 'Data-limit alert' WHERE detail = 'Telemetry threshold alert'",
				);
			}
			if (version < SCHEMA_VERSION) this.setMeta('schema_version', String(SCHEMA_VERSION));
			this.migrateLegacyJson();
			this.db.exec('COMMIT');
		} catch (error) {
			try {
				this.db.exec('ROLLBACK');
			} catch {
				// already rolled back
			}
			throw error;
		}
	}

	private loadState(): void {
		const rawThresholds = this.getSetting('thresholds');
		if (rawThresholds) {
			try {
				this.thresholds = clampThresholds(
					parseJsonObject(JSON.parse(rawThresholds)) as Partial<TelemetryThresholds>,
					{ ...DEFAULT_THRESHOLDS },
				);
			} catch {
				this.thresholds = { ...DEFAULT_THRESHOLDS };
			}
		}
		const lastTotal = this.getMeta('last_total_used_bytes');
		this.lastTotalUsedBytes = lastTotal !== null ? toNullableNumber(lastTotal) : null;
		const lastConnected = this.getMeta('last_connected');
		this.lastConnected = lastConnected === '1' ? true : lastConnected === '0' ? false : null;
		const lastPrune = this.getMeta('last_prune_at');
		this.lastPruneAt = lastPrune !== null ? (toNullableNumber(lastPrune) ?? null) : null;
	}

	private markLegacyImportFailed(message: string): void {
		try {
			this.setMeta('legacy_json_import_failed_at', new Date(this.now()).toISOString());
			this.setMeta('legacy_json_import_error', message);
		} catch {
			// keep the original startup path working even if the marker cannot be written
		}
	}

	private migrateLegacyJson(): void {
		if (this.getMeta('legacy_json_imported_at')) return;
		if (this.getMeta('legacy_json_import_failed_at')) return;
		if (this.legacyJsonPath === this.filePath || !existsSync(this.legacyJsonPath)) return;

		let parsed: Record<string, unknown>;
		try {
			const raw = JSON.parse(readFileSync(this.legacyJsonPath, 'utf8')) as unknown;
			if (!isRecord(raw)) {
				this.markLegacyImportFailed('Legacy telemetry.json is not a JSON object.');
				return;
			}
			parsed = raw;
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			console.warn('[telemetry] could not read legacy telemetry.json', message);
			this.markLegacyImportFailed(`Could not read legacy telemetry.json: ${message}`);
			return;
		}

		this.db.exec('SAVEPOINT legacy_import');
		try {
			const samples = Array.isArray(parsed.samples) ? parsed.samples : [];
			let importedSamples = 0;
			for (const candidate of samples) {
				if (!isRecord(candidate)) continue;
				const ts = toNumber(candidate.t);
				if (ts === undefined) continue;
				const connected = candidate.connected === true || candidate.connected === 1;
				const values: SqlValue[] = [
					Math.round(ts),
					connected ? 1 : 0,
					connected ? 1 : 0,
					toNullableNumber(candidate.rxSpeedBps),
					toNullableNumber(candidate.txSpeedBps),
					toNullableNumber(candidate.dataUsedBytes),
					null,
					toNullableNumber(candidate.signalLevel),
					toNullableNumber(candidate.rsrp),
					toNullableNumber(candidate.rsrq),
					toNullableNumber(candidate.snr),
					null,
					null,
					null,
					null,
					null,
					toNullableString(candidate.networkType),
					null,
					null,
					null,
					null,
					toNullableString(candidate.wanIp),
					null,
					null,
					null,
					null,
					null,
					null,
					null,
					null,
					null,
					null,
					null,
					null,
					null,
					null,
					null,
					null,
					'legacy-json',
				];
				this.run(SAMPLE_INSERT, values);
				importedSamples += 1;
			}

			const events = Array.isArray(parsed.events) ? parsed.events : [];
			for (const candidate of events) {
				if (!isRecord(candidate)) continue;
				const ts = toNumber(candidate.at);
				if (ts === undefined) continue;
				this.run(
					'INSERT OR REPLACE INTO events (id, ts, type, severity, title, detail, source) VALUES (?, ?, ?, ?, ?, ?, ?)',
					[
						typeof candidate.id === 'string' && candidate.id ? candidate.id : randomUUID(),
						Math.round(ts),
						typeof candidate.type === 'string' ? candidate.type : 'system',
						typeof candidate.severity === 'string' ? candidate.severity : 'info',
						typeof candidate.title === 'string' ? candidate.title : 'Event',
						toNullableString(candidate.detail),
						'legacy-json',
					],
				);
			}

			const devices = parseJsonObject(parsed.devices);
			for (const [rawMac, rawMeta] of Object.entries(devices)) {
				if (!isRecord(rawMeta)) continue;
				const mac = normalizeMac(
					typeof rawMeta.mac === 'string' && rawMeta.mac ? rawMeta.mac : rawMac,
				);
				if (!mac) continue;
				this.run(
					`INSERT OR REPLACE INTO devices
						(mac, alias, grp, first_seen, last_seen, last_ip, last_hostname, last_connection, online, traffic_usage, source)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
					[
						mac,
						toNullableString(rawMeta.alias),
						toNullableString(rawMeta.group),
						(() => {
							const value = toNumber(rawMeta.firstSeen);
							return value === undefined ? null : Math.round(value);
						})(),
						(() => {
							const value = toNumber(rawMeta.lastSeen);
							return value === undefined ? null : Math.round(value);
						})(),
						toNullableString(rawMeta.lastIp),
						toNullableString(rawMeta.lastHostname),
						toNullableString(rawMeta.lastConnection),
						toBoolInt(rawMeta.online),
						toNullableNumber(rawMeta.trafficUsage) ?? null,
						'legacy-json',
					],
				);
			}

			const presence = Array.isArray(parsed.presence) ? parsed.presence : [];
			for (const candidate of presence) {
				if (!isRecord(candidate)) continue;
				const mac = normalizeMac(typeof candidate.mac === 'string' ? candidate.mac : '');
				const ts = toNumber(candidate.at);
				if (!mac || ts === undefined) continue;
				this.run(
					'INSERT INTO device_presence (mac, ts, online, ip, hostname, source) VALUES (?, ?, ?, ?, ?, ?)',
					[
						mac,
						Math.round(ts),
						toBoolInt(candidate.online),
						toNullableString(candidate.ip),
						toNullableString(candidate.hostname),
						'legacy-json',
					],
				);
			}

			if (isRecord(parsed.thresholds)) {
				const thresholds = clampThresholds(parsed.thresholds as Partial<TelemetryThresholds>, {
					...DEFAULT_THRESHOLDS,
				});
				this.setSetting('thresholds', JSON.stringify(thresholds));
			}

			const alerts = Array.isArray(parsed.alerts) ? parsed.alerts : [];
			for (const candidate of alerts) {
				if (!isRecord(candidate)) continue;
				if (candidate.kind === 'monthly-limit') continue;
				const ts = toNumber(candidate.at);
				if (ts === undefined) continue;
				this.run(
					'INSERT OR REPLACE INTO alerts (id, ts, kind, severity, message, acknowledged, source) VALUES (?, ?, ?, ?, ?, ?, ?)',
					[
						typeof candidate.id === 'string' && candidate.id ? candidate.id : randomUUID(),
						Math.round(ts),
						typeof candidate.kind === 'string' ? candidate.kind : 'connection',
						typeof candidate.severity === 'string' ? candidate.severity : 'info',
						typeof candidate.message === 'string' ? candidate.message : 'Alert',
						toBoolInt(candidate.acknowledged),
						'legacy-json',
					],
				);
			}

			const alertState = parseJsonObject(parsed.alertState);
			for (const [key, rawAt] of Object.entries(alertState)) {
				if (key.startsWith('monthly-limit:')) continue;
				const ts = toNumber(rawAt);
				if (ts === undefined) continue;
				this.run('INSERT OR REPLACE INTO alert_state (key, last_at) VALUES (?, ?)', [
					key,
					Math.round(ts),
				]);
			}

			const lastCounters = parseJsonObject(parsed.lastCounters);
			const totalUsed = toNumber(lastCounters.totalUsedBytes);
			if (totalUsed !== undefined)
				this.setMeta('last_total_used_bytes', String(Math.round(totalUsed)));
			const connection = parseJsonObject(parsed.connection);
			if (typeof connection.connected === 'boolean') {
				this.setMeta('last_connected', connection.connected ? '1' : '0');
			}

			this.trimEvents();
			this.trimPresence();
			this.setMeta('legacy_json_imported_at', new Date(this.now()).toISOString());
			this.setMeta('legacy_json_source', this.legacyJsonPath);
			this.setMeta('legacy_json_samples', String(importedSamples));
			this.db.exec('RELEASE legacy_import');
		} catch (error) {
			try {
				this.db.exec('ROLLBACK TO legacy_import');
				this.db.exec('RELEASE legacy_import');
			} catch {
				// savepoint already unwound
			}
			const message = error instanceof Error ? error.message : String(error);
			console.warn(
				'[telemetry] legacy telemetry import failed; starting with a clean database',
				message,
			);
			this.markLegacyImportFailed(message);
		}
	}

	private ensureOpen(): void {
		if (this.closed) throw new Error('TelemetryStore is closed.');
	}

	private batched<T>(fn: () => T): T {
		this.ensureOpen();
		if (!this.transactionOpen) {
			this.db.exec('BEGIN IMMEDIATE');
			this.transactionOpen = true;
		}
		const savepoint = `telemetry_op_${++this.savepointSeq}`;
		this.db.exec(`SAVEPOINT ${savepoint}`);
		const changeStart = this.pendingChanges.length;
		this.batchDepth += 1;
		try {
			const result = fn();
			this.db.exec(`RELEASE ${savepoint}`);
			this.pendingWrites += 1;
			if (this.flushIntervalMs === 0 || this.pendingWrites >= MAX_PENDING_WRITES) {
				this.flush();
			}
			this.batchDepth -= 1;
			if (this.batchDepth === 0) this.flushChanges();
			return result;
		} catch (error) {
			this.batchDepth -= 1;
			this.pendingChanges.length = changeStart;
			if (this.transactionOpen) {
				try {
					this.db.exec(`ROLLBACK TO ${savepoint}`);
					this.db.exec(`RELEASE ${savepoint}`);
				} catch {
					// savepoint may already have been rolled back by a failed commit
				}
				if (this.pendingWrites === 0) {
					try {
						this.db.exec('ROLLBACK');
					} catch {
						// ignore rollback failure
					}
					this.transactionOpen = false;
				}
			}
			throw error;
		}
	}

	private emitChange(change: TelemetryStoreChange): void {
		this.pendingChanges.push(change);
		if (this.batchDepth === 0) this.flushChanges();
	}

	private flushChanges(): void {
		if (this.pendingChanges.length === 0) return;
		const changes = this.pendingChanges.splice(0, this.pendingChanges.length);
		for (const change of changes) {
			for (const listener of Array.from(this.changeListeners)) {
				try {
					listener(change);
				} catch (error) {
					console.error('[telemetry] change listener failed', error);
				}
			}
		}
	}

	/** Subscribe to committed-schema mutations; returns an unsubscribe callback. */
	subscribeChanges(listener: (change: TelemetryStoreChange) => void): () => void {
		this.changeListeners.add(listener);
		return () => {
			this.changeListeners.delete(listener);
		};
	}

	/** Commits pending batched writes in a single SQLite transaction. */
	flush(): void {
		if (!this.transactionOpen) return;
		try {
			this.db.exec('COMMIT');
			this.transactionOpen = false;
			this.pendingWrites = 0;
		} catch (error) {
			try {
				this.db.exec('ROLLBACK');
			} catch {
				// ignore rollback failure
			}
			this.transactionOpen = false;
			this.pendingWrites = 0;
			throw error;
		}
	}

	close(): void {
		if (this.closed) return;
		if (this.flushTimer) {
			clearInterval(this.flushTimer);
			this.flushTimer = null;
		}
		try {
			this.flush();
		} finally {
			this.closed = true;
			this.changeListeners.clear();
			this.pendingChanges.length = 0;
			this.db.close();
		}
	}

	get isEmpty(): boolean {
		const row = this.get<{ c: number }>(
			`SELECT
				(SELECT COUNT(*) FROM samples) +
				(SELECT COUNT(*) FROM events) AS c`,
		);
		return Number(row?.c ?? 0) === 0;
	}

	private insertEvent(input: {
		type: RouterEventType;
		severity?: RouterEvent['severity'];
		title: string;
		detail?: string;
		at?: number;
		source?: string;
	}): RouterEvent {
		const event: RouterEvent = {
			id: randomUUID(),
			at: input.at ?? this.now(),
			type: input.type,
			severity: input.severity ?? 'info',
			title: input.title,
			detail: input.detail,
		};
		this.run(
			'INSERT OR REPLACE INTO events (id, ts, type, severity, title, detail, source) VALUES (?, ?, ?, ?, ?, ?, ?)',
			[
				event.id,
				event.at,
				event.type,
				event.severity,
				event.title,
				event.detail ?? null,
				input.source ?? 'dashboard',
			],
		);
		this.trimEvents();
		this.emitChange({ type: 'event', event });
		return event;
	}

	private trimEvents(): void {
		const row = this.get<{ c: number }>('SELECT COUNT(*) AS c FROM events');
		const excess = Number(row?.c ?? 0) - this.maxEvents;
		if (excess > 0) {
			this.run(
				'DELETE FROM events WHERE rowid IN (SELECT rowid FROM events ORDER BY ts ASC, rowid ASC LIMIT ?)',
				[excess],
			);
		}
	}

	addEvent(input: {
		type: RouterEventType;
		severity?: RouterEvent['severity'];
		title: string;
		detail?: string;
	}): RouterEvent {
		return this.batched(() => this.insertEvent({ ...input, source: 'dashboard' }));
	}

	getEvents(limit = 100): RouterEvent[] {
		const safeLimit = Math.max(0, Math.trunc(limit));
		const rows = this.all(
			'SELECT id, ts, type, severity, title, detail FROM events ORDER BY ts DESC, rowid DESC LIMIT ?',
			[safeLimit],
		);
		return rows.map((row) => ({
			id: String(row.id),
			at: Number(row.ts),
			type: String(row.type) as RouterEventType,
			severity: String(row.severity) as RouterEvent['severity'],
			title: String(row.title),
			detail: toNullableString(row.detail) ?? undefined,
		}));
	}

	getThresholds(): TelemetryThresholds {
		return { ...this.thresholds };
	}

	setThresholds(patch: Partial<TelemetryThresholds>): TelemetryThresholds {
		return this.batched(() => {
			this.thresholds = clampThresholds(patch, this.thresholds);
			this.setSetting('thresholds', JSON.stringify(this.thresholds));
			const thresholds = this.getThresholds();
			this.emitChange({ type: 'thresholds', thresholds });
			return thresholds;
		});
	}

	getAlerts(limit = 50): TelemetryAlert[] {
		const rows = this.all(
			'SELECT id, ts, kind, severity, message, acknowledged FROM alerts ORDER BY ts DESC, rowid DESC LIMIT ?',
			[Math.max(0, Math.trunc(limit))],
		);
		return rows.map((row) => ({
			id: String(row.id),
			at: Number(row.ts),
			kind: String(row.kind) as TelemetryAlert['kind'],
			severity: String(row.severity) as TelemetryAlert['severity'],
			message: String(row.message),
			acknowledged: Number(row.acknowledged) === 1,
		}));
	}

	acknowledgeAlert(id: string): boolean {
		return this.batched(() => {
			const result = this.run('UPDATE alerts SET acknowledged = 1 WHERE id = ?', [id]);
			const changed = (result.changes ?? 0) > 0;
			if (changed) this.emitChange({ type: 'alerts' });
			return changed;
		});
	}

	getDeviceMetadata(): DeviceMetadata[] {
		const rows = this.all('SELECT * FROM devices ORDER BY mac ASC');
		return rows.map((row) => this.deviceMetaFromRow(row));
	}

	private deviceMetaFromRow(row: DbRow): DeviceMetadata {
		const meta: DeviceMetadata = { mac: String(row.mac) };
		const alias = toNullableString(row.alias);
		const group = toNullableString(row.grp);
		const firstSeen = toNullableNumber(row.first_seen);
		const lastSeen = toNullableNumber(row.last_seen);
		const lastIp = toNullableString(row.last_ip);
		const lastHostname = toNullableString(row.last_hostname);
		const lastConnection = deviceConnection(row.last_connection);
		const trafficUsage = toNullableNumber(row.traffic_usage);
		if (alias) meta.alias = alias;
		if (group) meta.group = group;
		if (firstSeen !== null) meta.firstSeen = firstSeen;
		if (lastSeen !== null) meta.lastSeen = lastSeen;
		if (lastIp) meta.lastIp = lastIp;
		if (lastHostname) meta.lastHostname = lastHostname;
		if (lastConnection) meta.lastConnection = lastConnection;
		if (trafficUsage !== null) meta.trafficUsage = trafficUsage;
		meta.online = Number(row.online) === 1;
		return meta;
	}

	getDeviceMetadataFor(mac: string): DeviceMetadata | undefined {
		const normalized = normalizeMac(mac);
		const row = this.get('SELECT * FROM devices WHERE mac = ?', [normalized]);
		return row ? this.deviceMetaFromRow(row) : undefined;
	}

	setDeviceMetadata(mac: string, patch: { alias?: string; group?: string }): DeviceMetadata {
		const normalized = normalizeMac(mac);
		if (!normalized) throw new Error('Invalid MAC address.');
		return this.batched(() => {
			const existing = this.get('SELECT * FROM devices WHERE mac = ?', [normalized]);
			let alias = existing && typeof existing.alias === 'string' ? existing.alias : null;
			let group = existing && typeof existing.grp === 'string' ? existing.grp : null;
			if (patch.alias !== undefined) {
				const trimmed = patch.alias.trim().slice(0, 64);
				alias = trimmed || null;
			}
			if (patch.group !== undefined) {
				const trimmed = patch.group.trim().slice(0, 32);
				group = trimmed || null;
			}
			if (existing) {
				this.run('UPDATE devices SET alias = ?, grp = ?, source = ? WHERE mac = ?', [
					alias,
					group,
					'dashboard',
					normalized,
				]);
			} else {
				this.run('INSERT INTO devices (mac, alias, grp, online, source) VALUES (?, ?, ?, 0, ?)', [
					normalized,
					alias,
					group,
					'dashboard',
				]);
			}
			const metadata = this.deviceMetaFromRow(
				this.get('SELECT * FROM devices WHERE mac = ?', [normalized])!,
			);
			this.emitChange({ type: 'device', metadata });
			return metadata;
		});
	}

	private presenceFromRow(row: DbRow): DevicePresenceChange {
		const change: DevicePresenceChange = {
			mac: String(row.mac),
			at: Number(row.ts),
			online: Number(row.online) === 1,
		};
		const ip = toNullableString(row.ip);
		const hostname = toNullableString(row.hostname);
		if (ip) change.ip = ip;
		if (hostname) change.hostname = hostname;
		return change;
	}

	getDevicePresence(mac: string, limit = 50): DevicePresenceChange[] {
		const normalized = normalizeMac(mac);
		const rows = this.all(
			'SELECT mac, ts, online, ip, hostname FROM device_presence WHERE mac = ? ORDER BY ts DESC, id DESC LIMIT ?',
			[normalized, Math.max(0, Math.trunc(limit))],
		);
		return rows.map((row) => this.presenceFromRow(row));
	}

	/** Latest presence changes for every device, avoiding one query per MAC. */
	getDevicePresenceMap(limit = 20): Map<string, DevicePresenceChange[]> {
		const safeLimit = Math.max(0, Math.trunc(limit));
		const rows = this.all(
			`SELECT mac, ts, online, ip, hostname FROM (
				SELECT mac, ts, online, ip, hostname,
					ROW_NUMBER() OVER (PARTITION BY mac ORDER BY ts DESC, id DESC) AS rn
				FROM device_presence
			) WHERE rn <= ?
			ORDER BY mac ASC, rn ASC`,
			[safeLimit],
		);
		const byMac = new Map<string, DevicePresenceChange[]>();
		for (const row of rows) {
			const change = this.presenceFromRow(row);
			const entries = byMac.get(change.mac) ?? [];
			entries.push(change);
			byMac.set(change.mac, entries);
		}
		return byMac;
	}

	private trackCounter(at: number, snapshot: RouterSnapshot): void {
		const current = snapshot.lte.dataUsedBytes;
		if (current === undefined || current === null || !Number.isFinite(current)) return;
		const previous = this.lastTotalUsedBytes;
		if (previous !== null && current < previous) {
			this.insertEvent({
				at,
				type: 'connection',
				severity: 'warn',
				title: 'Router data counter reset',
				detail: 'Counter decreased (reboot or SIM change).',
				source: 'telemetry',
			});
		}
		this.lastTotalUsedBytes = Math.round(current);
		this.setMeta('last_total_used_bytes', String(this.lastTotalUsedBytes));
	}

	private pushPresence(
		mac: string,
		at: number,
		online: boolean,
		ip: string | null,
		hostname: string | null,
		source: string,
	): void {
		this.run(
			'INSERT INTO device_presence (mac, ts, online, ip, hostname, source) VALUES (?, ?, ?, ?, ?, ?)',
			[mac, at, online ? 1 : 0, ip, hostname, source],
		);
	}

	private trimPresence(): void {
		const row = this.get<{ c: number }>('SELECT COUNT(*) AS c FROM device_presence');
		const excess = Number(row?.c ?? 0) - this.maxPresence;
		if (excess > 0) {
			this.run(
				'DELETE FROM device_presence WHERE id IN (SELECT id FROM device_presence ORDER BY id ASC LIMIT ?)',
				[excess],
			);
		}
	}

	private updateDevices(snapshot: RouterSnapshot, at: number, source: string): void {
		const currentMacs = new Set(
			snapshot.devices.map((device) => normalizeMac(device.mac)).filter(Boolean),
		);
		const onlineRows = this.all<{ mac: string }>('SELECT mac FROM devices WHERE online = 1');
		for (const row of onlineRows) {
			if (currentMacs.has(row.mac)) continue;
			this.run('UPDATE devices SET online = 0 WHERE mac = ?', [row.mac]);
			const meta = this.get('SELECT last_ip, last_hostname FROM devices WHERE mac = ?', [row.mac]);
			this.pushPresence(
				row.mac,
				at,
				false,
				toNullableString(meta?.last_ip),
				toNullableString(meta?.last_hostname),
				source,
			);
		}

		for (const device of snapshot.devices) {
			const mac = normalizeMac(device.mac);
			if (!mac) continue;
			const existing = this.get('SELECT * FROM devices WHERE mac = ?', [mac]);
			const wasOnline = Number(existing?.online ?? 0) === 1;
			const hostname = device.hostname || toNullableString(existing?.last_hostname) || '';
			const trafficUsage = device.trafficUsage ?? toNullableNumber(existing?.traffic_usage) ?? null;
			if (existing) {
				this.run(
					`UPDATE devices
					 SET last_seen = ?, last_ip = ?, last_hostname = ?, last_connection = ?, online = 1, traffic_usage = ?, source = ?
					 WHERE mac = ?`,
					[at, device.ip || null, hostname || null, device.connection, trafficUsage, source, mac],
				);
			} else {
				this.run(
					`INSERT INTO devices
					 (mac, alias, grp, first_seen, last_seen, last_ip, last_hostname, last_connection, online, traffic_usage, source)
					 VALUES (?, NULL, NULL, ?, ?, ?, ?, ?, 1, ?, ?)`,
					[
						mac,
						at,
						at,
						device.ip || null,
						hostname || null,
						device.connection,
						trafficUsage,
						source,
					],
				);
			}
			if (!wasOnline) {
				this.pushPresence(mac, at, true, device.ip || null, hostname || null, source);
			}
			this.run(
				`INSERT OR REPLACE INTO device_samples
				 (ts, mac, ip, hostname, connection, active, signal, rx_bps, tx_bps, total_bytes, packets_sent, packets_received, source)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				[
					at,
					mac,
					device.ip || null,
					hostname || null,
					device.connection,
					device.active ? 1 : 0,
					toNullableNumber(device.signal),
					toNullableNumber(device.downSpeed),
					toNullableNumber(device.upSpeed),
					toNullableNumber(device.trafficUsage),
					toNullableNumber(device.packetsSent),
					toNullableNumber(device.packetsReceived),
					source,
				],
			);
		}
		this.trimPresence();
	}

	private raiseAlert(alert: TelemetryAlert, dedupeKey: string): void {
		const last = this.get<{ last_at: number }>('SELECT last_at FROM alert_state WHERE key = ?', [
			dedupeKey,
		]);
		if (last && alert.at - Number(last.last_at) < ALERT_DEDUPE_MS) return;
		this.run(
			'INSERT INTO alert_state (key, last_at) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET last_at = excluded.last_at',
			[dedupeKey, alert.at],
		);
		this.run(
			'INSERT OR REPLACE INTO alerts (id, ts, kind, severity, message, acknowledged, source) VALUES (?, ?, ?, ?, ?, ?, ?)',
			[alert.id, alert.at, alert.kind, alert.severity, alert.message, 0, 'dashboard'],
		);
		const count = this.get<{ c: number }>('SELECT COUNT(*) AS c FROM alerts');
		const excess = Number(count?.c ?? 0) - 100;
		if (excess > 0) {
			this.run(
				'DELETE FROM alerts WHERE rowid IN (SELECT rowid FROM alerts ORDER BY ts ASC, rowid ASC LIMIT ?)',
				[excess],
			);
		}
		this.insertEvent({
			at: alert.at,
			type: 'alert',
			severity: alert.severity,
			title: alert.message,
			detail: 'Data-limit alert',
			source: 'telemetry',
		});
		this.emitChange({ type: 'alerts' });
	}

	private checkThresholds(snapshot: RouterSnapshot, at: number): void {
		const thresholds = this.thresholds;
		const used = snapshot.lte.dataUsedBytes;
		const limit = snapshot.lte.dataLimitBytes;
		const date = dayKey(at);
		if (used !== undefined && limit !== undefined && limit > 0) {
			const percent = (used / limit) * 100;
			if (percent >= thresholds.dataLimitWarningPercent) {
				const severity = percent >= 100 ? 'danger' : 'warn';
				this.raiseAlert(
					{
						id: `data-limit:${at}`,
						at,
						kind: 'data-limit',
						severity,
						message: `LTE data usage is at ${percent.toFixed(0)}% of the router data limit`,
					},
					`data-limit:${date}:${severity}`,
				);
			}
		}
	}

	private rollupSampleRange(
		whereSql: string,
		params: SqlValue[],
	): { rolledUpHours: number; deletedSamples: number } {
		const oldSamples = this.all(
			`SELECT
				(ts / ${HOUR_MS}) * ${HOUR_MS} AS hour_ts,
				COUNT(*) AS samples,
				AVG(lte_rx_bps) AS avg_rx_bps,
				MAX(lte_rx_bps) AS max_rx_bps,
				AVG(lte_tx_bps) AS avg_tx_bps,
				MAX(lte_tx_bps) AS max_tx_bps,
				AVG(lte_signal_level) AS avg_signal_level,
				AVG(lte_rsrp) AS avg_rsrp,
				AVG(lte_rsrq) AS avg_rsrq,
				AVG(lte_snr) AS avg_snr,
				MIN(lte_snr) AS min_snr,
				100.0 * SUM(CASE WHEN lte_connected = 1 OR wan_connected = 1 THEN 1 ELSE 0 END) / COUNT(*) AS connected_pct,
				MIN(lte_data_used_bytes) AS min_data_used_bytes,
				MAX(lte_data_used_bytes) AS max_data_used_bytes
			FROM samples
			WHERE ${whereSql}
			GROUP BY hour_ts`,
			params,
		);
		for (const row of oldSamples) {
			this.run(SAMPLE_HOURLY_UPSERT, [
				Number(row.hour_ts),
				Number(row.samples),
				toNullableNumber(row.avg_rx_bps),
				toNullableNumber(row.max_rx_bps),
				toNullableNumber(row.avg_tx_bps),
				toNullableNumber(row.max_tx_bps),
				toNullableNumber(row.avg_signal_level),
				toNullableNumber(row.avg_rsrp),
				toNullableNumber(row.avg_rsrq),
				toNullableNumber(row.avg_snr),
				toNullableNumber(row.min_snr),
				toNullableNumber(row.connected_pct),
				toNullableNumber(row.min_data_used_bytes),
				toNullableNumber(row.max_data_used_bytes),
				'rollup',
			]);
		}
		const deleted = this.run(`DELETE FROM samples WHERE ${whereSql}`, params);
		return {
			rolledUpHours: oldSamples.length,
			deletedSamples: deleted.changes ?? 0,
		};
	}

	private pruneInternal(
		at: number,
		force: boolean,
	): { rolledUpHours: number; deletedSamples: number } {
		if (!force && this.lastPruneAt !== null && at - this.lastPruneAt < HOUR_MS) {
			return { rolledUpHours: 0, deletedSamples: 0 };
		}
		this.lastPruneAt = at;
		this.setMeta('last_prune_at', String(at));

		let rolledUpHours = 0;
		let deletedSamples = 0;
		const cutoff = at - this.retentionDays * DAY_MS;
		if (this.retentionDays > 0) {
			const stats = this.rollupSampleRange('ts < ?', [cutoff]);
			rolledUpHours += stats.rolledUpHours;
			deletedSamples += stats.deletedSamples;
			this.run('DELETE FROM device_samples WHERE ts < ?', [cutoff]);
		}

		const count = this.get<{ c: number }>('SELECT COUNT(*) AS c FROM samples');
		const excess = Number(count?.c ?? 0) - this.maxSamples;
		if (excess > 0) {
			const boundary = this.get<{ ts: number }>(
				'SELECT ts FROM samples ORDER BY ts ASC LIMIT 1 OFFSET ?',
				[excess - 1],
			);
			if (boundary) {
				const stats = this.rollupSampleRange('ts <= ?', [Number(boundary.ts)]);
				rolledUpHours += stats.rolledUpHours;
				deletedSamples += stats.deletedSamples;
			}
			const earliest = this.get<{ ts: number | null }>('SELECT MIN(ts) AS ts FROM samples');
			if (earliest?.ts === null || earliest?.ts === undefined) {
				this.run('DELETE FROM device_samples');
			} else {
				this.run('DELETE FROM device_samples WHERE ts < ?', [Number(earliest.ts)]);
			}
		}

		const rollupCutoff = at - this.rollupRetentionDays * DAY_MS;
		this.run('DELETE FROM sample_hourly WHERE hour_ts < ?', [rollupCutoff]);
		return { rolledUpHours, deletedSamples };
	}

	pruneHistory(now = this.now()): { rolledUpHours: number; deletedSamples: number } {
		return this.batched(() => this.pruneInternal(now, true));
	}

	recordSnapshot(snapshot: RouterSnapshot, at = this.now()): void {
		this.batched(() => {
			const lte = snapshot.lte;
			const wan = snapshot.wan;
			const lan = snapshot.lan;
			const ipv6 = snapshot.ipv6;
			const cell = snapshot.servingCell ?? null;
			const source = snapshot.mode === 'mock' ? 'demo' : 'live';
			const wirelessDevices = snapshot.devices.filter(
				(device) => device.connection !== 'wired' && device.connection !== 'unknown',
			).length;
			const guestWifi = snapshot.devices.filter((device) =>
				device.connection.startsWith('guest'),
			).length;
			const unreadSms = snapshot.sms.unread ?? lte.unreadSms ?? 0;

			const sampleValues: SqlValue[] = [
				at,
				lte.connected ? 1 : 0,
				wan.connected ? 1 : 0,
				toNullableNumber(lte.rxSpeedBps),
				toNullableNumber(lte.txSpeedBps),
				toNullableNumber(lte.dataUsedBytes),
				toNullableNumber(lte.dataLimitBytes),
				toNullableNumber(lte.signalLevel),
				toNullableNumber(lte.rsrp),
				toNullableNumber(lte.rsrq),
				toNullableNumber(lte.snr),
				toNullableNumber(lte.rssi ?? cell?.rssi),
				toNullableNumber(cell?.band ?? lte.band),
				toNullableNumber(cell?.arfcn ?? lte.earfcn),
				toNullableNumber(cell?.pci ?? lte.pci),
				toNullableNumber(cell?.cellId ?? lte.cellId),
				lte.networkTypeLabel || lte.networkType || null,
				lte.isp || null,
				lte.roaming ? 1 : 0,
				lte.simStatus || null,
				toNullableNumber(lte.unreadSms),
				wan.ipv4 || null,
				wan.gateway || null,
				wan.dns?.length ? JSON.stringify(wan.dns) : null,
				wan.netmask || null,
				wan.connectionType || null,
				ipv6 ? (ipv6.enabled ? 1 : 0) : null,
				ipv6?.address ?? wan.ipv6 ?? null,
				lan.ipv4 || null,
				snapshot.devices.length,
				wirelessDevices,
				guestWifi,
				unreadSms,
				toNullableNumber(snapshot.system.cpuUsage),
				toNullableNumber(snapshot.system.memoryUsage),
				toNullableNumber(snapshot.system.memoryTotalBytes),
				toNullableNumber(snapshot.system.memoryFreeBytes),
				toNullableNumber(snapshot.system.uptimeSeconds),
				source,
			];
			this.run(SAMPLE_INSERT, sampleValues);

			this.trackCounter(at, snapshot);

			const connected = Boolean(lte.connected || wan.connected);
			if (this.lastConnected !== null && this.lastConnected !== connected) {
				this.insertEvent({
					at,
					type: 'connection',
					severity: connected ? 'info' : 'warn',
					title: connected ? 'WAN connection restored' : 'WAN connection lost',
					detail: connected
						? `${lte.networkTypeLabel || 'Cellular'}${wan.ipv4 ? ` · ${wan.ipv4}` : ''}`
						: 'The router reported the LTE/WAN link as disconnected.',
					source: 'telemetry',
				});
			}
			this.lastConnected = connected;
			this.setMeta('last_connected', connected ? '1' : '0');

			this.updateDevices(snapshot, at, source);
			this.checkThresholds(snapshot, at);
			this.pruneInternal(at, false);

			const signalLevel = toNullableNumber(lte.signalLevel);
			const rsrp = toNullableNumber(lte.rsrp);
			const rsrq = toNullableNumber(lte.rsrq);
			const snr = toNullableNumber(lte.snr);
			this.emitChange({
				type: 'sample',
				at,
				sample: {
					t: at,
					rxSpeedBps: toNullableNumber(lte.rxSpeedBps),
					txSpeedBps: toNullableNumber(lte.txSpeedBps),
					dataUsedBytes: toNullableNumber(lte.dataUsedBytes),
					dataLimitBytes: toNullableNumber(lte.dataLimitBytes),
					connected: Boolean(lte.connected || wan.connected),
					signalLevel,
					rsrp,
					rsrq,
					snr,
					networkType: lte.networkTypeLabel || lte.networkType || null,
					wanIp: wan.ipv4 || null,
				},
				signal: { t: at, rsrp, rsrq, snr, signalLevel },
			});
		});
	}

	recordCollectionFailure(message: string): void {
		const last = this.get<{ type: string; title: string }>(
			'SELECT type, title FROM events ORDER BY ts DESC, rowid DESC LIMIT 1',
		);
		if (last && last.type === 'diagnostic' && last.title === 'Router poll failed') return;
		this.addEvent({
			type: 'diagnostic',
			severity: 'warn',
			title: 'Router poll failed',
			detail: message,
		});
	}

	getSamples(hours = 24, now = this.now()): TrafficSample[] {
		const cutoff = now - hours * HOUR_MS;
		const rows = this.all('SELECT * FROM samples WHERE ts >= ? ORDER BY ts ASC', [cutoff]);
		return rows.map(sampleFromRow);
	}

	/** Latest recorded sample, selecting only the columns the dashboard reads. */
	getLatestSample(): TrafficSample | null {
		const row = this.get(
			`SELECT ts, lte_connected, wan_connected, lte_rx_bps, lte_tx_bps,
				lte_data_used_bytes, lte_data_limit_bytes, lte_signal_level,
				lte_rsrp, lte_rsrq, lte_snr, lte_network_type, wan_ip
			 FROM samples ORDER BY ts DESC LIMIT 1`,
		);
		return row ? sampleFromRow(row) : null;
	}

	/**
	 * Throughput series for a requested range: raw samples are used where
	 * available, and older periods are filled from retained hourly rollups.
	 */
	getTrafficSeries(hours = 24, now = this.now(), maxPoints = 240): TrafficSeriesPoint[] {
		const safeHours = Number.isFinite(hours) ? Math.min(24 * 365, Math.max(1, hours)) : 24;
		const cutoff = now - safeHours * HOUR_MS;
		const points: TrafficSeriesPoint[] = [];
		const rawRows = this.all<{
			ts: number;
			lte_rx_bps: number | null;
			lte_tx_bps: number | null;
		}>('SELECT ts, lte_rx_bps, lte_tx_bps FROM samples WHERE ts >= ? ORDER BY ts ASC', [cutoff]);

		if (rawRows.length > 0) {
			const earliestRawHour = Math.floor(Number(rawRows[0].ts) / HOUR_MS) * HOUR_MS;
			const hourlyRows = this.all<{
				hour_ts: number;
				avg_rx_bps: number | null;
				avg_tx_bps: number | null;
			}>(
				'SELECT hour_ts, avg_rx_bps, avg_tx_bps FROM sample_hourly WHERE hour_ts >= ? AND hour_ts < ? ORDER BY hour_ts ASC',
				[cutoff, earliestRawHour],
			);
			for (const row of hourlyRows) {
				points.push({
					t: Number(row.hour_ts),
					rx: toNullableNumber(row.avg_rx_bps),
					tx: toNullableNumber(row.avg_tx_bps),
				});
			}
			for (const row of rawRows) {
				points.push({
					t: Number(row.ts),
					rx: toNullableNumber(row.lte_rx_bps),
					tx: toNullableNumber(row.lte_tx_bps),
				});
			}
		} else {
			const hourlyRows = this.all<{
				hour_ts: number;
				avg_rx_bps: number | null;
				avg_tx_bps: number | null;
			}>(
				'SELECT hour_ts, avg_rx_bps, avg_tx_bps FROM sample_hourly WHERE hour_ts >= ? ORDER BY hour_ts ASC',
				[cutoff],
			);
			for (const row of hourlyRows) {
				points.push({
					t: Number(row.hour_ts),
					rx: toNullableNumber(row.avg_rx_bps),
					tx: toNullableNumber(row.avg_tx_bps),
				});
			}
		}

		return downsamplePoints(points, Math.max(1, Math.trunc(maxPoints)));
	}

	/** Long-range hourly aggregates retained after raw samples age out. */
	getHourlyRollups(hours = 24 * 30, now = this.now()): HourlyRollup[] {
		const cutoff = now - hours * HOUR_MS;
		const rows = this.all('SELECT * FROM sample_hourly WHERE hour_ts >= ? ORDER BY hour_ts ASC', [
			cutoff,
		]);
		return rows.map((row) => ({
			t: Number(row.hour_ts),
			samples: Number(row.samples),
			avgRxSpeedBps: toNullableNumber(row.avg_rx_bps),
			maxRxSpeedBps: toNullableNumber(row.max_rx_bps),
			avgTxSpeedBps: toNullableNumber(row.avg_tx_bps),
			maxTxSpeedBps: toNullableNumber(row.max_tx_bps),
			avgSignalLevel: toNullableNumber(row.avg_signal_level),
			avgRsrp: toNullableNumber(row.avg_rsrp),
			avgRsrq: toNullableNumber(row.avg_rsrq),
			avgSnr: toNullableNumber(row.avg_snr),
			minSnr: toNullableNumber(row.min_snr),
			connectedPercent: toNullableNumber(row.connected_pct),
			minDataUsedBytes: toNullableNumber(row.min_data_used_bytes),
			maxDataUsedBytes: toNullableNumber(row.max_data_used_bytes),
		}));
	}

	getSignalHistory(hours = 24, now = this.now()): SignalSample[] {
		const cutoff = now - hours * HOUR_MS;
		const rows = this.all<{
			ts: number;
			lte_rsrp: number | null;
			lte_rsrq: number | null;
			lte_snr: number | null;
			lte_signal_level: number | null;
		}>(
			`SELECT ts, lte_rsrp, lte_rsrq, lte_snr, lte_signal_level
			 FROM samples WHERE ts >= ? ORDER BY ts ASC`,
			[cutoff],
		);
		return rows.map((row) => ({
			t: Number(row.ts),
			rsrp: toNullableNumber(row.lte_rsrp),
			rsrq: toNullableNumber(row.lte_rsrq),
			snr: toNullableNumber(row.lte_snr),
			signalLevel: toNullableNumber(row.lte_signal_level),
		}));
	}

	getSummary(now = this.now()): TrafficSummary {
		const hourly = this.getTrafficSeries(24, now, 240);
		const lastSample = this.getLatestSample();
		const lastSampleAt = lastSample ? new Date(lastSample.t).toISOString() : null;

		return {
			measured: {
				routerCounterBytes: lastSample?.dataUsedBytes ?? null,
				dataLimitBytes: lastSample?.dataLimitBytes ?? null,
				lastSampleAt,
			},
			hourly,
			lastSample,
			thresholds: this.getThresholds(),
			alerts: this.getAlerts(),
		};
	}

	/** Deterministic synthetic history for demo mode. */
	seedDemoHistory(now = this.now()): void {
		if (!this.isEmpty) return;
		this.batched(() => {
			const start = now - 24 * HOUR_MS;
			const insertSample = this.statement(SAMPLE_INSERT);
			let lastUsed = 9_800_000_000;
			for (let t = start; t <= now; t += 5 * 60_000) {
				const phase = ((t - start) / HOUR_MS) * Math.PI * 2;
				const rx = Math.max(
					180_000,
					Math.round(2_400_000 + Math.sin(phase) * 1_500_000 + Math.sin(phase * 3) * 400_000),
				);
				const tx = Math.max(40_000, Math.round(420_000 + Math.cos(phase) * 260_000));
				const minutes = (t - start) / 60_000;
				lastUsed = 9_800_000_000 + Math.round(minutes * 3_200_000 * 0.35);
				const values: SqlValue[] = [
					Math.round(t),
					1,
					1,
					rx,
					tx,
					lastUsed,
					null,
					4,
					-78 + Math.round(Math.sin(phase) * 4),
					-9,
					18,
					null,
					3,
					1875,
					142,
					1234567,
					'4G+ LTE',
					null,
					0,
					null,
					null,
					'10.42.18.73',
					'10.42.0.1',
					null,
					'255.255.255.0',
					'LTE',
					null,
					null,
					'192.168.1.1',
					0,
					0,
					0,
					0,
					null,
					null,
					null,
					null,
					null,
					'demo',
				];
				insertSample.run(...values);
			}

			this.lastTotalUsedBytes = lastUsed;
			this.lastConnected = true;
			this.setMeta('last_total_used_bytes', String(lastUsed));
			this.setMeta('last_connected', '1');
			this.insertEvent({
				at: now,
				type: 'system',
				severity: 'info',
				title: 'Demo data loaded',
				detail: 'Synthetic 24-hour sample series for demo mode.',
				source: 'demo',
			});
		});
	}
}

const STORE_KEY = Symbol.for('router-dashboard.telemetry-store');

type GlobalWithStore = typeof globalThis & { [STORE_KEY]?: TelemetryStore };

export function getTelemetryStore(): TelemetryStore {
	const globalState = globalThis as GlobalWithStore;
	if (!globalState[STORE_KEY]) {
		const config = getRouterConfig();
		const store = new TelemetryStore(join(config.dataDir, 'telemetry.sqlite'), {
			flushIntervalMs: config.telemetryFlushMs,
		});
		globalState[STORE_KEY] = store;
		const flushOnSignal = () => {
			try {
				store.flush();
			} catch (error) {
				console.error('[telemetry] could not commit pending writes on signal', error);
			}
		};
		const closeOnExit = () => {
			try {
				store.close();
			} catch {
				// best effort on process shutdown
			}
		};
		process.once('SIGTERM', flushOnSignal);
		process.once('SIGINT', flushOnSignal);
		process.once('exit', closeOnExit);
		process.once('sveltekit:shutdown', closeOnExit);
	}
	return globalState[STORE_KEY];
}

export function resetTelemetryStore(): void {
	const globalState = globalThis as GlobalWithStore;
	const existing = globalState[STORE_KEY];
	if (existing) {
		try {
			existing.close();
		} catch {
			// ignore close errors during reset
		}
	}
	globalState[STORE_KEY] = undefined;
}
