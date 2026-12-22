<script lang="ts">
  import { AlertDialog } from 'bits-ui';
  import { buttonVariants } from './button-variants';

  let {
    open = $bindable(false),
    title = 'Confirm action',
    message,
    confirmLabel = 'Confirm',
    cancelLabel = 'Cancel',
    tone = 'danger',
    onconfirm,
  }: {
    open?: boolean;
    title?: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    tone?: 'danger' | 'primary';
    onconfirm?: () => void;
  } = $props();
</script>

<AlertDialog.Root bind:open>
  <AlertDialog.Portal>
    <AlertDialog.Overlay class="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm" />
    <AlertDialog.Content
      class="fixed left-1/2 top-1/2 z-50 grid w-[min(calc(100vw-2rem),28rem)] -translate-x-1/2 -translate-y-1/2 gap-3 rounded-xl border border-border bg-[#1b1b1b] p-5 shadow-2xl"
    >
      <AlertDialog.Title class="text-lg font-medium">{title}</AlertDialog.Title>
      <AlertDialog.Description class="text-sm leading-relaxed text-muted">
        {message}
      </AlertDialog.Description>
      <div class="mt-2 flex justify-end gap-2">
        <AlertDialog.Cancel class={buttonVariants('ghost', 'sm')}>
          {cancelLabel}
        </AlertDialog.Cancel>
        <AlertDialog.Action
          class={buttonVariants(tone, 'sm')}
          onclick={() => {
            open = false;
            onconfirm?.();
          }}
        >
          {confirmLabel}
        </AlertDialog.Action>
      </div>
    </AlertDialog.Content>
  </AlertDialog.Portal>
</AlertDialog.Root>
