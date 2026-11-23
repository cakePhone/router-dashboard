import { fail } from '@sveltejs/kit';
import { getRouterClient } from '../../lib/server/router/client';
import { toApiError } from '../../lib/server/router/errors';

export const load = async () => {
	const client = getRouterClient();
	const snapshot = await client.getSnapshotSafe();

	const [ipv4, leases] = await Promise.allSettled([client.getIpv4Status(), client.getDhcpLeases()]);

	const warnings: string[] = [];
	if (ipv4.status === 'rejected') warnings.push('WAN and LAN details are unavailable.');
	if (leases.status === 'rejected') warnings.push('DHCP leases are unavailable.');

	return {
		snapshot: snapshot.ok ? snapshot.data : null,
		error: snapshot.ok ? null : snapshot.error,
		ipv4: ipv4.status === 'fulfilled' ? ipv4.value : null,
		leases: leases.status === 'fulfilled' ? leases.value : [],
		warnings,
	};
};

export const actions = {
	toggleWifi: async ({ request }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const enabled = form.get('enabled') === '1';

		try {
			await getRouterClient().setWifiEnabled(id, enabled);
			return { success: `Wi-Fi ${enabled ? 'enabled' : 'disabled'}.`, action: 'toggleWifi' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'toggleWifi' });
		}
	},
};
