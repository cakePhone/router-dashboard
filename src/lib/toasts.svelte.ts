export type ToastKind = 'success' | 'error' | 'info';

export interface Toast {
	id: number;
	kind: ToastKind;
	title: string;
	message?: string;
}

let items = $state<Toast[]>([]);
let nextId = 1;
let timers = new Map<number, ReturnType<typeof setTimeout>>();

export function getToasts(): Toast[] {
	return items;
}

export function dismissToast(id: number): void {
	const timer = timers.get(id);
	if (timer) {
		clearTimeout(timer);
		timers.delete(id);
	}
	items = items.filter((toast) => toast.id !== id);
}

export function pushToast(kind: ToastKind, title: string, message?: string): number {
	const id = nextId++;
	items = [...items, { id, kind, title, message }];
	timers.set(
		id,
		setTimeout(() => dismissToast(id), 5200),
	);
	return id;
}
