import { fail } from '@sveltejs/kit';
import { REALTIME_TOPICS } from '../../lib/realtime/protocol';
import { checked, formString } from '../../lib/server/form';
import {
	addVpnClientDevice,
	deleteVpnClient,
	deleteVpnClientDevice,
	generateOpenVpnCertificate,
	loadVpn,
	saveOpenVpnServer,
	saveVpnClient,
	setVpnClientDeviceEnabled,
	setVpnClientEnabled,
	setVpnClientEntryEnabled,
} from '../../lib/server/features/vpn';
import { publishState } from '../../lib/server/realtime/hub';
import { getRouterClient, type RouterClient } from '../../lib/server/router/client';
import { toApiError } from '../../lib/server/router/errors';
import { getTelemetryStore } from '../../lib/server/telemetry/store';
import type { Actions, PageServerLoad } from './$types';

const CERT_WATCH_INTERVAL_MS = 1_500;
const CERT_WATCH_MAX_ATTEMPTS = 40;

let certWatchTimer: ReturnType<typeof setTimeout> | null = null;
let certWatchToken = 0;

function stopCertWatch(): void {
	certWatchToken += 1;
	if (certWatchTimer !== null) {
		clearTimeout(certWatchTimer);
		certWatchTimer = null;
	}
}

function scheduleCertWatch(client: RouterClient): void {
	stopCertWatch();
	const token = certWatchToken;
	let attemptsLeft = CERT_WATCH_MAX_ATTEMPTS;

	function scheduleNext(): void {
		if (token !== certWatchToken || attemptsLeft <= 0) return;
		certWatchTimer = setTimeout(() => {
			certWatchTimer = null;
			void poll();
		}, CERT_WATCH_INTERVAL_MS);
		certWatchTimer.unref?.();
	}

	async function poll(): Promise<void> {
		if (token !== certWatchToken) return;
		attemptsLeft -= 1;
		try {
			const next = await loadVpn(client);
			if (token !== certWatchToken) return;
			publishState(REALTIME_TOPICS.vpnData, next);
			if (next.openVpnServer.certificateReady) return;
		} catch {
			// Transient router errors are retried on the next bounded tick.
		}
		scheduleNext();
	}

	scheduleNext();
}

function done(client: { mode: string }, message: string): string {
	return client.mode === 'mock' ? `${message} (demo)` : message;
}

export const load: PageServerLoad = () => {
	const client = getRouterClient();
	return {
		vpn: loadVpn(client).then(
			(data) => ({ data, error: null }),
			(error) => ({ data: null, error: toApiError(error) }),
		),
	};
};

