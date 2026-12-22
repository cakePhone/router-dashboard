import { fail } from '@sveltejs/kit';
import {
	deleteAclRule,
	deleteParentalRule,
	deletePortTrigger,
	deleteVirtualServer,
	loadFirewallExtra,
	parseScheduleInput,
	saveAclRule,
	saveAclSettings,
	saveParentalRule,
	saveParentalSettings,
	saveParentalUrlMode,
	saveParentalUrls,
	savePortTrigger,
	saveVirtualServer,
	toggleAclRule,
	toggleParentalRule,
	togglePortTrigger,
	toggleVirtualServer,
} from '../../lib/server/features/firewall-extra';
import { checked, formString } from '../../lib/server/form';
import { getRouterClient } from '../../lib/server/router/client';
import { toApiError } from '../../lib/server/router/errors';
import { isCgnatAddress, isPrivateAddress, isValidIpv4 } from '../../lib/server/router/protocol';
import type { Actions, PageServerLoad } from './$types';
import type { RouterSnapshot } from '../../lib/types';

type WanClassification = 'cgnat' | 'private' | 'public' | 'none';

function classifyWan(ip: string | undefined): WanClassification {
	if (!ip || !isValidIpv4(ip)) return 'none';
	if (isCgnatAddress(ip)) return 'cgnat';
	if (isPrivateAddress(ip)) return 'private';
	return 'public';
}

function buildFacts(snapshot: RouterSnapshot) {
	const guestBands = snapshot.wifi.filter((band) => band.guest);
	const guestDevices = snapshot.devices.filter(
		(device) => device.connection === 'guest-2g' || device.connection === 'guest-5g',
	);
	const ipv6Enabled = snapshot.ipv6?.enabled ?? snapshot.wan.ipv6Enabled ?? null;

	return {
		wan: {
			ipv4: snapshot.wan.ipv4 ?? null,
			connected: snapshot.wan.connected,
			classification: classifyWan(snapshot.wan.ipv4),
		},
		guest: {
			reported: guestBands.length > 0,
			enabled: guestBands.some((band) => band.enabled),
			enabledCount: guestBands.filter((band) => band.enabled).length,
			total: guestBands.length,
			clients: guestDevices.length,
		},
		ipv6: {
			enabled: ipv6Enabled,
			connected: snapshot.ipv6?.connected ?? null,
			address: snapshot.ipv6?.address ?? snapshot.wan.ipv6 ?? null,
		},
	};
}

export const load: PageServerLoad = () => {
	const content = getRouterClient()
		.getSnapshotSafe()
		.then((result) => {
			const snapshot = result.ok ? result.data : null;
			return {
				snapshot,
				error: result.ok ? null : result.error,
				facts: snapshot ? buildFacts(snapshot) : null,
			};
		});

	const extra = loadFirewallExtra();

	return { content, extra };
};

