import { REALTIME_TOPICS, type RealtimeEnvelope } from './realtime/protocol';
import type { ApiError, Result, RouterSnapshot } from './types';

const STREAM_URL = '/api/stream';
const RECONNECT_BASE_MS = 1000;
const RECONNECT_MAX_MS = 5000;

function canStream(): boolean {
	return (
		typeof window !== 'undefined' &&
		typeof document !== 'undefined' &&
		typeof EventSource !== 'undefined'
	);
}

/**
 * Shared realtime client for `/api/stream`.
 *
 * One EventSource is shared by every subscriber. The connection is opened when
 * the first subscriber arrives, paused while the tab is hidden, and closed
 * (along with any reconnect timer and DOM listeners) when the last subscriber
 * unsubscribes. The module creates no browser resources at import time, so it
 * is safe during SSR.
 *
 * The stream carries topic envelopes (`{ topic, data, at }`). Snapshot updates
 * keep the legacy `snapshot`/`error`/`lastUpdated` fields in sync; every topic
 * is also dispatched to registered `onTopic` listeners so pages only react to
 * the data they care about.
 */
export class LiveStore {
	snapshot = $state<RouterSnapshot | null>(null);
	error = $state<ApiError | null>(null);
	connected = $state(false);
	lastUpdated = $state<string | null>(null);
	/** Increments whenever a connection opens after the initial one. */
	resyncEpoch = $state(0);

	private subscribers = 0;
	private source: EventSource | null = null;
	private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
	private reconnectAttempt = 0;
	private listenersAttached = false;
	private hasOpened = false;
	private readonly topicListeners = new Map<string, Set<(data: unknown) => void>>();
	private readonly reconnectHandlers = new Set<() => void>();

	/**
	 * Subscribe to live connection updates. Returns an idempotent unsubscribe
	 * function; the shared connection lives while at least one subscriber does.
	 */
	subscribe(): () => void {
		if (!canStream()) return () => {};

		this.subscribers += 1;
		if (this.subscribers === 1) {
			this.attachListeners();
			if (!this.isPaused()) this.connect();
		}

		let active = true;
		return () => {
			if (!active) return;
			active = false;
			this.subscribers = Math.max(0, this.subscribers - 1);
			if (this.subscribers === 0) this.teardown();
		};
	}

	/**
	 * Listen for a specific topic payload. Call inside `$effect` so Svelte
	 * runs the returned unsubscribe callback automatically.
	 */
	onTopic<T = unknown>(topic: string, handler: (data: T) => void): () => void {
		let handlers = this.topicListeners.get(topic);
		if (!handlers) {
			handlers = new Set();
			this.topicListeners.set(topic, handlers);
		}
		const listener = (data: unknown) => handler(data as T);
		handlers.add(listener);
		return () => {
			handlers?.delete(listener);
			if (handlers && handlers.size === 0) this.topicListeners.delete(topic);
		};
	}

	/**
	 * Register a callback for reconnects (after the first open), useful for
	 * resyncing append-only data that may have missed events while offline.
	 */
	onReconnect(handler: () => void): () => void {
		this.reconnectHandlers.add(handler);
		return () => {
			this.reconnectHandlers.delete(handler);
		};
	}

	private isPaused(): boolean {
		return typeof document !== 'undefined' && document.visibilityState === 'hidden';
	}

	private connect(): void {
		if (!canStream()) return;
		if (this.subscribers === 0 || this.isPaused()) return;
		if (this.source) return;

		this.clearReconnectTimer();

		let source: EventSource;
		try {
			source = new EventSource(STREAM_URL);
		} catch {
			this.connected = false;
			this.scheduleReconnect();
			return;
		}

		this.source = source;

		source.onopen = () => {
			if (this.source !== source) return;
			this.connected = true;
			this.reconnectAttempt = 0;
			const isReconnect = this.hasOpened;
			this.hasOpened = true;
			if (isReconnect) {
				this.resyncEpoch += 1;
				for (const handler of Array.from(this.reconnectHandlers)) {
					try {
						handler();
					} catch (error) {
						console.error('[realtime] reconnect handler failed', error);
					}
				}
			}
		};

		source.onerror = () => {
			if (this.source !== source) return;
			this.connected = false;
			// EventSource reconnects on its own while CONNECTING. It only stays
			// closed on a fatal error, so take over with bounded backoff there.
			if (source.readyState === EventSource.CLOSED) {
				this.closeSource();
				this.scheduleReconnect();
			}
		};

		source.onmessage = (event) => {
			if (this.source !== source) return;
			this.handleMessage(event);
		};
	}

