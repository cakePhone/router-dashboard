import { liveStore } from './live.svelte';
import { PromiseResource } from './promise-resource.svelte';
import type { ApiError, Result, RouterSnapshot } from './types';

/**
 * Tracks the streamed router snapshot and overlays live SSE updates on top.
 * Must be called during component initialization.
 */
export function createSnapshotResource(
	getServerSnapshot: () => Promise<Result<RouterSnapshot>>,
	fallbackMessage = 'Router snapshot failed.',
) {
	const resource = new PromiseResource<Result<RouterSnapshot>>();
	$effect(() => resource.track(getServerSnapshot()));

	const result = $derived(resource.value);
	const dataError = $derived.by((): ApiError | null => {
		if (result && !result.ok) return result.error;
		if (resource.error) {
			return {
				code: 'network',
				message: resource.error instanceof Error ? resource.error.message : fallbackMessage,
			};
		}
		return null;
	});
	const snapshot = $derived(liveStore.snapshot ?? (result?.ok ? result.data : null));

	return {
		get snapshot() {
			return snapshot;
		},
		get dataError() {
			return dataError;
		},
	};
}
