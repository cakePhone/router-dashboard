<script lang="ts">
  import { signalLabel, signalTone } from '../format';
  import { cn } from '../utils/cn';

  let {
    level = 0,
    label,
    showLabel = true,
    size = 'md',
  }: {
    level?: number;
    label?: string;
    showLabel?: boolean;
    size?: 'sm' | 'md' | 'lg';
  } = $props();

  const bars = [1, 2, 3, 4, 5];
  const tone = $derived(signalTone(level));
  const accessibleLabel = $derived(label ?? `Signal: ${signalLabel(level)}`);
</script>

<div class="inline-flex items-end gap-2" role="img" aria-label={accessibleLabel}>
  <div
    class={cn(
      'flex items-end',
      size === 'sm' && 'h-4 gap-[2px]',
      size === 'md' && 'h-[22px] gap-[3px]',
      size === 'lg' && 'h-[30px] gap-1',
      tone === 'success' && 'text-success',
      tone === 'warn' && 'text-warn',
      tone === 'danger' && 'text-danger',
      tone !== 'success' && tone !== 'warn' && tone !== 'danger' && 'text-brand',
    )}
    aria-hidden="true"
  >
    {#each bars as bar}
      <span
        class={cn(
          'rounded-full transition-[background,height] duration-200',
          size === 'sm' ? 'w-[3px]' : size === 'lg' ? 'w-1.5' : 'w-1',
          bar <= level ? 'bg-current' : 'bg-dim/30',
        )}
        style="--bar: {bar}; height: {size === 'sm'
          ? `calc(4px + var(--bar) * 2.2px)`
          : size === 'lg'
            ? `calc(7px + var(--bar) * 4.4px)`
            : `calc(5px + var(--bar) * 3.2px)`}"
      ></span>
    {/each}
  </div>
  {#if showLabel}
    <span
      class={cn(
        'font-mono tracking-[0.02em] text-muted',
        size === 'sm' && 'text-[0.72rem]',
        size === 'md' && 'text-[0.6875rem]',
        size === 'lg' && 'text-[0.85rem]',
      )}
    >
      {label ?? signalLabel(level)}
    </span>
  {/if}
</div>