export const actions: Actions = {
	saveOpenVpn: async ({ request }) => {
		const form = await request.formData();
		const client = getRouterClient();
		try {
			await saveOpenVpnServer(client, {
				enabled: checked(form, 'enabled'),
				proto: formString(form, 'proto'),
				port: formString(form, 'port').trim(),
				subnetAddress: formString(form, 'subnetAddress').trim(),
				subnetMask: formString(form, 'subnetMask').trim(),
				access: formString(form, 'access'),
			});
			getTelemetryStore().addEvent({
				type: 'config',
				severity: 'info',
				title: 'OpenVPN server settings updated',
				detail: checked(form, 'enabled') ? 'OpenVPN server enabled.' : 'OpenVPN server disabled.',
			});
			const next = await loadVpn(client);
			publishState(REALTIME_TOPICS.vpnData, next);
			return {
				success: done(client, 'OpenVPN server settings saved.'),
				action: 'saveOpenVpn',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'saveOpenVpn' });
		}
	},

	generateCertificate: async () => {
		const client = getRouterClient();
		try {
			const result = await generateOpenVpnCertificate(client);
			getTelemetryStore().addEvent({
				type: 'config',
				severity: 'info',
				title: 'OpenVPN certificate generation requested',
				detail: result.generating ? 'Certificate generation in progress.' : 'Certificate ready.',
			});
			const next = await loadVpn(client);
			publishState(REALTIME_TOPICS.vpnData, next);
			if (result.generating || !next.openVpnServer.certificateReady) {
				scheduleCertWatch(client);
			}
			const message = result.generating
				? 'Certificate generation is still in progress. The status will update automatically.'
				: result.ready
					? 'OpenVPN certificate generated.'
					: 'Certificate generation requested. The status will update automatically.';
			return { success: done(client, message), action: 'generateCertificate' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'generateCertificate' });
		}
	},

	toggleVpnClient: async ({ request }) => {
		const form = await request.formData();
		const client = getRouterClient();
		const enabled = formString(form, 'enabled') === '1';
		try {
			await setVpnClientEnabled(client, enabled);
			getTelemetryStore().addEvent({
				type: 'config',
				severity: 'info',
				title: `VPN client ${enabled ? 'enabled' : 'disabled'}`,
				detail: 'Master VPN client switch changed.',
			});
			const next = await loadVpn(client);
			publishState(REALTIME_TOPICS.vpnData, next);
			return {
				success: done(client, `VPN client ${enabled ? 'enabled' : 'disabled'}.`),
				action: 'toggleVpnClient',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'toggleVpnClient' });
		}
	},

	saveClient: async ({ request }) => {
		const form = await request.formData();
		const client = getRouterClient();
		const mode = formString(form, 'mode') === 'edit' ? 'edit' : 'add';
		const type = formString(form, 'type');
		try {
			const saved = await saveVpnClient(client, {
				mode,
				type,
				stack: formString(form, 'stack'),
				description: formString(form, 'description'),
				enabled: checked(form, 'enabled'),
				killSwitch: checked(form, 'killSwitch'),
				username: formString(form, 'username'),
				password: formString(form, 'password'),
				server: formString(form, 'server'),
				encryption: formString(form, 'encryption'),
			});
			getTelemetryStore().addEvent({
				type: 'config',
				severity: 'info',
				title: `VPN ${saved.type.toUpperCase()} profile ${mode === 'add' ? 'added' : 'updated'}`,
				detail: saved.description,
			});
			const next = await loadVpn(client);
			publishState(REALTIME_TOPICS.vpnData, next);
			return {
				success: done(client, mode === 'add' ? 'VPN profile added.' : 'VPN profile updated.'),
				action: 'saveClient',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'saveClient' });
		}
	},

	toggleEntry: async ({ request }) => {
		const form = await request.formData();
		const client = getRouterClient();
		const enabled = formString(form, 'enabled') === '1';
		try {
			await setVpnClientEntryEnabled(
				client,
				formString(form, 'type'),
				formString(form, 'stack').trim(),
				enabled,
			);
			const next = await loadVpn(client);
			publishState(REALTIME_TOPICS.vpnData, next);
			return {
				success: done(client, `VPN profile ${enabled ? 'enabled' : 'disabled'}.`),
				action: 'toggleEntry',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'toggleEntry' });
		}
	},

	deleteClient: async ({ request }) => {
		const form = await request.formData();
		const client = getRouterClient();
		try {
			const removed = await deleteVpnClient(
				client,
				formString(form, 'type'),
				formString(form, 'stack').trim(),
			);
			getTelemetryStore().addEvent({
				type: 'config',
				severity: 'info',
				title: 'VPN profile deleted',
				detail: removed.description,
			});
			const next = await loadVpn(client);
			publishState(REALTIME_TOPICS.vpnData, next);
			return {
				success: done(client, `VPN profile "${removed.description}" deleted.`),
				action: 'deleteClient',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'deleteClient' });
		}
	},

	addDevice: async ({ request }) => {
		const form = await request.formData();
		const client = getRouterClient();
		try {
			const added = await addVpnClientDevice(
				client,
				formString(form, 'mac').trim(),
				checked(form, 'enabled'),
			);
			const next = await loadVpn(client);
			publishState(REALTIME_TOPICS.vpnData, next);
			return {
				success: done(client, `Device ${added.mac} added to VPN access list.`),
				action: 'addDevice',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'addDevice' });
		}
	},

	toggleDevice: async ({ request }) => {
		const form = await request.formData();
		const client = getRouterClient();
		const enabled = formString(form, 'enabled') === '1';
		try {
			await setVpnClientDeviceEnabled(client, formString(form, 'stack').trim(), enabled);
			const next = await loadVpn(client);
			publishState(REALTIME_TOPICS.vpnData, next);
			return {
				success: done(client, `VPN device access ${enabled ? 'enabled' : 'disabled'}.`),
				action: 'toggleDevice',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'toggleDevice' });
		}
	},

	deleteDevice: async ({ request }) => {
		const form = await request.formData();
		const client = getRouterClient();
		try {
			await deleteVpnClientDevice(client, formString(form, 'stack').trim());
			const next = await loadVpn(client);
			publishState(REALTIME_TOPICS.vpnData, next);
			return {
				success: done(client, 'VPN device removed from access list.'),
				action: 'deleteDevice',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'deleteDevice' });
		}
	},
};
