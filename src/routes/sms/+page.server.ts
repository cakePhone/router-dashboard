import { fail } from '@sveltejs/kit';
import {
	deleteDraftSms,
	deleteSentSms,
	loadDraftSms,
	loadSentSms,
	loadSmsSettings,
	parseSmsPageParam,
	saveSmsDraft,
	sendSmsMessage,
	setSmsSettings,
	SMS_PAGE_SIZE,
} from '../../lib/server/features/sms-extra';
import { checked, formString } from '../../lib/server/form';
import { getRouterClient } from '../../lib/server/router/client';
import { toApiError } from '../../lib/server/router/errors';
import { getTelemetryStore } from '../../lib/server/telemetry/store';
import type { DraftSms, SentSms } from '../../lib/components/sms/types';
import type { ApiError } from '../../lib/types';
import type { Actions, PageServerLoad } from './$types';

function readSmsTarget(form: FormData): { page?: number; stack?: string } {
	const pageValue = form.get('page');
	const stackValue = form.get('stack');
	const pageRaw = typeof pageValue === 'string' ? pageValue.trim() : '';
	const page = pageRaw ? Number(pageRaw) : NaN;
	const stackRaw = typeof stackValue === 'string' ? stackValue.trim() : '';
	const stack = /^\d+(?:,\d+){5}$/.test(stackRaw) ? stackRaw : undefined;
	return {
		page: Number.isInteger(page) && page > 0 ? page : undefined,
		stack,
	};
}

function readPositiveInt(form: FormData, key: string): number | undefined {
	const raw = formString(form, key).trim();
	if (!raw) return undefined;
	const value = Number(raw);
	return Number.isInteger(value) && value > 0 ? value : undefined;
}

function readDraftFields(form: FormData): {
	draftStack?: string;
	draftId?: number;
} {
	const draftStack = formString(form, 'draftStack').trim() || undefined;
	const draftId = readPositiveInt(form, 'draftId') ?? readPositiveInt(form, 'id');
	return { draftStack, draftId };
}

function pageFallback<T>(
	page: number,
	error: ApiError,
): {
	items: T[];
	total: number;
	page: number;
	pageSize: number;
	totalPages: number;
	error: ApiError;
} {
	return {
		items: [],
		total: 0,
		page,
		pageSize: SMS_PAGE_SIZE,
		totalPages: 1,
		error,
	};
}

export const load: PageServerLoad = ({ url }) => {
	const client = getRouterClient();
	const folderParam = url.searchParams.get('folder');
	const folder = folderParam === 'sent' || folderParam === 'drafts' ? folderParam : 'inbox';
	const sentPage = parseSmsPageParam(url.searchParams.get('sentPage'));
	const draftPage = parseSmsPageParam(url.searchParams.get('draftPage'));

	const messages = client.getSms().then(
		(value) => ({ messages: value, error: null }),
		(reason) => ({ messages: [], error: toApiError(reason) }),
	);

	const sent = loadSentSms(sentPage).then(
		(value) => ({ ...value, error: null }),
		(reason) => pageFallback<SentSms>(sentPage, toApiError(reason)),
	);

	const drafts = loadDraftSms(draftPage).then(
		(value) => ({ ...value, error: null }),
		(reason) => pageFallback<DraftSms>(draftPage, toApiError(reason)),
	);

	const settings = loadSmsSettings().then(
		(value) => ({ settings: value, error: null }),
		(reason) => ({ settings: null, error: toApiError(reason) }),
	);

	return {
		folder,
		messages,
		sent,
		drafts,
		settings,
		snapshot: client.getSnapshotSafe(),
	};
};

