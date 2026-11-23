import { getPublicConfig } from '../lib/server/config';
import { getDailyBackground } from '../lib/server/unsplash';

export const load = async ({ fetch }) => {
	return {
		app: getPublicConfig(),
		background: await getDailyBackground(fetch),
	};
};
