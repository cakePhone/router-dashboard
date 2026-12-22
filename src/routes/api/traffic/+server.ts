import { json } from '@sveltejs/kit';
import { getTelemetryStore } from '../../../lib/server/telemetry/store';

export const GET = async ({ url }: { url: URL }) => {
	const store = getTelemetryStore();
	const hoursRaw = Number(url.searchParams.get('hours') ?? '24');
	const hours = Number.isFinite(hoursRaw) ? Math.min(24 * 365, Math.max(1, hoursRaw)) : 24;
	const seriesOnly = url.searchParams.get('seriesOnly') === '1';

	if (seriesOnly) {
		return json(
			{ series: store.getTrafficSeries(hours) },
			{ headers: { 'Cache-Control': 'no-store' } },
		);
	}

	const summary = store.getSummary();
	const samples = store.getSamples(Math.min(168, hours));
	const series = hours === 24 ? summary.hourly : store.getTrafficSeries(hours);

	return json({ summary, samples, series }, { headers: { 'Cache-Control': 'no-store' } });
};
