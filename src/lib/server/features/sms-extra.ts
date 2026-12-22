import type { DraftSms, SentSms, SmsConfig, SmsPageData } from '../../components/sms/types';
import {
	ACT,
	attr,
	escapeActAttr,
	firstRecord,
	numberAttr,
	recordsOf,
	unescapeActAttr,
	type Act,
	type ActRecord,
} from '../router/act';
import { getRouterClient, type RouterClient } from '../router/client';
import { RouterError } from '../router/errors';
import { normalizeDate, validatePhoneNumber, validateSmsMessage } from '../router/protocol';

export const SMS_PAGE_SIZE = 8;

const SMS_STACK_PATTERN = /^\d+(?:,\d+){5}$/;
const SMS_SEND_POLL_ATTEMPTS = 60;
const SMS_SEND_POLL_INTERVAL_MS = 500;

const SENT_BOX_OID = 'LTE_SMS_SENDMSGBOX';
const SENT_ENTRY_OID = 'LTE_SMS_SENDMSGENTRY';
const DRAFT_BOX_OID = 'LTE_SMS_DRAFTMSGBOX';
const DRAFT_ENTRY_OID = 'LTE_SMS_DRAFTMSGENTRY';
const SEND_OID = 'LTE_SMS_SENDNEWMSG';
const CONFIG_OID = 'LTE_SMS_CONFIG';

export interface SmsRowTarget {
	id?: number;
	stack?: string;
	page?: number;
}

export interface DraftPayload {
	phone: string;
	message: string;
}

interface MockSmsExtraState {
	sent: SentSms[];
	drafts: DraftSms[];
	settings: SmsConfig;
	nextSentId: number;
	nextDraftId: number;
}

const MOCK_KEY = Symbol.for('router-dashboard.sms-extra-mock-state');

function seedMockState(): MockSmsExtraState {
	const now = Date.now();
	const sentSeeds: Array<[string, string, number]> = [
		['+351 912 345 678', 'Cheguei ao escritorio. Ligo-te à hora do almoço.', 1.5],
		['MEO', 'Pedido de informacao de saldo processado.', 4],
		['+351 913 222 111', 'Confirmado, encontro-me contigo às 19h.', 20],
		['+351 962 000 444', 'A encomenda foi entregue na portaria.', 28],
		['MEO', 'O seu pacote de dados renovou este mês.', 44],
		['+351 912 345 678', 'Ja estou em casa, podes vir quando quiseres.', 52],
		['+351 934 555 210', 'Obrigado pela ajuda hoje!', 68],
		['MEO', 'Bem-vindo ao servico 4G. Consulte a sua conta em meo.pt.', 80],
		['+351 912 345 678', 'Bom dia! Vemo-nos no cafe às 10h.', 96],
	];
	const sent: SentSms[] = sentSeeds.map(([to, content, hoursAgo], index) => ({
		id: index + 1,
		to,
		content,
		sentAt: new Date(now - hoursAgo * 3600_000).toISOString(),
		page: 1,
		stack: `mock-sent-${index + 1}`,
	}));

	const drafts: DraftSms[] = [
		{
			id: 1,
			to: '+351 912 345 678',
			content: 'Podes confirmar se ja compraste o pao?',
			page: 1,
			stack: 'mock-draft-1',
		},
		{
			id: 2,
			to: '+351 962 000 444',
			content: 'Olá, qual é o horário de entrega para amanhã?',
			page: 1,
			stack: 'mock-draft-2',
		},
		{
			id: 3,
			to: '+351 912 000 000',
			content: 'SALDO',
			page: 1,
			stack: 'mock-draft-3',
		},
	];

	return {
		sent,
		drafts,
		settings: {
			messageCenter: true,
			messageCenterNumber: '+351912000000',
			cdmaNoCenter: false,
		},
		nextSentId: sent.length + 1,
		nextDraftId: drafts.length + 1,
	};
}

function mockState(): MockSmsExtraState {
	const globalState = globalThis as typeof globalThis & { [MOCK_KEY]?: MockSmsExtraState };
	if (!globalState[MOCK_KEY]) globalState[MOCK_KEY] = seedMockState();
	return globalState[MOCK_KEY];
}

/** Resets only the SMS extras mock data (sent, drafts, settings). */
export function resetMockSmsExtra(): void {
	(globalThis as typeof globalThis & { [MOCK_KEY]?: MockSmsExtraState })[MOCK_KEY] =
		seedMockState();
}

