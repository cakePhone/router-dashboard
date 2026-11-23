<script lang="ts">
  import { fly } from 'svelte/transition';
  import CircleAlert from 'lucide-svelte/icons/circle-alert';
  import CircleCheck from 'lucide-svelte/icons/circle-check';
  import Info from 'lucide-svelte/icons/info';
  import X from 'lucide-svelte/icons/x';
  import { dismissToast, getToasts, type ToastKind } from '../toasts.svelte';

  const toasts = $derived(getToasts());
  const icons: Record<ToastKind, typeof CircleCheck> = {
    success: CircleCheck,
    error: CircleAlert,
    info: Info,
  };
</script>

<div class="toast-region" aria-live="polite" aria-atomic="false">
  {#each toasts as toast (toast.id)}
    {@const Icon = icons[toast.kind]}
    <div class="toast toast-{toast.kind}" transition:fly={{ y: 12, duration: 220 }}>
      <Icon size={18} class="toast-icon" />
      <div class="toast-copy">
        <strong>{toast.title}</strong>
        {#if toast.message}<span>{toast.message}</span>{/if}
      </div>
      <button
        class="toast-close"
        aria-label="Dismiss notification"
        onclick={() => dismissToast(toast.id)}
      >
        <X size={15} />
      </button>
    </div>
  {/each}
</div>

<style>
  .toast-region {
    position: fixed;
    right: 1rem;
    bottom: 1rem;
    z-index: 100;
    display: grid;
    gap: 0.55rem;
    width: min(390px, calc(100vw - 2rem));
    pointer-events: none;
  }

  .toast {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 0.65rem;
    align-items: start;
    padding: 0.8rem 0.85rem;
    border: 1px solid var(--border);
    border-left: 3px solid var(--toast-color, var(--accent));
    border-radius: 0.95rem;
    background: var(--surface-strong);
    box-shadow: var(--shadow);
    backdrop-filter: blur(18px) saturate(140%);
    pointer-events: auto;
  }

  .toast-success {
    --toast-color: var(--success);
  }

  .toast-error {
    --toast-color: var(--danger);
  }

  .toast-info {
    --toast-color: var(--accent);
  }

  .toast-icon {
    margin-top: 0.1rem;
    color: var(--toast-color);
  }

  .toast-copy {
    display: grid;
    gap: 0.15rem;
    min-width: 0;
  }

  .toast-copy strong {
    font-size: 0.88rem;
    font-weight: 650;
  }

  .toast-copy span {
    color: var(--text-muted);
    font-size: 0.8rem;
    overflow-wrap: anywhere;
  }

  .toast-close {
    display: grid;
    width: 26px;
    height: 26px;
    padding: 0;
    place-items: center;
    border: 1px solid transparent;
    border-radius: 0.5rem;
    background: transparent;
    color: var(--text-dim);
    transition:
      background 0.15s ease,
      color 0.15s ease;
  }

  .toast-close:hover {
    background: var(--surface-soft);
    color: var(--text);
  }

  @media (max-width: 980px) {
    .toast-region {
      right: 0.75rem;
      bottom: 92px;
      left: 0.75rem;
      width: auto;
    }
  }
</style>
