import { getPublicConfig } from '../lib/server/config';
import { getCachedDailyBackground, getDailyBackground } from '../lib/server/unsplash';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = () => {
	// Refresh today's photo after the response; the layout only reads cached disk
	// state so a slow Unsplash request can never hold up page rendering.
	void getDailyBackground().catch((error) => {
		console.warn(
			'[unsplash] background refresh failed',
			error instanceof Error ? error.message : error,
		);
	});

	return {
		app: getPublicConfig(),
		background: getCachedDailyBackground(),
	};
};