export const actions: Actions = {
	vsSave: async ({ request }) => {
		const form = await request.formData();
		const id = formString(form, 'id');
		try {
			await saveVirtualServer({
				id: id || undefined,
				interfaceId: formString(form, 'interfaceId'),
				serviceName: formString(form, 'serviceName'),
				protocol: formString(form, 'protocol'),
				externalPort: formString(form, 'externalPort'),
				internalPort: formString(form, 'internalPort'),
				internalClient: formString(form, 'internalClient'),
				enabled: checked(form, 'enabled'),
			});
			return { success: 'Port forwarding rule saved.', action: 'vsSave' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'vsSave' });
		}
	},

	vsDelete: async ({ request }) => {
		const form = await request.formData();
		const id = formString(form, 'id');
		try {
			await deleteVirtualServer(id);
			return { success: 'Port forwarding rule deleted.', action: 'vsDelete' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'vsDelete' });
		}
	},

	vsToggle: async ({ request }) => {
		const form = await request.formData();
		try {
			await toggleVirtualServer(formString(form, 'id'), checked(form, 'enabled'));
			return { success: 'Port forwarding rule updated.', action: 'vsToggle' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'vsToggle' });
		}
	},

	ptSave: async ({ request }) => {
		const form = await request.formData();
		const id = formString(form, 'id');
		try {
			await savePortTrigger({
				id: id || undefined,
				interfaceId: formString(form, 'interfaceId'),
				applicationName: formString(form, 'applicationName'),
				triggerPort: formString(form, 'triggerPort'),
				triggerProtocol: formString(form, 'triggerProtocol'),
				openPort: formString(form, 'openPort'),
				openProtocol: formString(form, 'openProtocol'),
				enabled: checked(form, 'enabled'),
			});
			return { success: 'Port triggering rule saved.', action: 'ptSave' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'ptSave' });
		}
	},

	ptDelete: async ({ request }) => {
		const form = await request.formData();
		try {
			await deletePortTrigger(formString(form, 'id'));
			return { success: 'Port triggering rule deleted.', action: 'ptDelete' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'ptDelete' });
		}
	},

	ptToggle: async ({ request }) => {
		const form = await request.formData();
		try {
			await togglePortTrigger(formString(form, 'id'), checked(form, 'enabled'));
			return { success: 'Port triggering rule updated.', action: 'ptToggle' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'ptToggle' });
		}
	},

	aclSave: async ({ request }) => {
		const form = await request.formData();
		const originalId = formString(form, 'originalId');
		try {
			await saveAclRule({
				originalId: originalId || undefined,
				name: formString(form, 'name'),
				mac: formString(form, 'mac'),
				kind: formString(form, 'kind'),
				enabled: checked(form, 'enabled'),
			});
			return { success: 'Access control rule saved.', action: 'aclSave' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'aclSave' });
		}
	},

	aclDelete: async ({ request }) => {
		const form = await request.formData();
		try {
			await deleteAclRule(formString(form, 'id'));
			return { success: 'Access control rule deleted.', action: 'aclDelete' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'aclDelete' });
		}
	},

	aclToggle: async ({ request }) => {
		const form = await request.formData();
		try {
			await toggleAclRule(formString(form, 'id'), checked(form, 'enabled'));
			return { success: 'Access control rule updated.', action: 'aclToggle' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'aclToggle' });
		}
	},

	aclSettings: async ({ request }) => {
		const form = await request.formData();
		try {
			await saveAclSettings({
				enabled: checked(form, 'enabled'),
				mode: formString(form, 'mode'),
			});
			return { success: 'Access control settings saved.', action: 'aclSettings' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'aclSettings' });
		}
	},

	parentalSave: async ({ request }) => {
		const form = await request.formData();
		const originalId = formString(form, 'originalId');
		try {
			await saveParentalRule({
				originalId: originalId || undefined,
				name: formString(form, 'name'),
				description: formString(form, 'description'),
				mac: formString(form, 'mac'),
				enabled: checked(form, 'enabled'),
				schedule: parseScheduleInput(formString(form, 'schedule')),
			});
			return { success: 'Parental control rule saved.', action: 'parentalSave' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'parentalSave' });
		}
	},

	parentalDelete: async ({ request }) => {
		const form = await request.formData();
		try {
			await deleteParentalRule(formString(form, 'id'));
			return { success: 'Parental control rule deleted.', action: 'parentalDelete' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'parentalDelete' });
		}
	},

	parentalToggle: async ({ request }) => {
		const form = await request.formData();
		try {
			await toggleParentalRule(formString(form, 'id'), checked(form, 'enabled'));
			return { success: 'Parental control rule updated.', action: 'parentalToggle' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'parentalToggle' });
		}
	},

	parentalSettings: async ({ request }) => {
		const form = await request.formData();
		try {
			await saveParentalSettings({
				parentalEnabled: checked(form, 'parentalEnabled'),
				urlFilterEnabled: checked(form, 'urlFilterEnabled'),
			});
			return { success: 'Parental control settings saved.', action: 'parentalSettings' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'parentalSettings' });
		}
	},

	parentalUrlMode: async ({ request }) => {
		const form = await request.formData();
		try {
			await saveParentalUrlMode(formString(form, 'mode'));
			return { success: 'URL filter mode saved.', action: 'parentalUrlMode' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'parentalUrlMode' });
		}
	},

	parentalUrls: async ({ request }) => {
		const form = await request.formData();
		try {
			await saveParentalUrls(formString(form, 'mode'), formString(form, 'urls'));
			return { success: 'URL filter list saved.', action: 'parentalUrls' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'parentalUrls' });
		}
	},
};
