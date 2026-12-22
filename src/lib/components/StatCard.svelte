<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '../utils/cn';
  import GlassPanel from './GlassPanel.svelte';

  type Tone = 'default' | 'accent' | 'success' | 'warn' | 'danger';

  let {
    label,
    value,
    unit,
    hint,
    icon,
    tone = 'default',
    children,
    class: className = '',
  }: {
    label: string;
    value: string;
    unit?: string;
    hint?: string;
    icon?: Snippet;
    tone?: Tone;
    children?: Snippet;
    class?: string;
  } = $props();

  const iconTones: Record<Tone, string> = {
    default: 'border-border text-muted',
    accent: 'border-brand/30 text-brand',
    success: 'border-white/30 text-fg',
    warn: 'border-warn/30 text-warn',
    danger: 'border-danger/30 text-danger',
  };
  const valueTones: Record<Tone, string> = {
    default: '',
    accent: 'text-brand',
    success: 'text-fg',
    warn: 'text-warn',
    danger: 'text-danger',
  };
</script>

<GlassPanel padding="md" class={cn('grid min-w-0 gap-2', className)}>
  <div class="flex items-center justify-between gap-3">
    <span class="font-mono text-[0.6875rem] uppercase tracking-[0.06em] text-dim">{label}</span>
    {#if icon}
      <span
        class={cn(
          'grid size-7 place-items-center rounded border bg-white/6 [&_svg]:size-4',
          iconTones[tone],
        )}
      >
        {@render icon()}
      </span>
    {/if}
  </div>
  <div class={cn('flex min-w-0 items-baseline gap-1.5', valueTones[tone])}>
    <strong class="overflow-hidden text-ellipsis whitespace-nowrap font-mono text-[1.75rem] font-medium tabular-nums">
      {value}
    </strong>
    {#if unit}<span class="font-mono text-xs text-dim">{unit}</span>{/if}
  </div>
  {#if hint}<p class="text-[0.76rem] leading-snug text-dim">{hint}</p>{/if}
  {#if children}<div class="grid gap-2">{@render children()}</div>{/if}
</GlassPanel>
