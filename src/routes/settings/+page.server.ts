import { fail } from '@sveltejs/kit';
import { checked, formString } from '../../lib/server/form';
import { getRouterClient } from '../../lib/server/router/client';
import { toApiError } from '../../lib/server/router/errors';
import { getTelemetryStore } from '../../lib/server/telemetry/store';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	const client = getRouterClient();

	return {
		snapshot: client.getSnapshotSafe(),
		wifiConfig: client.getWifiConfiguration(),
		dhcpConfig: client.getDhcpConfiguration(),
		lteSettings: client.getLteSettings(),
		firewallSettings: client.getFirewallSettings(),
		cloudStatus: client.getCloudStatus(),
	};
};

export const actions: Actions = {
	wifiConfig: async ({ request }) => {
		const form = await request.formData();
		const kind = formString(form, 'kind') === 'guest' ? 'guest' : 'host';
		const ssid = formString(form, 'ssid');
		const password = formString(form, 'password');
		const autoChannel = checked(form, 'autoChannel');
		const channelRaw = formString(form, 'channel').trim();
		const channel = Number(channelRaw);

		try {
			await getRouterClient().setWifiConfiguration({
				kind,
				enabled: checked(form, 'enabled'),
				ssid,
				password: password || undefined,
				hideSsid: checked(form, 'hideSsid'),
				autoChannel,
				channel: autoChannel || channelRaw === '' ? undefined : channel,
			});
			getTelemetryStore().addEvent({
				type: 'wifi',
				severity: 'info',
				title: `${kind === 'guest' ? 'Guest' : 'Host'} Wi-Fi configuration updated`,
				detail: `SSID ${ssid}`,
			});
			return {
				success: `${kind === 'guest' ? 'Guest' : 'Host'} Wi-Fi updated.`,
				action: `wifi-${kind}`,
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: `wifi-${kind}` });
		}
	},

	dhcpConfig: async ({ request }) => {
		const form = await request.formData();
		const dns1 = formString(form, 'dns1').trim();
		const dns2 = formString(form, 'dns2').trim();
		const leaseRaw = Number(formString(form, 'leaseMinutes').trim());

		try {
			await getRouterClient().setDhcpConfiguration({
				enabled: checked(form, 'enabled'),
				minAddress: formString(form, 'minAddress').trim(),
				maxAddress: formString(form, 'maxAddress').trim(),
				leaseMinutes: leaseRaw,
				gateway: formString(form, 'gateway').trim(),
				dnsServers: [dns1, dns2].filter((value) => value !== ''),
				domainName: formString(form, 'domainName').trim(),
			});
			getTelemetryStore().addEvent({
				type: 'config',
				severity: 'info',
				title: 'DHCP settings updated',
				detail: 'LAN DHCP server settings changed from Settings.',
			});
			return { success: 'DHCP settings saved.', action: 'dhcpConfig' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'dhcpConfig' });
		}
	},

	lteSettings: async ({ request }) => {
		const form = await request.formData();
		try {
			await getRouterClient().setLteSettings({
				mobileData: checked(form, 'mobileData'),
				roaming: checked(form, 'roaming'),
			});
			return { success: 'Mobile network settings saved.', action: 'lteSettings' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'lteSettings' });
		}
	},

	firewallSettings: async ({ request }) => {
		const form = await request.formData();
		const dmzIp = formString(form, 'dmzIp').trim();
		try {
			await getRouterClient().setFirewallSettings({
				dmzEnabled: checked(form, 'dmzEnabled'),
				dmzIp,
				upnpEnabled: checked(form, 'upnpEnabled'),
			});
			getTelemetryStore().addEvent({
				type: 'config',
				severity: 'warn',
				title: 'Firewall/NAT settings updated',
				detail: `UPnP ${checked(form, 'upnpEnabled') ? 'enabled' : 'disabled'}; DMZ ${
					checked(form, 'dmzEnabled') ? `enabled for ${dmzIp}` : 'disabled'
				}.`,
			});
			return { success: 'Firewall/NAT settings saved.', action: 'firewallSettings' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'firewallSettings' });
		}
	},

	resetSession: async () => {
		const client = getRouterClient();
		const mock = client.mode === 'mock';
		client.resetSession();
		getTelemetryStore().addEvent({
			type: 'config',
			severity: 'info',
			title: mock ? 'Demo data reset' : 'Router session reset',
			detail: mock
				? 'Demo data reset to defaults.'
				: 'The next request starts a fresh router session.',
		});

		return {
			success: mock
				? 'Demo data reset.'
				: 'Router session reset. The next request will log in again.',
			action: 'resetSession',
		};
	},
};
