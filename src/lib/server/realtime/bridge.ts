import { REALTIME_TOPICS } from '../../realtime/protocol';
import { getTelemetryStore, type TelemetryStore } from '../telemetry/store';
import { publishEvent, publishState } from './hub';

export interface TelemetryBridgeState {
	unsubscribe: () => void;
}

const BRIDGE_KEY = Symbol.for('router-dashboard.realtime-telemetry-bridge');

type GlobalWithBridge = typeof globalThis & { [BRIDGE_KEY]?: TelemetryBridgeState };

/**
 * Forwards telemetry store mutations into realtime topics. The collector,
 * form actions and diagnostics all write through TelemetryStore, so every
 * open browser receives those updates without extra action wiring.
 */
export function attachTelemetryBridge(store: TelemetryStore): () => void {
	return store.subscribeChanges((change) => {
		switch (change.type) {
			case 'sample':
				publishEvent(REALTIME_TOPICS.signalSample, change.signal);
				publishEvent(REALTIME_TOPICS.trafficSample, change.sample);
				break;
			case 'event':
				publishEvent(REALTIME_TOPICS.telemetryEvent, change.event);
				break;
			case 'thresholds':
				publishState(REALTIME_TOPICS.telemetryThresholds, change.thresholds);
				break;
			case 'alerts':
				publishState(REALTIME_TOPICS.telemetryAlerts, store.getAlerts());
				break;
			case 'device':
				publishEvent(REALTIME_TOPICS.telemetryDevice, change.metadata);
				break;
		}
	});
}

export function ensureRealtimeBridge(): void {
	const globalState = globalThis as GlobalWithBridge;
	if (globalState[BRIDGE_KEY]) return;
	const store = getTelemetryStore();
	globalState[BRIDGE_KEY] = { unsubscribe: attachTelemetryBridge(store) };
}

export function resetRealtimeBridge(): void {
	const globalState = globalThis as GlobalWithBridge;
	const existing = globalState[BRIDGE_KEY];
	if (existing) existing.unsubscribe();
	globalState[BRIDGE_KEY] = undefined;
}