export function parseSmsPageParam(value: string | null | undefined): number {
	if (!value) return 1;
	const parsed = Number(value);
	return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
}

function normalizePage(page: number): number {
	return Number.isInteger(page) && page > 0 ? page : 1;
}

function paginate<T extends { page: number }>(
	items: T[],
	requestedPage: number,
	pageSize = SMS_PAGE_SIZE,
): SmsPageData<T> {
	const total = items.length;
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(normalizePage(requestedPage), totalPages);
	const start = (page - 1) * pageSize;
	return {
		items: items.slice(start, start + pageSize).map((item) => ({ ...item, page })),
		total,
		page,
		pageSize,
		totalPages,
	};
}

function validStack(value: string | undefined): string | undefined {
	const trimmed = value?.trim();
	return trimmed && SMS_STACK_PATTERN.test(trimmed) ? trimmed : undefined;
}

function rowStack(record: ActRecord, index: number): string {
	const stack = attr(record, '__stack');
	return SMS_STACK_PATTERN.test(stack) ? stack : `${index + 1},0,0,0,0,0`;
}

function rowId(record: ActRecord, index: number, page: number): number {
	const routerIndex = numberAttr(record, 'index');
	if (routerIndex !== undefined && Number.isInteger(routerIndex) && routerIndex >= 1) {
		return routerIndex;
	}
	return (page - 1) * SMS_PAGE_SIZE + index + 1;
}

async function boxTotal(client: RouterClient, boxOid: string): Promise<number> {
	// The router page initialises the box with PageNumber=0 before reading
	// totalNumber, then sets the requested page before fetching entries.
	await client.actBatch([{ type: ACT.SET, oid: boxOid, attrs: ['PageNumber=0'] }]);
	const response = await client.actBatch([{ type: ACT.GET, oid: boxOid, attrs: ['totalNumber'] }]);
	const record = firstRecord(response, '0') ?? firstRecord(response);
	const total = numberAttr(record, 'totalNumber');
	return total !== undefined && total > 0 ? Math.trunc(total) : 0;
}

async function boxEntries(
	client: RouterClient,
	boxOid: string,
	entryOid: string,
	attrs: string[],
	page: number,
): Promise<ActRecord[]> {
	const response = await client.actBatch([
		{ type: ACT.SET, oid: boxOid, attrs: [`PageNumber=${page}`] },
		{ type: ACT.GL, oid: entryOid, attrs },
	]);
	let records = recordsOf(response, '1');
	if (records.length === 0) records = recordsOf(response, '0');
	return records;
}

async function fetchBoxPage<T extends { page: number }>(
	client: RouterClient,
	boxOid: string,
	entryOid: string,
	attrs: string[],
	requestedPage: number,
	mapRecord: (record: ActRecord, index: number, page: number) => T,
): Promise<SmsPageData<T>> {
	const requested = normalizePage(requestedPage);
	const total = await boxTotal(client, boxOid);
	const reportedPages = total > 0 ? Math.max(1, Math.ceil(total / SMS_PAGE_SIZE)) : 1;
	const page = Math.min(requested, reportedPages);
	const records = await boxEntries(client, boxOid, entryOid, attrs, page);
	const items = records.map((record, index) => mapRecord(record, index, page));
	const effectiveTotal = total > 0 ? total : items.length;
	return {
		items,
		total: effectiveTotal,
		page,
		pageSize: SMS_PAGE_SIZE,
		totalPages: total > 0 ? reportedPages : 1,
	};
}

export async function loadSentSms(
	page = 1,
	client: RouterClient = getRouterClient(),
): Promise<SmsPageData<SentSms>> {
	if (client.mode === 'mock') return paginate(mockState().sent, page);
	return fetchBoxPage<SentSms>(
		client,
		SENT_BOX_OID,
		SENT_ENTRY_OID,
		['index', 'to', 'content', 'sendTime'],
		page,
		(record, index, rowPage) => {
			const sendTime = attr(record, 'sendTime');
			return {
				id: rowId(record, index, rowPage),
				to: attr(record, 'to') || 'Unknown',
				content: unescapeActAttr(attr(record, 'content')),
				sentAt: sendTime.trim() ? normalizeDate(sendTime) : '',
				page: rowPage,
				stack: rowStack(record, index),
			};
		},
	);
}

