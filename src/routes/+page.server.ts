import { getRouterClient } from '../lib/server/router/client';
import { getTelemetryStore } from '../lib/server/telemetry/store';
import type { PageServerLoad } from './$types';

// Seed the overview speed sparklines with samples no older than 30 seconds.
const SPEED_HISTORY_HOURS = 30 / 3600;

export const load: PageServerLoad = () => {
	return {
		snapshot: getRouterClient().getSnapshotSafe(),
		speedSamples: getTelemetryStore().getSamples(SPEED_HISTORY_HOURS),
	};
};
