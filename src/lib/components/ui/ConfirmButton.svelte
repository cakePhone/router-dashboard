<script lang="ts">
  import type { Snippet } from 'svelte';
  import Button from '../Button.svelte';
  import type { ButtonSize, ButtonVariant } from './button-variants';
  import ConfirmDialog from './ConfirmDialog.svelte';

  let {
    title = 'Confirm action',
    message,
    confirmLabel = 'Confirm',
    cancelLabel = 'Cancel',
    confirmTone = 'danger',
    variant = 'danger',
    size = 'md',
    disabled = false,
    loading = false,
    formSubmit = true,
    onclick,
    onconfirm,
    ariaLabel,
    children,
  }: {
    title?: string;
    message: string | ((form: HTMLFormElement | null) => string);
    confirmLabel?: string;
    cancelLabel?: string;
    confirmTone?: 'danger' | 'primary';
    variant?: ButtonVariant;
    size?: ButtonSize;
    disabled?: boolean;
    loading?: boolean;
    formSubmit?: boolean;
    onclick?: (event: MouseEvent) => void;
    onconfirm?: () => void;
    ariaLabel?: string;
    children: Snippet;
  } = $props();

  let open = $state(false);
  let dialogMessage = $state('');
  let trigger: HTMLSpanElement | undefined = $state();
  let pendingForm: HTMLFormElement | null = null;

  function handleClick(event: MouseEvent) {
    if (formSubmit) {
      event.preventDefault();
      const form = trigger?.closest('form') ?? null;
      if (form && !form.reportValidity()) return;
      pendingForm = form;
    } else {
      onclick?.(event);
      pendingForm = null;
    }
    dialogMessage = typeof message === 'function' ? message(pendingForm) : message;
    open = true;
  }

  function handleConfirm() {
    const form = pendingForm;
    pendingForm = null;
    if (formSubmit) {
      form?.requestSubmit();
      return;
    }
    onconfirm?.();
  }
</script>

<span class="contents" bind:this={trigger}>
  <Button
    {variant}
    {size}
    type={formSubmit ? 'submit' : 'button'}
    {disabled}
    {loading}
    {ariaLabel}
    onclick={handleClick}
  >
    {@render children()}
  </Button>
</span>
<ConfirmDialog
  bind:open
  {title}
  message={dialogMessage}
  {confirmLabel}
  {cancelLabel}
  tone={confirmTone}
  onconfirm={handleConfirm}
/>
