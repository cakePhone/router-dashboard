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
import { publishState } from '../../lib/server/realtime/hub';
import type { FirewallExtraData } from '../../lib/components/firewall/types';
import type { Actions, PageServerLoad } from './$types';
import { FIREWALL_TOPICS } from './topics';

async function publishFirewallSlice<T>(
	topic: string,
	select: (extra: FirewallExtraData) => T,
): Promise<void> {
	const extra = await loadFirewallExtra();
	publishState(topic, select(extra));
}

export const load: PageServerLoad = () => {
	return {
		snapshot: getRouterClient().getSnapshotSafe(),
		extra: loadFirewallExtra(),
	};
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
			await publishFirewallSlice(FIREWALL_TOPICS.virtualServers, (extra) => extra.virtualServers);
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
			await publishFirewallSlice(FIREWALL_TOPICS.virtualServers, (extra) => extra.virtualServers);
			return { success: 'Port forwarding rule deleted.', action: 'vsDelete' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'vsDelete' });
		}
	},

	vsToggle: async ({ request }) => {
		const form = await request.formData();
		try {
			await toggleVirtualServer(formString(form, 'id'), checked(form, 'enabled'));
			await publishFirewallSlice(FIREWALL_TOPICS.virtualServers, (extra) => extra.virtualServers);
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
			await publishFirewallSlice(FIREWALL_TOPICS.portTriggers, (extra) => extra.portTriggers);
			return { success: 'Port triggering rule saved.', action: 'ptSave' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'ptSave' });
		}
	},

	ptDelete: async ({ request }) => {
		const form = await request.formData();
		try {
			await deletePortTrigger(formString(form, 'id'));
			await publishFirewallSlice(FIREWALL_TOPICS.portTriggers, (extra) => extra.portTriggers);
			return { success: 'Port triggering rule deleted.', action: 'ptDelete' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'ptDelete' });
		}
	},

	ptToggle: async ({ request }) => {
		const form = await request.formData();
		try {
			await togglePortTrigger(formString(form, 'id'), checked(form, 'enabled'));
			await publishFirewallSlice(FIREWALL_TOPICS.portTriggers, (extra) => extra.portTriggers);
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
			await publishFirewallSlice(FIREWALL_TOPICS.acl, (extra) => extra.acl);
			return { success: 'Access control rule saved.', action: 'aclSave' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'aclSave' });
		}
	},

	aclDelete: async ({ request }) => {
		const form = await request.formData();
		try {
			await deleteAclRule(formString(form, 'id'));
			await publishFirewallSlice(FIREWALL_TOPICS.acl, (extra) => extra.acl);
			return { success: 'Access control rule deleted.', action: 'aclDelete' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'aclDelete' });
		}
	},

	aclToggle: async ({ request }) => {
		const form = await request.formData();
		try {
			await toggleAclRule(formString(form, 'id'), checked(form, 'enabled'));
			await publishFirewallSlice(FIREWALL_TOPICS.acl, (extra) => extra.acl);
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
			await publishFirewallSlice(FIREWALL_TOPICS.acl, (extra) => extra.acl);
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
			await publishFirewallSlice(FIREWALL_TOPICS.parental, (extra) => extra.parental);
			return { success: 'Parental control rule saved.', action: 'parentalSave' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'parentalSave' });
		}
	},

	parentalDelete: async ({ request }) => {
		const form = await request.formData();
		try {
			await deleteParentalRule(formString(form, 'id'));
			await publishFirewallSlice(FIREWALL_TOPICS.parental, (extra) => extra.parental);
			return { success: 'Parental control rule deleted.', action: 'parentalDelete' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'parentalDelete' });
		}
	},

	parentalToggle: async ({ request }) => {
		const form = await request.formData();
		try {
			await toggleParentalRule(formString(form, 'id'), checked(form, 'enabled'));
			await publishFirewallSlice(FIREWALL_TOPICS.parental, (extra) => extra.parental);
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
			await publishFirewallSlice(FIREWALL_TOPICS.parental, (extra) => extra.parental);
			return { success: 'Parental control settings saved.', action: 'parentalSettings' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'parentalSettings' });
		}
	},

	parentalUrlMode: async ({ request }) => {
		const form = await request.formData();
		try {
			await saveParentalUrlMode(formString(form, 'mode'));
			await publishFirewallSlice(FIREWALL_TOPICS.parental, (extra) => extra.parental);
			return { success: 'URL filter mode saved.', action: 'parentalUrlMode' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'parentalUrlMode' });
		}
	},

	parentalUrls: async ({ request }) => {
		const form = await request.formData();
		try {
			await saveParentalUrls(formString(form, 'mode'), formString(form, 'urls'));
			await publishFirewallSlice(FIREWALL_TOPICS.parental, (extra) => extra.parental);
			return { success: 'URL filter list saved.', action: 'parentalUrls' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'parentalUrls' });
		}
	},
};
