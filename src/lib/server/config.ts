import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PublicConfig, RouterMode } from '../types';

const ENV_FILES = ['.env.local', '.env'];
const DEFAULT_HOST = 'https://192.168.1.1';

export interface RouterConfig {
	host: string;
	username: string;
	password: string;
	verifyTls: boolean;
	timeoutMs: number;
	sessionTtlMs: number;
	snapshotTtlMs: number;
	mock: boolean;
	mode: RouterMode;
	bindHost: string;
	port: number;
	dataDir: string;
	telemetryIntervalMs: number;
	telemetryFlushMs: number;
}

function stripOuterQuotes(value: string): string {
	if (value.length >= 2) {
		const first = value[0];
		const last = value[value.length - 1];
		if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
			return value.slice(1, -1);
		}
	}
	return value;
}

/**
 * Reads a value from .env.local or .env without interpreting inline comments or
 * inner quotes. The router password may contain both, and dotenv-style parsers
 * truncate it at the first inner quote.
 */
export function readRawEnvValue(key: string, cwd = process.cwd()): string | undefined {
	for (const file of ENV_FILES) {
		let text: string;
		try {
			text = readFileSync(join(cwd, file), 'utf8');
		} catch {
			continue;
		}

		for (const rawLine of text.split(/\r?\n/)) {
			const line = rawLine.startsWith('export ') ? rawLine.slice(7) : rawLine;
			if (!line || line.startsWith('#') || !line.includes('=')) continue;

			const eq = line.indexOf('=');
			if (line.slice(0, eq).trim() !== key) continue;

			const value = line.slice(eq + 1).replace(/\r$/, '');
			return stripOuterQuotes(value);
		}
	}

	return undefined;
}

function readEnv(key: string): string | undefined {
	return process.env[key] ?? readRawEnvValue(key);
}

function readSecret(key: string): string | undefined {
	// Raw files win so quoted passwords keep their inner characters.
	return readRawEnvValue(key) ?? process.env[key];
}

function isTruthy(value: string | undefined): boolean {
	if (!value) return false;
	return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
}

function numberEnv(key: string, fallback: number, min: number, max: number): number {
	const raw = readEnv(key);
	if (!raw) return fallback;
	const parsed = Number(raw);
	if (!Number.isFinite(parsed)) return fallback;
	return Math.min(max, Math.max(min, Math.trunc(parsed)));
}

function normalizeHost(value: string): string {
	const trimmed = value.trim().replace(/\/+$/, '');
	if (/^https?:\/\//i.test(trimmed)) return trimmed;
	return `https://${trimmed}`;
}

export function getRouterConfig(): RouterConfig {
	const host = normalizeHost(readEnv('ROUTER_HOST') ?? DEFAULT_HOST);
	const username = readEnv('ROUTER_USER') ?? 'admin';
	const password = readSecret('ROUTER_PASSWORD') ?? '';
	const mock = isTruthy(readEnv('ROUTER_MOCK'));
	const mode: RouterMode = mock ? 'mock' : password ? 'live' : 'unconfigured';
	const dataDir = readEnv('DASHBOARD_DATA_DIR') ?? join(process.cwd(), 'data');

	return {
		host,
		username,
		password,
		verifyTls: isTruthy(readEnv('ROUTER_VERIFY_TLS')),
		timeoutMs: numberEnv('ROUTER_TIMEOUT_MS', 15_000, 1_000, 120_000),
		sessionTtlMs: numberEnv('ROUTER_SESSION_TTL_MS', 120_000, 5_000, 3_600_000),
		snapshotTtlMs: numberEnv('ROUTER_SNAPSHOT_TTL_MS', 2_500, 500, 60_000),
		mock,
		mode,
		bindHost: readEnv('BIND_HOST') ?? '127.0.0.1',
		port: numberEnv('PORT', 3000, 1, 65_535),
		dataDir,
		telemetryIntervalMs: numberEnv('TELEMETRY_INTERVAL_MS', 60_000, 15_000, 3_600_000),
		telemetryFlushMs: numberEnv('TELEMETRY_DB_FLUSH_MS', 60_000, 0, 3_600_000),
	};
}

export function getPublicConfig(): PublicConfig {
	const config = getRouterConfig();
	let routerHost = config.host;
	try {
		routerHost = new URL(config.host).host;
	} catch {
		// keep the raw value
	}

	return {
		mode: config.mode,
		routerHost,
		bindHost: config.bindHost,
		port: config.port,
		mock: config.mock,
		passwordConfigured: config.password.length > 0,
	};
}
