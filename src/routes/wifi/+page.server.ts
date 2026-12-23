import { fail } from '@sveltejs/kit';
import { REALTIME_TOPICS } from '../../lib/realtime/protocol';
import { getRouterClient } from '../../lib/server/router/client';
import { toApiError } from '../../lib/server/router/errors';
import { publishState } from '../../lib/server/realtime/hub';
import { getTelemetryStore } from '../../lib/server/telemetry/store';
import {
	addWirelessSchedule,
	deleteWirelessSchedule,
	loadWifiExtra,
	saveAdvancedSettings,
	saveGuestAccessSettings,
	saveRadioSettings,
	setWirelessScheduleEnabled,
	setWpsEnabled,
	updateWirelessSchedule,
	type ScheduleDay,
} from '../../lib/server/features/wifi-extra';
import type { Actions } from './$types';
import { checked, formString } from '../../lib/server/form';
import { WIFI_TOPICS } from './topics';

export const load = () => {
	const client = getRouterClient();
	return {
		snapshot: client.getSnapshotSafe(),
		extra: loadWifiExtra(client),
	};
};

export const actions: Actions = {
	toggleWifi: async ({ request }) => {
		const form = await request.formData();
		const id = formString(form, 'id');
		const enabled = form.get('enabled') === '1';

		try {
			const client = getRouterClient();
			await client.setWifiEnabled(id, enabled);
			getTelemetryStore().addEvent({
				type: 'wifi',
				severity: 'info',
				title: `Wi-Fi radio ${enabled ? 'enabled' : 'disabled'}`,
				detail: id,
			});
			const snapshot = await client.getSnapshotSafe();
			publishState(REALTIME_TOPICS.snapshot, snapshot);
			return {
				success: `${id.startsWith('guest') ? 'Guest' : 'Host'} Wi-Fi ${enabled ? 'enabled' : 'disabled'}.`,
				action: 'toggleWifi',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'toggleWifi' });
		}
	},

	toggleWps: async ({ request }) => {
		const form = await request.formData();
		const enabled = form.get('enabled') === '1';

		try {
			await setWpsEnabled(getRouterClient(), enabled);
			getTelemetryStore().addEvent({
				type: 'wifi',
				severity: 'info',
				title: `WPS ${enabled ? 'enabled' : 'disabled'}`,
				detail: enabled
					? 'Wi-Fi Protected Setup enabled; SSID broadcast is required.'
					: 'Wi-Fi Protected Setup disabled.',
			});
			const next = await loadWifiExtra(getRouterClient());
			publishState(WIFI_TOPICS.wps, next.wps);
			return {
				success: `WPS ${enabled ? 'enabled' : 'disabled'}.`,
				action: 'toggleWps',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'toggleWps' });
		}
	},

	saveAdvanced: async ({ request }) => {
		const form = await request.formData();
		const input = {
			beaconInterval: Number(formString(form, 'beaconInterval').trim()),
			rtsThreshold: Number(formString(form, 'rtsThreshold').trim()),
			fragmentThreshold: Number(formString(form, 'fragmentThreshold').trim()),
			dtimInterval: Number(formString(form, 'dtimInterval').trim()),
			groupKeyUpdateInterval: Number(formString(form, 'groupKeyUpdateInterval').trim()),
			wmm: checked(form, 'wmm'),
			shortGi: checked(form, 'shortGi'),
			isolateClients: checked(form, 'isolateClients'),
		};

		try {
			await saveAdvancedSettings(getRouterClient(), input);
			getTelemetryStore().addEvent({
				type: 'wifi',
				severity: 'info',
				title: 'Advanced Wi-Fi settings updated',
				detail: `Beacon ${input.beaconInterval} ms, DTIM ${input.dtimInterval}, WMM ${input.wmm ? 'on' : 'off'}, AP isolation ${input.isolateClients ? 'on' : 'off'}.`,
			});
			const next = await loadWifiExtra(getRouterClient());
			publishState(WIFI_TOPICS.advanced, next.advanced);
			return { success: 'Advanced Wi-Fi settings saved.', action: 'saveAdvanced' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'saveAdvanced' });
		}
	},

	saveRadio: async ({ request }) => {
		const form = await request.formData();
		const input = {
			standard: formString(form, 'standard'),
			bandwidth: formString(form, 'bandwidth'),
			transmitPower: formString(form, 'transmitPower'),
			security: formString(form, 'security'),
			encryption: formString(form, 'encryption'),
			password: formString(form, 'password'),
		};

		try {
			await saveRadioSettings(getRouterClient(), input);
			getTelemetryStore().addEvent({
				type: 'wifi',
				severity: 'warn',
				title: 'Host Wi-Fi radio settings updated',
				detail: `Mode ${input.standard}, width ${input.bandwidth}, TX power ${input.transmitPower}%. Clients may reconnect.`,
			});
			const next = await loadWifiExtra(getRouterClient());
			publishState(WIFI_TOPICS.radio, next.radio);
			return {
				success: 'Host Wi-Fi radio settings saved. Clients may need to reconnect.',
				action: 'saveRadio',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'saveRadio' });
		}
	},

	saveGuestAccess: async ({ request }) => {
		const form = await request.formData();
		const input = {
			lanAccess: checked(form, 'lanAccess'),
			usbAccess: checked(form, 'usbAccess'),
			eachOtherAccess: checked(form, 'eachOtherAccess'),
		};

		try {
			await saveGuestAccessSettings(getRouterClient(), input);
			getTelemetryStore().addEvent({
				type: 'wifi',
				severity: 'info',
				title: 'Guest network access updated',
				detail: `LAN access ${input.lanAccess ? 'on' : 'off'}, USB sharing ${input.usbAccess ? 'on' : 'off'}, clients ${input.eachOtherAccess ? 'can' : 'cannot'} see each other.`,
			});
			const next = await loadWifiExtra(getRouterClient());
			publishState(WIFI_TOPICS.guestAccess, next.guestAccess);
			return { success: 'Guest network access saved.', action: 'saveGuestAccess' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'saveGuestAccess' });
		}
	},

	toggleSchedule: async ({ request }) => {
		const form = await request.formData();
		const enabled = form.get('enabled') === '1';

		try {
			await setWirelessScheduleEnabled(getRouterClient(), enabled);
			getTelemetryStore().addEvent({
				type: 'wifi',
				severity: 'info',
				title: `Wireless schedule ${enabled ? 'enabled' : 'disabled'}`,
				detail: enabled
					? 'Wireless radios follow the configured off schedule.'
					: 'Wireless schedule ignored.',
			});
			const next = await loadWifiExtra(getRouterClient());
			publishState(WIFI_TOPICS.schedule, next.schedule);
			return {
				success: `Wireless schedule ${enabled ? 'enabled' : 'disabled'}.`,
				action: 'toggleSchedule',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'toggleSchedule' });
		}
	},

	saveSchedule: async ({ request }) => {
		const form = await request.formData();
		const stack = formString(form, 'stack').trim();
		const days = form
			.getAll('days')
			.filter((value): value is string => typeof value === 'string') as ScheduleDay[];
		const input = {
			stack: stack || undefined,
			start: Number(formString(form, 'start').trim()),
			end: Number(formString(form, 'end').trim()),
			everyday: checked(form, 'everyday'),
			days,
		};

		try {
			const client = getRouterClient();
			if (stack) await updateWirelessSchedule(client, input);
			else await addWirelessSchedule(client, input);
			getTelemetryStore().addEvent({
				type: 'wifi',
				severity: 'info',
				title: stack ? 'Wireless schedule updated' : 'Wireless schedule added',
				detail: `Wireless off ${input.everyday ? 'every day' : input.days.join(', ')} from ${formString(form, 'start')}–${formString(form, 'end')}.`,
			});
			const next = await loadWifiExtra(client);
			publishState(WIFI_TOPICS.schedule, next.schedule);
			return {
				success: stack ? 'Wireless schedule updated.' : 'Wireless schedule added.',
				action: 'saveSchedule',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'saveSchedule' });
		}
	},

	deleteSchedule: async ({ request }) => {
		const form = await request.formData();
		const stack = formString(form, 'stack');

		try {
			await deleteWirelessSchedule(getRouterClient(), stack);
			getTelemetryStore().addEvent({
				type: 'wifi',
				severity: 'info',
				title: 'Wireless schedule deleted',
				detail: 'A wireless off schedule entry was removed.',
			});
			const next = await loadWifiExtra(getRouterClient());
			publishState(WIFI_TOPICS.schedule, next.schedule);
			return { success: 'Wireless schedule deleted.', action: 'deleteSchedule' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'deleteSchedule' });
		}
	},
};
