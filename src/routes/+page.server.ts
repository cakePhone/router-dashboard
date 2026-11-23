import { fail } from '@sveltejs/kit';
import { getRouterClient } from '../lib/server/router/client';
import { toApiError } from '../lib/server/router/errors';

export const load = async () => {
	const result = await getRouterClient().getSnapshotSafe();
	return result.ok
		? { snapshot: result.data, error: null }
		: { snapshot: null, error: result.error };
};

export const actions = {
	reboot: async () => {
		try {
			await getRouterClient().reboot();
			return { success: 'Reboot requested. The router will be back in about a minute.' };
		} catch (error) {
			return fail(500, { error: toApiError(error) });
		}
	},

	toggleWifi: async ({ request }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const enabled = form.get('enabled') === '1';

		try {
			await getRouterClient().setWifiEnabled(id, enabled);
			return { success: `Wi-Fi ${enabled ? 'enabled' : 'disabled'}.` };
		} catch (error) {
			return fail(400, { error: toApiError(error) });
		}
	},
};
