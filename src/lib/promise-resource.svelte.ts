/**
 * Client-side bridge for streamed promises returned by SvelteKit server loads.
 * Call `track` from a component `$effect` so a new load result re-subscribes.
 */
export class PromiseResource<T> {
	value = $state.raw<T | null>(null);
	error = $state<unknown>(null);
	loading = $state(true);
	private requestId = 0;

	track(promise: Promise<T>): void {
		const id = ++this.requestId;
		this.loading = true;
		promise.then(
			(value) => {
				if (id !== this.requestId) return;
				this.value = value;
				this.error = null;
				this.loading = false;
			},
			(error) => {
				if (id !== this.requestId) return;
				this.value = null;
				this.error = error;
				this.loading = false;
			},
		);
	}

	/** Apply a live topic update, superseding any pending initial load. */
	set(value: T): void {
		this.requestId += 1;
		this.value = value;
		this.error = null;
		this.loading = false;
	}
}