export async function loadDraftSms(
	page = 1,
	client: RouterClient = getRouterClient(),
): Promise<SmsPageData<DraftSms>> {
	if (client.mode === 'mock') return paginate(mockState().drafts, page);
	return fetchBoxPage<DraftSms>(
		client,
		DRAFT_BOX_OID,
		DRAFT_ENTRY_OID,
		['index', 'to', 'content'],
		page,
		(record, index, rowPage) => ({
			id: rowId(record, index, rowPage),
			to: attr(record, 'to') || 'Unknown',
			content: unescapeActAttr(attr(record, 'content')),
			page: rowPage,
			stack: rowStack(record, index),
		}),
	);
}

export async function loadSmsSettings(
	client: RouterClient = getRouterClient(),
): Promise<SmsConfig> {
	if (client.mode === 'mock') return { ...mockState().settings };

	const response = await client.actBatch([
		{
			type: ACT.GET,
			oid: CONFIG_OID,
			attrs: ['messageCenter', 'messageCenterNumber'],
		},
	]);
	const record = firstRecord(response, '0') ?? firstRecord(response);
	const rawNumber = attr(record, 'messageCenterNumber');
	const cdmaNoCenter = rawNumber === 'CDMANOCENT';
	const rawCenter = attr(record, 'messageCenter');
	return {
		messageCenter: rawCenter === '1',
		messageCenterNumber: rawNumber === '-1' || cdmaNoCenter ? '' : rawNumber,
		cdmaNoCenter,
	};
}

function validateSendPayload(payload: DraftPayload): { phone: string; message: string } {
	try {
		return {
			phone: validatePhoneNumber(payload.phone.trim()),
			message: validateSmsMessage(payload.message),
		};
	} catch (error) {
		throw new RouterError(
			error instanceof Error ? error.message : 'Invalid SMS input.',
			'unsupported',
			{
				hint: 'Use digits and an optional leading + for the number, and 1-480 characters for the message.',
			},
		);
	}
}

