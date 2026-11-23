import { json } from '@sveltejs/kit';
import { getRouterClient } from '../../../lib/server/router/client';

export const GET = async () => {
	const result = await getRouterClient().getSnapshotSafe();
	return json(result, {
		status: result.ok ? 200 : 503,
		headers: { 'Cache-Control': 'no-store' },
	});
};
