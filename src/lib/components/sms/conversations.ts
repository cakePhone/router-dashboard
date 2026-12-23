import type { SmsMessage } from '../../types';
import type { DraftSms, SentSms } from './types';

export interface InboxConversation {
	key: string;
	messages: SmsMessage[];
	latest: SmsMessage;
	latestTime: number;
	unreadCount: number;
}

export interface SentConversation {
	key: string;
	items: SentSms[];
	latest: SentSms;
	latestTime: number;
}

export interface DraftConversation {
	key: string;
	items: DraftSms[];
	latest: DraftSms;
	latestId: number;
}

export interface ConversationListItem {
	key: string;
	preview: string;
	unreadCount: number;
	timeIso?: string | null;
	meta?: string;
}

export function conversationKey(value: string): string {
	const trimmed = value.trim();
	return trimmed || 'Unknown';
}

export function isPhoneAddress(value: string | null | undefined): boolean {
	return /^\+?\d/.test((value ?? '').trim());
}

function timestamp(iso: string | null | undefined): number {
	if (!iso) return 0;
	const value = Date.parse(iso);
	return Number.isFinite(value) ? value : 0;
}

interface Indexed<T> {
	item: T;
	index: number;
}

function groupInbox(messages: SmsMessage[]): InboxConversation[] {
	const buckets = new Map<string, Array<Indexed<SmsMessage>>>();
	messages.forEach((message, index) => {
		const key = conversationKey(message.from);
		const bucket = buckets.get(key);
		if (bucket) bucket.push({ item: message, index });
		else buckets.set(key, [{ item: message, index }]);
	});

	const conversations: InboxConversation[] = [];
	for (const [key, entries] of buckets) {
		entries.sort(
			(a, b) => timestamp(a.item.receivedAt) - timestamp(b.item.receivedAt) || a.index - b.index,
		);
		const ordered = entries.map((entry) => entry.item);
		const latestEntry = entries[entries.length - 1];
		conversations.push({
			key,
			messages: ordered,
			latest: latestEntry.item,
			latestTime: timestamp(latestEntry.item.receivedAt),
			unreadCount: ordered.filter((message) => message.unread).length,
		});
	}
	conversations.sort(
		(a, b) =>
			b.latestTime - a.latestTime ||
			timestamp(b.latest.receivedAt) - timestamp(a.latest.receivedAt) ||
			b.latest.id - a.latest.id,
	);
	return conversations;
}

export function buildInboxConversations(messages: SmsMessage[]): InboxConversation[] {
	return groupInbox(messages);
}

export function buildSentConversations(items: SentSms[]): SentConversation[] {
	const buckets = new Map<string, Array<Indexed<SentSms>>>();
	items.forEach((item, index) => {
		const key = conversationKey(item.to);
		const bucket = buckets.get(key);
		if (bucket) bucket.push({ item, index });
		else buckets.set(key, [{ item, index }]);
	});

	const conversations: SentConversation[] = [];
	for (const [key, entries] of buckets) {
		entries.sort(
			(a, b) => timestamp(a.item.sentAt) - timestamp(b.item.sentAt) || a.index - b.index,
		);
		const ordered = entries.map((entry) => entry.item);
		const latestEntry = entries[entries.length - 1];
		conversations.push({
			key,
			items: ordered,
			latest: latestEntry.item,
			latestTime: timestamp(latestEntry.item.sentAt),
		});
	}
	conversations.sort((a, b) => b.latestTime - a.latestTime || b.latest.id - a.latest.id);
	return conversations;
}

export function buildDraftConversations(items: DraftSms[]): DraftConversation[] {
	const buckets = new Map<string, Array<Indexed<DraftSms>>>();
	items.forEach((item, index) => {
		const key = conversationKey(item.to);
		const bucket = buckets.get(key);
		if (bucket) bucket.push({ item, index });
		else buckets.set(key, [{ item, index }]);
	});

	const conversations: DraftConversation[] = [];
	for (const [key, entries] of buckets) {
		entries.sort((a, b) => a.item.id - b.item.id || a.index - b.index);
		const ordered = entries.map((entry) => entry.item);
		const latest = ordered[ordered.length - 1];
		conversations.push({
			key,
			items: ordered,
			latest,
			latestId: latest.id,
		});
	}
	conversations.sort((a, b) => b.latestId - a.latestId);
	return conversations;
}
