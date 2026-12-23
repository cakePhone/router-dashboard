import { REALTIME_TOPICS, type RealtimeEnvelope } from '../../realtime/protocol';
import type { ApiError, Result, RouterSnapshot } from '../../types';
import { getRouterClient } from '../router/client';

export interface RealtimeHubOptions {
	/** Router snapshot poll interval while at least one client is connected. */
	snapshotIntervalMs?: number;
	/** Snapshot producer, injectable for tests. */
	fetchSnapshot?: () => Promise<Result<RouterSnapshot>>;
	/** Clock used for envelope timestamps, injectable for tests. */
	now?: () => number;
}

export interface RealtimeSubscribeOptions {
	/** Optional topic allow-list. Omit or pass null to receive every topic. */
	topics?: string[] | null;
}

export type RealtimeSender = (envelope: RealtimeEnvelope) => void;

interface SubscriberEntry {
	sender: RealtimeSender;
	topics: Set<string> | null;
}

const DEFAULT_SNAPSHOT_INTERVAL_MS = 3_000;

function snapshotError(error: unknown): Result<RouterSnapshot> {
	const apiError: ApiError = {
		code: 'network',
		message: error instanceof Error ? error.message : 'Router snapshot failed.',
	};
	return { ok: false, error: apiError };
}

/**
 * Process-wide fan-out hub for server-sent topic updates.
 *
 * One instance owns the shared router snapshot poller while any browser is
 * connected, and broadcasts published topics to every stream. Retained topics
 * replay their latest value to new subscribers (used for state topics such as
 * the router snapshot and per-panel config updates).
 */
export class RealtimeHub {
	private readonly subscribers = new Map<symbol, SubscriberEntry>();
	private readonly retained = new Map<string, RealtimeEnvelope>();
	private readonly snapshotIntervalMs: number;
	private readonly fetchSnapshot: () => Promise<Result<RouterSnapshot>>;
	private readonly now: () => number;
	private snapshotTimer: ReturnType<typeof setInterval> | null = null;
	private snapshotInFlight = false;

	constructor(options: RealtimeHubOptions = {}) {
		this.snapshotIntervalMs = Math.max(
			50,
			options.snapshotIntervalMs ?? DEFAULT_SNAPSHOT_INTERVAL_MS,
		);
		this.fetchSnapshot = options.fetchSnapshot ?? (() => getRouterClient().getSnapshotSafe());
		this.now = options.now ?? (() => Date.now());
	}

	get subscriberCount(): number {
		return this.subscribers.size;
	}

	get pollingSnapshot(): boolean {
		return this.snapshotTimer !== null || this.snapshotInFlight;
	}

	subscribe(sender: RealtimeSender, options: RealtimeSubscribeOptions = {}): () => void {
		const id = Symbol('realtime-subscriber');
		const topics = options.topics?.length ? new Set(options.topics) : null;
		const entry: SubscriberEntry = { sender, topics };
		this.subscribers.set(id, entry);

		for (const envelope of this.retained.values()) {
			this.deliver(entry, envelope);
		}

		this.ensureSnapshotPolling();

		let active = true;
		return () => {
			if (!active) return;
			active = false;
			this.subscribers.delete(id);
			if (!this.wantsSnapshot()) this.stopSnapshotPolling();
		};
	}

	publish<T>(topic: string, data: T, options: { retain?: boolean } = {}): void {
		const envelope: RealtimeEnvelope<T> = { topic, data, at: this.now() };
		if (options.retain) this.retained.set(topic, envelope);
		for (const subscriber of Array.from(this.subscribers.values())) {
			this.deliver(subscriber, envelope);
		}
	}

	/** Latest retained payload for a topic, if any. Primarily useful in tests. */
	getRetained<T = unknown>(topic: string): RealtimeEnvelope<T> | null {
		return (this.retained.get(topic) as RealtimeEnvelope<T> | undefined) ?? null;
	}

	/** Stops polling and drops subscribers without publishing anything. */
	stop(): void {
		this.stopSnapshotPolling();
		this.subscribers.clear();
	}

	clearRetained(): void {
		this.retained.clear();
	}

	private wantsSnapshot(): boolean {
		for (const subscriber of this.subscribers.values()) {
			if (!subscriber.topics || subscriber.topics.has(REALTIME_TOPICS.snapshot)) return true;
		}
		return false;
	}

	private deliver(subscriber: SubscriberEntry, envelope: RealtimeEnvelope): void {
		if (subscriber.topics && !subscriber.topics.has(envelope.topic)) return;
		try {
			subscriber.sender(envelope);
		} catch {
			// A broken stream is removed by its own cancel/abort handler.
		}
	}

	private ensureSnapshotPolling(): void {
		if (this.snapshotTimer !== null || !this.wantsSnapshot()) return;
		void this.pollSnapshot();
		this.snapshotTimer = setInterval(() => {
			void this.pollSnapshot();
		}, this.snapshotIntervalMs);
		this.snapshotTimer.unref?.();
	}

	private stopSnapshotPolling(): void {
		if (this.snapshotTimer === null) return;
		clearInterval(this.snapshotTimer);
		this.snapshotTimer = null;
	}

	private async pollSnapshot(): Promise<void> {
		if (this.snapshotInFlight || !this.wantsSnapshot()) return;
		this.snapshotInFlight = true;
		try {
			let result: Result<RouterSnapshot>;
			try {
				result = await this.fetchSnapshot();
			} catch (error) {
				result = snapshotError(error);
			}
			// Do not retain snapshot updates when nobody is listening anymore.
			if (this.wantsSnapshot()) {
				this.publish(REALTIME_TOPICS.snapshot, result, { retain: true });
			}
		} finally {
			this.snapshotInFlight = false;
		}
	}
}

const HUB_KEY = Symbol.for('router-dashboard.realtime-hub');

type GlobalWithHub = typeof globalThis & { [HUB_KEY]?: RealtimeHub };

export function getRealtimeHub(): RealtimeHub {
	const globalState = globalThis as GlobalWithHub;
	if (!globalState[HUB_KEY]) {
		globalState[HUB_KEY] = new RealtimeHub();
	}
	return globalState[HUB_KEY];
}

export function resetRealtimeHub(): void {
	const globalState = globalThis as GlobalWithHub;
	const hub = globalState[HUB_KEY];
	if (hub) hub.stop();
	globalState[HUB_KEY] = undefined;
}

/** Broadcast a complete topic state and retain it for new/reconnected clients. */
export function publishState<T>(topic: string, data: T): void {
	getRealtimeHub().publish(topic, data, { retain: true });
}

/** Broadcast a transient topic event without retaining it. */
export function publishEvent<T>(topic: string, data: T): void {
	getRealtimeHub().publish(topic, data);
}
