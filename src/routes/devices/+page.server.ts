import { fail } from '@sveltejs/kit';
import { REALTIME_TOPICS } from '../../lib/realtime/protocol';
import { defer } from '../../lib/server/defer';
import {
	loadAclState,
	setDeviceBlocked as applyDeviceBlocking,
} from '../../lib/server/features/firewall-extra';
import { lookupVendor } from '../../lib/server/oui';
import { publishState } from '../../lib/server/realtime/hub';
import { getRouterClient } from '../../lib/server/router/client';
import { toApiError } from '../../lib/server/router/errors';
import { isValidMac, normalizeMac } from '../../lib/server/router/protocol';
import { getTelemetryStore } from '../../lib/server/telemetry/store';
import type {
	ApiError,
	Device,
	DeviceMetadata,
	DevicePresenceChange,
	RouterMode,
	RouterSnapshot,
	StoredDevice,
} from '../../lib/types';
import type { Actions } from './$types';
import { formString } from '../../lib/server/form';
import { FIREWALL_TOPICS } from '../firewall/topics';

function buildDevices(
	snapshot: RouterSnapshot | null,
	metadata: DeviceMetadata[],
	getPresence: (mac: string) => DevicePresenceChange[],
): StoredDevice[] {
	const currentByMac = new Map<string, Device>();
	for (const device of snapshot?.devices ?? []) {
		const mac = normalizeMac(device.mac);
		if (!mac) continue;
		currentByMac.set(mac, { ...device, mac });
	}

	const metadataByMac = new Map<string, DeviceMetadata>();
	for (const meta of metadata) {
		const mac = normalizeMac(meta.mac);
		if (!mac) continue;
		metadataByMac.set(mac, meta);
	}

	const knownMacs = new Set([...currentByMac.keys(), ...metadataByMac.keys()]);
	const devices: StoredDevice[] = [];

	for (const mac of knownMacs) {
		const current = currentByMac.get(mac);
		const meta = metadataByMac.get(mac);
		const present = current !== undefined;
		const currentIp = current?.ip && current.ip !== '0.0.0.0' ? current.ip : undefined;

		devices.push({
			mac,
			alias: meta?.alias,
			group: meta?.group,
			firstSeen: meta?.firstSeen,
			lastSeen: meta?.lastSeen,
			lastIp: currentIp ?? meta?.lastIp,
			lastHostname: current?.hostname || meta?.lastHostname,
			lastConnection: current?.connection ?? meta?.lastConnection,
			online: present,
			trafficUsage: current?.trafficUsage ?? meta?.trafficUsage,
			vendor: lookupVendor(mac),
			present,
			current,
			presence: getPresence(mac),
		});
	}

	return devices.sort((a, b) => {
		if (a.present !== b.present) return a.present ? -1 : 1;
		const aName = (a.alias || a.current?.hostname || a.lastHostname || a.mac).toLowerCase();
		const bName = (b.alias || b.current?.hostname || b.lastHostname || b.mac).toLowerCase();
		return aName.localeCompare(bName) || a.mac.localeCompare(b.mac);
	});
}

export const load = () => {
	const client = getRouterClient();
	const content = (async () => {
		const snapshotPromise = client.getSnapshotSafe();
		const metadataPromise = defer(() => getTelemetryStore().getDeviceMetadata());
		const presenceMapPromise = defer(() => getTelemetryStore().getDevicePresenceMap(20));
		const aclPromise = loadAclState();

		const [snapshotResult, metadata, presenceMap, acl] = await Promise.all([
			snapshotPromise,
			metadataPromise,
			presenceMapPromise,
			aclPromise,
		]);

		const snapshot = snapshotResult.ok ? snapshotResult.data : null;
		const error = snapshotResult.ok ? null : snapshotResult.error;
		const warnings: string[] = [];

		if (!snapshot) {
			warnings.push('Router data is unavailable; showing saved device history only.');
		}

		const devices = buildDevices(
			snapshot,
			metadata,
			(mac) => presenceMap.get(normalizeMac(mac)) ?? [],
		);
		const mode: RouterMode = snapshot?.mode ?? client.mode;

		return {
			snapshot,
			error,
			mode,
			devices,
			warnings,
			acl,
		};
	})();

	return { content };
};

export const actions: Actions = {
	updateDevice: async ({ request }) => {
		const form = await request.formData();
		const mac = normalizeMac(formString(form, 'mac'));

		if (!isValidMac(mac)) {
			const invalidMac: ApiError = {
				code: 'invalid',
				message: 'Invalid MAC address.',
				hint: 'Use a MAC address like AA:BB:CC:DD:EE:FF.',
			};
			return fail(400, { error: invalidMac, action: 'updateDevice' });
		}

		const alias = formString(form, 'alias');
		const group = formString(form, 'group');

		try {
			const store = getTelemetryStore();
			const saved = store.setDeviceMetadata(mac, { alias, group });
			const label = saved.alias || mac;
			store.addEvent({
				type: 'config',
				severity: 'info',
				title: `Device updated: ${label}`,
				detail: `Alias/group updated for ${mac}`,
			});

			const metadata = store.getDeviceMetadata();
			const presenceMap = store.getDevicePresenceMap(20);
			const snapshotResult = await getRouterClient().getSnapshotSafe();
			const snapshot = snapshotResult.ok ? snapshotResult.data : null;
			const next = buildDevices(
				snapshot,
				metadata,
				(deviceMac) => presenceMap.get(normalizeMac(deviceMac)) ?? [],
			);
			publishState(REALTIME_TOPICS.devicesList, next);

			return { success: `Device updated: ${label}`, action: 'updateDevice' };
		} catch (error) {
			return fail(500, { error: toApiError(error), action: 'updateDevice' });
		}
	},

	setDeviceBlocked: async ({ request }) => {
		const form = await request.formData();
		const mac = normalizeMac(formString(form, 'mac'));
		const name = formString(form, 'name');
		const blocked = formString(form, 'blocked') === '1';

		if (!isValidMac(mac)) {
			const invalidMac: ApiError = {
				code: 'invalid',
				message: 'Invalid MAC address.',
				hint: 'Use a MAC address like AA:BB:CC:DD:EE:FF.',
			};
			return fail(400, { error: invalidMac, action: 'setDeviceBlocked' });
		}

		try {
			await applyDeviceBlocking({ mac, blocked, name: name || undefined });
			const acl = await loadAclState();
			publishState(FIREWALL_TOPICS.acl, acl);
			const label = name || mac;
			return {
				success: blocked ? `Device blocked: ${label}` : `Device unblocked: ${label}`,
				action: 'setDeviceBlocked',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'setDeviceBlocked' });
		}
	},
};
