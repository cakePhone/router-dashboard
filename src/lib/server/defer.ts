/**
 * SvelteKit streams promises returned from server load functions. Scheduling
 * synchronous SQLite reads on the next timer turn lets the page shell flush
 * before the queries run, instead of blocking the whole response.
 */
export function defer<T>(fn: () => T): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		setTimeout(() => {
			try {
				resolve(fn());
			} catch (error) {
				reject(error);
			}
		}, 0);
	});
}
