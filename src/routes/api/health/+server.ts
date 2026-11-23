import { json } from '@sveltejs/kit';
import { getRouterClient } from '../../../lib/server/router/client';

export const GET = async () => {
	const client = getRouterClient();
	const started = performance.now();
	const result = await client.getSnapshotSafe();
	const latencyMs = Math.round(performance.now() - started);

	return json(
		{
			ok: result.ok,
			mode: client.mode,
			latencyMs,
			error: result.ok ? null : result.error,
			firmware: result.ok ? result.data.firmware : null,
			fetchedAt: result.ok ? result.data.fetchedAt : null,
		},
		{ headers: { 'Cache-Control': 'no-store' } },
	);
};
