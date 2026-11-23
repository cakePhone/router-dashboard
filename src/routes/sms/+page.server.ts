import { fail } from '@sveltejs/kit';
import { getRouterClient } from '../../lib/server/router/client';
import { toApiError } from '../../lib/server/router/errors';

export const load = async () => {
	const client = getRouterClient();
	const [messages, snapshot] = await Promise.allSettled([
		client.getSms(),
		client.getSnapshotSafe(),
	]);

	return {
		messages: messages.status === 'fulfilled' ? messages.value : [],
		error: messages.status === 'rejected' ? toApiError(messages.reason) : null,
		snapshot: snapshot.status === 'fulfilled' && snapshot.value.ok ? snapshot.value.data : null,
	};
};

export const actions = {
	send: async ({ request }) => {
		const form = await request.formData();
		const phone = String(form.get('phone') ?? '').trim();
		const message = String(form.get('message') ?? '');

		try {
			await getRouterClient().sendSms(phone, message);
			return { success: 'Message sent.', action: 'send' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'send' });
		}
	},

	markRead: async ({ request }) => {
		const form = await request.formData();
		const id = Number(form.get('id'));

		if (!Number.isInteger(id) || id < 1) {
			return fail(400, {
				error: { code: 'unsupported', message: 'Invalid message id.' },
				action: 'markRead',
			});
		}

		try {
			await getRouterClient().markSmsRead(id);
			return { success: 'Message marked as read.', action: 'markRead' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'markRead' });
		}
	},

	delete: async ({ request }) => {
		const form = await request.formData();
		const id = Number(form.get('id'));

		if (!Number.isInteger(id) || id < 1) {
			return fail(400, {
				error: { code: 'unsupported', message: 'Invalid message id.' },
				action: 'delete',
			});
		}

		try {
			await getRouterClient().deleteSms(id);
			return { success: 'Message deleted.', action: 'delete' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'delete' });
		}
	},

	ussd: async ({ request }) => {
		const form = await request.formData();
		const command = String(form.get('command') ?? '').trim();

		try {
			const response = await getRouterClient().sendUssd(command);
			return { success: 'USSD response received.', action: 'ussd', ussd: response };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'ussd' });
		}
	},
};