	private handleMessage(event: MessageEvent): void {
		let envelope: RealtimeEnvelope;
		try {
			envelope = JSON.parse(String(event.data)) as RealtimeEnvelope;
		} catch {
			// Ignore malformed frames and wait for the next one.
			return;
		}

		if (
			!envelope ||
			typeof envelope !== 'object' ||
			typeof envelope.topic !== 'string' ||
			!Object.hasOwn(envelope, 'data')
		) {
			return;
		}

		if (envelope.topic === REALTIME_TOPICS.snapshot) {
			const payload = envelope.data as Result<RouterSnapshot> | null;
			if (!payload || typeof payload !== 'object' || typeof payload.ok !== 'boolean') return;
			if (payload.ok) {
				if (!payload.data) return;
				this.snapshot = payload.data;
				this.error = null;
				this.lastUpdated = payload.data.fetchedAt ?? null;
			} else {
				this.error = payload.error;
			}
		}
		this.connected = true;

		const handlers = this.topicListeners.get(envelope.topic);
		if (!handlers) return;
		for (const handler of Array.from(handlers)) {
			try {
				handler(envelope.data);
			} catch (error) {
				console.error('[realtime] topic handler failed', envelope.topic, error);
			}
		}
	}

	private scheduleReconnect(): void {
		if (!canStream() || this.subscribers === 0 || this.isPaused()) return;
		if (this.reconnectTimer !== null) return;

		const exponent = Math.min(this.reconnectAttempt, 4);
		const delay = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** exponent);
		this.reconnectAttempt += 1;

		this.reconnectTimer = setTimeout(() => {
			this.reconnectTimer = null;
			if (this.subscribers === 0 || this.isPaused()) return;
			this.connect();
		}, delay);
	}

	private clearReconnectTimer(): void {
		if (this.reconnectTimer === null) return;
		clearTimeout(this.reconnectTimer);
		this.reconnectTimer = null;
	}

	private closeSource(): void {
		const source = this.source;
		this.source = null;
		if (source) {
			source.onopen = null;
			source.onerror = null;
			source.onmessage = null;
			source.close();
		}
		this.connected = false;
	}

	private attachListeners(): void {
		if (this.listenersAttached || !canStream()) return;
		document.addEventListener('visibilitychange', this.handleVisibilityChange);
		window.addEventListener('online', this.handleOnline);
		this.listenersAttached = true;
	}

	private detachListeners(): void {
		if (!this.listenersAttached || !canStream()) return;
		document.removeEventListener('visibilitychange', this.handleVisibilityChange);
		window.removeEventListener('online', this.handleOnline);
		this.listenersAttached = false;
	}

	private handleVisibilityChange = (): void => {
		if (typeof document === 'undefined') return;
		if (document.visibilityState === 'hidden') {
			this.clearReconnectTimer();
			this.closeSource();
			return;
		}
		if (this.subscribers === 0) return;
		this.reconnectAttempt = 0;
		this.clearReconnectTimer();
		this.connect();
	};

	private handleOnline = (): void => {
		if (this.subscribers === 0 || this.isPaused()) return;
		this.reconnectAttempt = 0;
		this.clearReconnectTimer();
		this.closeSource();
		this.connect();
	};

	private teardown(): void {
		this.clearReconnectTimer();
		this.closeSource();
		this.detachListeners();
		this.snapshot = null;
		this.error = null;
		this.lastUpdated = null;
		this.connected = false;
		this.reconnectAttempt = 0;
		this.hasOpened = false;
	}
}

export const liveStore = new LiveStore();
