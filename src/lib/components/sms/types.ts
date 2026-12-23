export type SmsFolder = 'inbox' | 'sent' | 'drafts';

export type SmsFilter = 'all' | 'unread';

export interface SentSms {
	id: number;
	to: string;
	content: string;
	sentAt: string;
	page: number;
	stack?: string;
}

export interface DraftSms {
	id: number;
	to: string;
	content: string;
	page: number;
	stack?: string;
}

export interface SmsConfig {
	messageCenter: boolean;
	messageCenterNumber: string;
	cdmaNoCenter: boolean;
}

export interface SmsPageData<T> {
	items: T[];
	total: number;
	page: number;
	pageSize: number;
	totalPages: number;
}
