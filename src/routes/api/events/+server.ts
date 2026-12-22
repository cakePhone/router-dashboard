import { json } from '@sveltejs/kit';
import { getTelemetryStore } from '../../../lib/server/telemetry/store';

export const GET = async ({ url }: { url: URL }) => {
	const limitRaw = Number(url.searchParams.get('limit') ?? '100');
	const limit = Number.isFinite(limitRaw) ? Math.min(500, Math.max(1, limitRaw)) : 100;
	return json(
		{ events: getTelemetryStore().getEvents(limit) },
		{ headers: { 'Cache-Control': 'no-store' } },
	);
};
