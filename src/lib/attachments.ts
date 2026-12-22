import { enhance } from '$app/forms';
import type { SubmitFunction } from '$app/forms';
import type { Attachment } from 'svelte/attachments';

/**
 * Wraps SvelteKit's `enhance` form action as a Svelte attachment.
 * Use `enhanceAction` directly for default progressive enhancement, or call
 * `enhanceAttachment(submit)` once in a component to keep a stable attachment.
 */
export function enhanceAttachment(submit?: SubmitFunction): Attachment<HTMLFormElement> {
	return (form) => {
		const action = enhance(form, submit);
		return () => action?.destroy();
	};
}

export const enhanceAction: Attachment<HTMLFormElement> = enhanceAttachment();
