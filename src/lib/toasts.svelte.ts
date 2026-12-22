export type ToastKind = 'success' | 'error' | 'info';

export interface Toast {
	id: number;
	kind: ToastKind;
	title: string;
	message?: string;
}

const DEFAULT_DURATION_MS = 5200;
const ERROR_DURATION_MS = 8000;

interface ToastTimer {
	handle: ReturnType<typeof setTimeout> | null;
	remaining: number;
	startedAt: number;
}

let items = $state<Toast[]>([]);
let nextId = 1;
const timers = new Map<number, ToastTimer>();

export function getToasts(): Toast[] {
	return items;
}

function scheduleDismiss(id: number, remaining: number): void {
	if (remaining <= 0) {
		dismissToast(id);
		return;
	}

	const handle = setTimeout(() => dismissToast(id), remaining);
	timers.set(id, { handle, remaining, startedAt: Date.now() });
}

export function dismissToast(id: number): void {
	const timer = timers.get(id);
	if (timer?.handle) {
		clearTimeout(timer.handle);
	}
	timers.delete(id);
	items = items.filter((toast) => toast.id !== id);
}

export function pauseToast(id: number): void {
	const timer = timers.get(id);
	if (!timer || timer.handle === null) return;

	clearTimeout(timer.handle);
	const remaining = Math.max(0, timer.remaining - (Date.now() - timer.startedAt));
	timers.set(id, { handle: null, remaining, startedAt: 0 });
}

export function resumeToast(id: number): void {
	const timer = timers.get(id);
	if (!timer || timer.handle !== null) return;
	scheduleDismiss(id, timer.remaining);
}

export function clearToastTimers(): void {
	for (const timer of timers.values()) {
		if (timer.handle !== null) {
			clearTimeout(timer.handle);
		}
	}
	timers.clear();
}

export function pushToast(kind: ToastKind, title: string, message?: string): number {
	const id = nextId++;
	items = [...items, { id, kind, title, message }];
	scheduleDismiss(id, kind === 'error' ? ERROR_DURATION_MS : DEFAULT_DURATION_MS);
	return id;
}
