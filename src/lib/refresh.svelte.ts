import { invalidateAll } from '$app/navigation';

/** Shared refresh controller for route pages and chrome. */
export function createRefresher() {
	let refreshing = $state(false);

	async function refresh() {
		refreshing = true;
		try {
			await invalidateAll();
		} finally {
			refreshing = false;
		}
	}

	return {
		get refreshing() {
			return refreshing;
		},
		refresh,
	};
}
