import { getPublicConfig } from '../lib/server/config';

export const load = () => {
	return { app: getPublicConfig() };
};
