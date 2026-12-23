import { liveStore } from './live.svelte';
import { PromiseResource } from './promise-resource.svelte';

/**
 * Reactive value backed by SSR/deferred initial data and full-state topic
 * updates. Topic pushes replace the current value and supersede any pending
 * initial promise. Call during component initialisation.
 */
export function createTopicResource<T>(
	topic: string,
	getInitial: () => T | Promise<T>,
): PromiseResource<T> {
	const resource = new PromiseResource<T>();
	$effect(() => {
		const initial = getInitial();
		resource.track(Promise.resolve().then(() => initial));
	});
	$effect(() => liveStore.onTopic<T>(topic, (data) => resource.set(data)));
	return resource;
}