export const actions: Actions = {
	send: async ({ request }) => {
		const form = await request.formData();
		const phone = formString(form, 'phone').trim();
		const message = formString(form, 'message');
		const { draftStack, draftId } = readDraftFields(form);

		try {
			await sendSmsMessage({ phone, message, draftStack, draftId });
			getTelemetryStore().addEvent({
				type: 'sms',
				severity: 'info',
				title: 'SMS sent via router modem',
				detail: `To ${phone.replace(/[\s()-]/g, '')}`,
			});
			return { success: 'Message sent.', action: 'send' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'send' });
		}
	},

	sendDraft: async ({ request }) => {
		const form = await request.formData();
		const phone = formString(form, 'phone').trim();
		const message = formString(form, 'message');
		const { draftStack, draftId } = readDraftFields(form);

		try {
			await sendSmsMessage({ phone, message, draftStack, draftId });
			getTelemetryStore().addEvent({
				type: 'sms',
				severity: 'info',
				title: 'SMS sent via router modem',
				detail: `To ${phone.replace(/[\s()-]/g, '')}`,
			});
			return {
				success: 'Message sent.',
				action: 'sendDraft',
				draftId: draftId ?? null,
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'sendDraft' });
		}
	},

	saveDraft: async ({ request }) => {
		const form = await request.formData();
		const phone = formString(form, 'phone').trim();
		const message = formString(form, 'message');
		const { draftStack, draftId } = readDraftFields(form);

		try {
			await saveSmsDraft({ phone, message, draftStack, draftId });
			getTelemetryStore().addEvent({
				type: 'sms',
				severity: 'info',
				title: 'SMS draft saved',
				detail: `To ${phone.replace(/[\s()-]/g, '')}`,
			});
			return { success: 'Draft saved.', action: 'saveDraft' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'saveDraft' });
		}
	},

	deleteSent: async ({ request }) => {
		const form = await request.formData();
		const stack = formString(form, 'stack').trim() || undefined;
		const id = readPositiveInt(form, 'id');
		const page = readPositiveInt(form, 'page');

		try {
			await deleteSentSms({ id, stack, page });
			getTelemetryStore().addEvent({
				type: 'sms',
				severity: 'info',
				title: 'Sent SMS deleted',
				detail: 'Removed a message from the router outbox.',
			});
			return { success: 'Sent message deleted.', action: 'deleteSent' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'deleteSent' });
		}
	},

	deleteDraft: async ({ request }) => {
		const form = await request.formData();
		const stack = formString(form, 'stack').trim() || undefined;
		const id = readPositiveInt(form, 'id');
		const page = readPositiveInt(form, 'page');

		try {
			await deleteDraftSms({ id, stack, page });
			getTelemetryStore().addEvent({
				type: 'sms',
				severity: 'info',
				title: 'SMS draft deleted',
				detail: 'Removed a saved draft from the router.',
			});
			return { success: 'Draft deleted.', action: 'deleteDraft', draftId: id ?? null };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'deleteDraft' });
		}
	},

	saveSmsSettings: async ({ request }) => {
		const form = await request.formData();
		const messageCenter = checked(form, 'messageCenter');
		const messageCenterNumber = formString(form, 'messageCenterNumber').trim();

		try {
			await setSmsSettings({ messageCenter, messageCenterNumber });
			getTelemetryStore().addEvent({
				type: 'sms',
				severity: 'info',
				title: 'SMS settings updated',
				detail: messageCenter
					? `Message center enabled (${messageCenterNumber})`
					: 'Message center disabled',
			});
			return { success: 'SMS settings saved.', action: 'saveSmsSettings' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'saveSmsSettings' });
		}
	},

	markRead: async ({ request }) => {
		const form = await request.formData();
		const id = Number(form.get('id'));
		const target = readSmsTarget(form);

		if (!Number.isInteger(id) || id < 1) {
			return fail(400, {
				error: { code: 'unsupported', message: 'Invalid message id.' },
				action: 'markRead',
			});
		}

		try {
			await getRouterClient().markSmsRead(id, target);
			return { success: 'Message marked as read.', action: 'markRead' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'markRead' });
		}
	},

	delete: async ({ request }) => {
		const form = await request.formData();
		const id = Number(form.get('id'));
		const target = readSmsTarget(form);

		if (!Number.isInteger(id) || id < 1) {
			return fail(400, {
				error: { code: 'unsupported', message: 'Invalid message id.' },
				action: 'delete',
			});
		}

		try {
			await getRouterClient().deleteSms(id, target);
			return { success: 'Message deleted.', action: 'delete' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'delete' });
		}
	},

	ussd: async ({ request }) => {
		const form = await request.formData();
		const command = formString(form, 'command').trim();

		try {
			const response = await getRouterClient().sendUssd(command);
			getTelemetryStore().addEvent({
				type: 'sms',
				severity: 'info',
				title: 'USSD request completed',
				detail: command,
			});
			return { success: 'USSD response received.', action: 'ussd', ussd: response };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'ussd' });
		}
	},
};
