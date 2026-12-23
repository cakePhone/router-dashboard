import { fail } from '@sveltejs/kit';
import { checked, formString } from '../../lib/server/form';
import { getRouterClient } from '../../lib/server/router/client';
import { toApiError } from '../../lib/server/router/errors';
import { getTelemetryStore } from '../../lib/server/telemetry/store';
import { publishState } from '../../lib/server/realtime/hub';
import { REALTIME_TOPICS } from '../../lib/realtime/protocol';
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
			const client = getRouterClient();
			await client.setWifiConfiguration({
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
			const wifiConfig = await client.getWifiConfiguration();
			publishState(REALTIME_TOPICS.settingsWifi, wifiConfig);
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
			const client = getRouterClient();
			await client.setDhcpConfiguration({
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
			const dhcpConfig = await client.getDhcpConfiguration();
			publishState(REALTIME_TOPICS.settingsDhcp, dhcpConfig);
			return { success: 'DHCP settings saved.', action: 'dhcpConfig' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'dhcpConfig' });
		}
	},

	lteSettings: async ({ request }) => {
		const form = await request.formData();
		try {
			const client = getRouterClient();
			await client.setLteSettings({
				mobileData: checked(form, 'mobileData'),
				roaming: checked(form, 'roaming'),
			});
			const lteSettings = await client.getLteSettings();
			publishState(REALTIME_TOPICS.settingsLte, lteSettings);
			return { success: 'Mobile network settings saved.', action: 'lteSettings' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'lteSettings' });
		}
	},

	firewallSettings: async ({ request }) => {
		const form = await request.formData();
		const dmzIp = formString(form, 'dmzIp').trim();
		try {
			const client = getRouterClient();
			await client.setFirewallSettings({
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
			const firewallSettings = await client.getFirewallSettings();
			publishState(REALTIME_TOPICS.settingsFirewall, firewallSettings);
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

		if (mock) {
			const [wifiConfig, dhcpConfig, lteSettings, firewallSettings] = await Promise.all([
				client.getWifiConfiguration(),
				client.getDhcpConfiguration(),
				client.getLteSettings(),
				client.getFirewallSettings(),
			]);
			publishState(REALTIME_TOPICS.settingsWifi, wifiConfig);
			publishState(REALTIME_TOPICS.settingsDhcp, dhcpConfig);
			publishState(REALTIME_TOPICS.settingsLte, lteSettings);
			publishState(REALTIME_TOPICS.settingsFirewall, firewallSettings);
		}

		return {
			success: mock
				? 'Demo data reset.'
				: 'Router session reset. The next request will log in again.',
			action: 'resetSession',
		};
	},
};
