<script lang="ts">
  import { onDestroy } from 'svelte';
  import { fly } from 'svelte/transition';
  import CircleAlert from 'lucide-svelte/icons/circle-alert';
  import CircleCheck from 'lucide-svelte/icons/circle-check';
  import Info from 'lucide-svelte/icons/info';
  import X from 'lucide-svelte/icons/x';
  import { cn } from '../utils/cn';
  import {
    clearToastTimers,
    dismissToast,
    getToasts,
    pauseToast,
    resumeToast,
    type ToastKind,
  } from '../toasts.svelte';

  const toasts = $derived(getToasts());
  const icons: Record<ToastKind, typeof CircleCheck> = {
    success: CircleCheck,
    error: CircleAlert,
    info: Info,
  };
  const tones: Record<ToastKind, string> = {
    success: 'border-white/25',
    error: 'border-danger/40',
    info: 'border-border',
  };
  const iconTones: Record<ToastKind, string> = {
    success: 'text-fg',
    error: 'text-danger',
    info: 'text-brand',
  };

  const hovered = new Set<number>();
  const focused = new Set<number>();

  function prefersReducedMotion(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function toastFly(node: Element, params: { y: number; duration: number }) {
    if (prefersReducedMotion()) return { duration: 0 };
    return fly(node, params);
  }

  function syncPause(id: number): void {
    if (hovered.has(id) || focused.has(id)) pauseToast(id);
    else resumeToast(id);
  }

  function onPointerEnter(id: number): void {
    hovered.add(id);
    syncPause(id);
  }
  function onPointerLeave(id: number): void {
    hovered.delete(id);
    syncPause(id);
  }
  function onFocusIn(id: number): void {
    focused.add(id);
    syncPause(id);
  }
  function onFocusOut(id: number, event: FocusEvent): void {
    const current = event.currentTarget as HTMLElement | null;
    const next = event.relatedTarget instanceof Node ? event.relatedTarget : null;
    if (current?.contains(next)) return;
    focused.delete(id);
    syncPause(id);
  }
  function close(id: number): void {
    hovered.delete(id);
    focused.delete(id);
    dismissToast(id);
  }

  onDestroy(() => {
    clearToastTimers();
    hovered.clear();
    focused.clear();
  });
</script>

<div class="fixed right-4 bottom-4 z-[100] grid gap-2.5" aria-live="polite">
  {#each toasts as toast (toast.id)}
    {const Icon = $derived(icons[toast.kind])}
    <div
      class={cn(
        'glass-strong flex w-[min(24rem,calc(100vw-2rem))] items-start gap-2.5 rounded-xl border p-3 shadow-2xl backdrop-blur-xl',
        tones[toast.kind],
      )}
      role={toast.kind === 'error' ? 'alert' : 'status'}
      transition:toastFly={{ y: 12, duration: 220 }}
      onpointerenter={() => onPointerEnter(toast.id)}
      onpointerleave={() => onPointerLeave(toast.id)}
      onfocusin={() => onFocusIn(toast.id)}
      onfocusout={(event) => onFocusOut(toast.id, event)}
    >
      <Icon size={18} class={cn('mt-0.5 shrink-0', iconTones[toast.kind])} aria-hidden="true" />
      <div class="grid min-w-0 flex-1 gap-0.5">
        <strong class="break-words text-[0.82rem] font-semibold">{toast.title}</strong>
        {#if toast.message}
          <span class="break-words text-[0.76rem] leading-snug text-muted">{toast.message}</span>
        {/if}
      </div>
      <button
        class="grid size-7 shrink-0 place-items-center rounded-md text-dim transition hover:bg-white/10 hover:text-fg"
        type="button"
        aria-label={`Dismiss notification: ${toast.title}`}
        onclick={() => close(toast.id)}
      >
        <X size={15} aria-hidden="true" />
      </button>
    </div>
  {/each}
</div>
