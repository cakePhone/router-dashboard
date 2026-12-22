import type { Result, RouterSnapshot } from '../../types';
import { getRouterConfig } from '../config';
import { getRouterClient, type RouterClient } from '../router/client';
import { getTelemetryStore, type TelemetryStore } from './store';

export interface CollectorState {
	lastOk: boolean | null;
	timer: ReturnType<typeof setInterval> | null;
	started: boolean;
}

const STATE_KEY = Symbol.for('router-dashboard.telemetry-collector');

type GlobalWithCollector = typeof globalThis & { [STATE_KEY]?: CollectorState };

function getState(): CollectorState {
	const globalState = globalThis as GlobalWithCollector;
	if (!globalState[STATE_KEY]) {
		globalState[STATE_KEY] = { lastOk: null, timer: null, started: false };
	}
	return globalState[STATE_KEY];
}

export interface TelemetryClient {
	mode: RouterClient['mode'];
	getSnapshotSafe(): Promise<Result<RouterSnapshot>>;
}

/**
 * Runs one collection cycle. Exported separately so tests and diagnostic
 * actions can trigger a sample without waiting for the timer.
 */
export async function collectOnce(
	client: TelemetryClient = getRouterClient(),
	store: TelemetryStore = getTelemetryStore(),
	state: CollectorState = getState(),
): Promise<boolean> {
	try {
		const result = await client.getSnapshotSafe();
		if (result.ok) {
			store.recordSnapshot(result.data);
			if (state.lastOk === false) {
				store.addEvent({
					type: 'connection',
					severity: 'info',
					title: 'Router polling recovered',
					detail: 'The router is responding again.',
				});
			}
			state.lastOk = true;
			return true;
		}

		if (state.lastOk !== false) {
			store.recordCollectionFailure(
				result.error.hint ? `${result.error.message} ${result.error.hint}` : result.error.message,
			);
		}
		state.lastOk = false;
		return false;
	} catch (error) {
		if (state.lastOk !== false) {
			store.recordCollectionFailure(
				error instanceof Error ? error.message : 'Unexpected collection error.',
			);
		}
		state.lastOk = false;
		return false;
	}
}

export function startTelemetryCollector(): void {
	const state = getState();
	if (state.timer) return;

	const config = getRouterConfig();
	const client = getRouterClient();
	const store = getTelemetryStore();
	if (client.mode === 'mock') store.seedDemoHistory();

	const tick = () => {
		void collectOnce(client, store, state);
	};

	state.timer = setInterval(tick, config.telemetryIntervalMs);
	state.timer.unref?.();
	state.started = true;
	tick();
}

export function ensureTelemetryCollector(): void {
	const state = getState();
	if (!state.started) startTelemetryCollector();
}

export function stopTelemetryCollector(): void {
	const state = getState();
	if (state.timer) {
		clearInterval(state.timer);
		state.timer = null;
	}
	state.started = false;
}

export function resetCollectorState(): void {
	stopTelemetryCollector();
	const state = getState();
	state.lastOk = null;
}
