import type { ApiError } from './types';
import { pushToast } from './toasts.svelte';

export interface ActionFeedback {
	success?: string;
	error?: ApiError;
}

/** Surfaces SvelteKit action results as toasts exactly once per response. */
export function useActionToast(getForm: () => ActionFeedback | null): void {
	let handled: ActionFeedback | null = null;

	$effect(() => {
		const action = getForm();
		if (!action || action === handled) return;
		handled = action;
		if (action.success) pushToast('success', action.success);
		if (action.error) pushToast('error', action.error.message, action.error.hint);
	});
}