function validateMessageCenterNumber(value: string): string {
	const trimmed = value.trim();
	if (trimmed.length === 0 || trimmed.length >= 20 || !/^\+?\d+$/.test(trimmed)) {
		throw new RouterError('Invalid Message Center number.', 'unsupported', {
			hint: 'Use digits with an optional leading +, up to 19 characters.',
		});
	}
	return trimmed;
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function recordMockSent(state: MockSmsExtraState, to: string, content: string): void {
	const id = state.nextSentId++;
	state.sent.unshift({
		id,
		to,
		content,
		sentAt: new Date().toISOString(),
		page: 1,
		stack: `mock-sent-${id}`,
	});
}

function recordMockDraft(state: MockSmsExtraState, to: string, content: string): void {
	const id = state.nextDraftId++;
	state.drafts.unshift({
		id,
		to,
		content,
		page: 1,
		stack: `mock-draft-${id}`,
	});
}

async function pollSendResult(client: RouterClient): Promise<void> {
	for (let attempt = 0; attempt < SMS_SEND_POLL_ATTEMPTS; attempt += 1) {
		const response = await client.actBatch([
			{ type: ACT.GET, oid: SEND_OID, attrs: ['sendResult'] },
		]);
		const record = firstRecord(response, '0') ?? firstRecord(response);
		const result = attr(record, 'sendResult');

		if (result === '1') return;
		if (result === '2') {
			throw new RouterError(
				'The modem is busy and could not send the SMS. Try again later.',
				'unsupported',
				{ hint: 'Wait a moment before retrying; the modem rejected this request as busy.' },
			);
		}
		if (result === '3') {
			await sleep(SMS_SEND_POLL_INTERVAL_MS);
			continue;
		}
		throw new RouterError(
			`The router could not send the SMS (modem result ${result || 'empty'}).`,
			'unsupported',
			{
				hint: 'Check the SIM SMS service, Message Center settings and signal in the router UI. The router log may show the modem error.',
			},
		);
	}

	throw new RouterError('The router did not confirm the SMS send in time.', 'unsupported', {
		hint: 'The modem stayed busy; check the router UI and SIM SMS status before retrying.',
	});
}

export async function sendSmsMessage(
	payload: DraftPayload & { draftStack?: string; draftId?: number },
	client: RouterClient = getRouterClient(),
): Promise<void> {
	const { phone, message } = validateSendPayload(payload);

	if (client.mode === 'mock') {
		const state = mockState();
		if (payload.draftId !== undefined) {
			state.drafts = state.drafts.filter((item) => item.id !== payload.draftId);
		}
		recordMockSent(state, phone, message);
		return;
	}

	if (!payload.draftStack) {
		if (payload.draftId !== undefined) {
			throw new RouterError('Missing draft row index.', 'unsupported', {
				hint: 'Reload the drafts folder and try again.',
			});
		}
		// Preserve the existing typed send path for plain composed messages.
		await client.sendSms(phone, message);
		return;
	}

	const stack = validStack(payload.draftStack);
	if (!stack) {
		throw new RouterError('Invalid draft row index.', 'unsupported', {
			hint: 'Reload the drafts folder and try again.',
		});
	}

	await client.actBatch([
		{ type: ACT.DEL, oid: DRAFT_ENTRY_OID, stack },
		{
			type: ACT.SET,
			oid: SEND_OID,
			attrs: ['index=1', `to=${phone}`, `textContent=${escapeActAttr(message)}`],
		},
	]);
	await pollSendResult(client);
}

export async function saveSmsDraft(
	payload: DraftPayload & { draftStack?: string; draftId?: number },
	client: RouterClient = getRouterClient(),
): Promise<void> {
	const { phone, message } = validateSendPayload(payload);

	if (client.mode === 'mock') {
		const state = mockState();
		if (payload.draftId !== undefined) {
			state.drafts = state.drafts.filter((item) => item.id !== payload.draftId);
		}
		recordMockDraft(state, phone, message);
		return;
	}

	const acts: Act[] = [];
	if (payload.draftStack !== undefined || payload.draftId !== undefined) {
		const stack = validStack(payload.draftStack);
		if (!stack) {
			throw new RouterError('Missing draft row index.', 'unsupported', {
				hint: 'Reload the drafts folder and try again.',
			});
		}
		acts.push({ type: ACT.DEL, oid: DRAFT_ENTRY_OID, stack });
	}
	acts.push({
		type: ACT.SET,
		oid: SEND_OID,
		attrs: ['index=2', `to=${phone}`, `textContent=${escapeActAttr(message)}`],
	});
	await client.actBatch(acts);
}

export async function deleteSentSms(
	target: SmsRowTarget,
	client: RouterClient = getRouterClient(),
): Promise<void> {
	if (client.mode === 'mock') {
		const id = target.id;
		if (id === undefined || !Number.isInteger(id) || id < 1) {
			throw new RouterError('Invalid message id.', 'unsupported');
		}
		const state = mockState();
		state.sent = state.sent.filter((item) => item.id !== id);
		return;
	}

	const stack = validStack(target.stack);
	if (!stack) {
		throw new RouterError('Missing sent message row index.', 'unsupported', {
			hint: 'Reload the sent folder and try again.',
		});
	}
	await client.actBatch([{ type: ACT.DEL, oid: SENT_ENTRY_OID, stack }]);
}

export async function deleteDraftSms(
	target: SmsRowTarget,
	client: RouterClient = getRouterClient(),
): Promise<void> {
	if (client.mode === 'mock') {
		const id = target.id;
		if (id === undefined || !Number.isInteger(id) || id < 1) {
			throw new RouterError('Invalid draft id.', 'unsupported');
		}
		const state = mockState();
		state.drafts = state.drafts.filter((item) => item.id !== id);
		return;
	}

	const stack = validStack(target.stack);
	if (!stack) {
		throw new RouterError('Missing draft row index.', 'unsupported', {
			hint: 'Reload the drafts folder and try again.',
		});
	}
	await client.actBatch([{ type: ACT.DEL, oid: DRAFT_ENTRY_OID, stack }]);
}

export async function setSmsSettings(
	input: { messageCenter: boolean; messageCenterNumber: string },
	client: RouterClient = getRouterClient(),
): Promise<void> {
	const enabled = input.messageCenter === true;
	const number = enabled ? validateMessageCenterNumber(input.messageCenterNumber) : '';

	if (client.mode === 'mock') {
		const state = mockState();
		state.settings = {
			...state.settings,
			messageCenter: enabled,
			messageCenterNumber: enabled ? number : '',
		};
		return;
	}

	if (enabled) {
		const current = await loadSmsSettings(client);
		if (current.cdmaNoCenter) {
			throw new RouterError(
				'This SIM reports CDMANOCENT and cannot enable the message center.',
				'unsupported',
				{
					hint: 'The router SMS settings page blocks enabling Message Center when CDMANOCENT is reported.',
				},
			);
		}
	}

	await client.actBatch([
		{
			type: ACT.SET,
			oid: CONFIG_OID,
			attrs: [`messageCenter=${enabled ? 1 : 0}`, `messageCenterNumber=${number}`],
		},
	]);
}
