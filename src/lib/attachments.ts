import { enhance } from '$app/forms';
import type { SubmitFunction } from '$app/forms';
import type { Attachment } from 'svelte/attachments';

const DEFAULT_UPDATE_OPTIONS = { refreshAll: false, reset: false } as const;

function clearPasswordFields(form: HTMLFormElement): void {
	const inputs = form.querySelectorAll<HTMLInputElement>('input[type="password"]');
	for (const input of inputs) {
		if (!input.value) continue;
		input.value = '';
		input.dispatchEvent(new Event('input', { bubbles: true }));
	}
}

/**
 * Wraps SvelteKit's `enhance` form action as a Svelte attachment. Enhanced
 * forms never trigger a full route refresh or a browser form reset by default;
 * reactive props/topics keep submitted values in sync instead of resetting
 * state-backed inputs to stale DOM defaults. Password fields are cleared after
 * a successful submit. Custom submit callbacks keep their loading behavior
 * while `update()` also defaults to `refreshAll: false` and `reset: false`.
 *
 * Use `enhanceAction` directly for default progressive enhancement, or call
 * `enhanceAttachment(submit)` once in a component to keep a stable attachment.
 */
export function enhanceAttachment(submit?: SubmitFunction): Attachment<HTMLFormElement> {
	const wrappedSubmit: SubmitFunction = async (input) => {
		const callback = await submit?.(input);
		if (!callback) {
			return async ({ update, result, formElement }) => {
				await update(DEFAULT_UPDATE_OPTIONS);
				if (result.type === 'success') clearPasswordFields(formElement);
			};
		}
		return async (options) => {
			const result = await callback({
				...options,
				update: async (updateOptions) => {
					await options.update({ ...DEFAULT_UPDATE_OPTIONS, ...updateOptions });
					if (options.result.type === 'success') clearPasswordFields(options.formElement);
				},
			});
			return result;
		};
	};

	return (form) => {
		const action = enhance(form, wrappedSubmit);
		return () => action?.destroy();
	};
}

export const enhanceAction: Attachment<HTMLFormElement> = enhanceAttachment();
