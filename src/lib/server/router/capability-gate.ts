export interface CapabilityGateOptions {
	/** How long a failed capability is skipped before it may be retried. Defaults to 5 minutes. */
	retryAfterMs?: number;
	/** Injectable clock for tests. Defaults to Date.now. */
	now?: () => number;
}

const DEFAULT_RETRY_AFTER_MS = 5 * 60_000;

/**
 * Tracks router capabilities that recently failed so callers can skip them for
 * a cooldown window instead of disabling them for the lifetime of the process.
 */
export class CapabilityGate {
	private readonly retryAfterMs: number;
	private readonly now: () => number;
	private readonly cooldownUntil = new Map<string, number>();

	constructor(options: CapabilityGateOptions = {}) {
		this.retryAfterMs = options.retryAfterMs ?? DEFAULT_RETRY_AFTER_MS;
		this.now = options.now ?? (() => Date.now());
	}

	canAttempt(name: string): boolean {
		return this.cooldownRemainingMs(name) === 0;
	}

	isCoolingDown(name: string): boolean {
		return this.cooldownRemainingMs(name) > 0;
	}

	cooldownRemainingMs(name: string): number {
		const until = this.cooldownUntil.get(name);
		if (until === undefined) return 0;
		const remaining = until - this.now();
		if (remaining <= 0) {
			this.cooldownUntil.delete(name);
			return 0;
		}
		return remaining;
	}

	markUnsupported(name: string): void {
		this.cooldownUntil.set(name, this.now() + this.retryAfterMs);
	}

	markSupported(name: string): void {
		this.cooldownUntil.delete(name);
	}

	reset(name?: string): void {
		if (name === undefined) {
			this.cooldownUntil.clear();
			return;
		}
		this.cooldownUntil.delete(name);
	}
}
