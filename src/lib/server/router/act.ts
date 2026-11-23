export const ACT = {
	GET: 1,
	SET: 2,
	ADD: 3,
	DEL: 4,
	GL: 5,
	GS: 6,
	OP: 7,
	CGI: 8,
} as const;

export type ActType = (typeof ACT)[keyof typeof ACT];

export interface Act {
	type: ActType;
	oid: string;
	stack?: string;
	pstack?: string;
	attrs?: string[];
}

export type ActRecord = Record<string, string>;
export type ActResponse = Record<string, ActRecord | ActRecord[]>;

export const DEFAULT_STACK = '0,0,0,0,0,0';

export function buildActBody(acts: Act[]): string {
	const types = acts.map((act) => String(act.type));
	const data = acts.map((act, index) => {
		const attrs = act.attrs ?? [];
		const stack = act.stack ?? DEFAULT_STACK;
		const pstack = act.pstack ?? DEFAULT_STACK;
		return `[${act.oid}#${stack}#${pstack}]${index},${attrs.length}\r\n${attrs.join('\r\n')}\r\n`;
	});

	return `${types.join('&')}\r\n${data.join('')}`;
}

export function parseActResponse(text: string): ActResponse {
	const result: ActResponse = {};
	let current: ActRecord = {};

	for (const rawLine of text.split('\n')) {
		const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;

		if (line.startsWith('[')) {
			const match = line.match(/^\[(?:\d+,){5}\d+\](\d+)/);
			if (!match) continue;

			current = {};
			const index = match[1];
			const existing = result[index];

			if (Array.isArray(existing)) {
				existing.push(current);
			} else if (existing) {
				result[index] = [existing, current];
			} else {
				result[index] = current;
			}
			continue;
		}

		if (!line.includes('=')) continue;
		const eq = line.indexOf('=');
		current[line.slice(0, eq)] = line.slice(eq + 1);
	}

	return result;
}

export function firstRecord(response: ActResponse, index = '0'): ActRecord | undefined {
	const value = response[index];
	if (!value) return undefined;
	return Array.isArray(value) ? value[0] : value;
}

export function recordsOf(response: ActResponse, index: string): ActRecord[] {
	const value = response[index];
	if (!value) return [];
	return Array.isArray(value) ? value : [value];
}

export function attr(record: ActRecord | undefined, key: string, fallback = ''): string {
	return record?.[key] ?? fallback;
}

export function numberAttr(record: ActRecord | undefined, key: string): number | undefined {
	const value = record?.[key];
	if (value === undefined || value === '') return undefined;
	const parsed = Number(value);
	return Number.isFinite(parsed) ? parsed : undefined;
}

export function boolAttr(record: ActRecord | undefined, key: string): boolean | undefined {
	const value = record?.[key];
	if (value === undefined || value === '') return undefined;
	return value === '1' || value.toLowerCase() === 'true';
}

export function escapeActAttr(value: string): string {
	return value.replace(/\r/g, '\x11').replace(/\n/g, '\x12');
}

export function unescapeActAttr(value: string): string {
	return value.split('\x11').join('\r').split('\x12').join('\n');
}
