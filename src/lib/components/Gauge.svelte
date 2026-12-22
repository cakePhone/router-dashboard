<script lang="ts">
  import { formatPercent } from '../format';
  import { cn } from '../utils/cn';

  let {
    value = 0,
    label = '',
    size = 104,
    tone = 'accent',
    display,
  }: {
    value?: number | null;
    label?: string;
    size?: number;
    tone?: 'accent' | 'success' | 'warn' | 'danger';
    display?: string;
  } = $props();

  const clamped = $derived(Math.max(0, Math.min(1, value ?? 0)));
  const radius = $derived(size / 2 - 8);
  const circumference = $derived(2 * Math.PI * radius);
  const offset = $derived(circumference * (1 - clamped));
  const shown = $derived(display ?? formatPercent(clamped));
</script>

<div
  class="relative grid place-items-center"
  style="width: {size}px; height: {size}px"
  role="img"
  aria-label={`${label}: ${shown}`}
>
  <svg viewBox="0 0 {size} {size}" width={size} height={size} class="absolute inset-0" aria-hidden="true">
    <circle
      class="stroke-white/15"
      cx={size / 2}
      cy={size / 2}
      r={radius}
      fill="none"
      stroke-width="8"
    />
    <circle
      class={cn(
        'fill-none transition-[stroke-dashoffset] duration-700 ease-[var(--ease)]',
        tone === 'success' && 'stroke-success',
        tone === 'warn' && 'stroke-warn',
        tone === 'danger' && 'stroke-danger',
        tone === 'accent' && 'stroke-brand',
      )}
      cx={size / 2}
      cy={size / 2}
      r={radius}
      stroke-width="8"
      stroke-linecap="round"
      stroke-dasharray={circumference}
      stroke-dashoffset={offset}
      transform={`rotate(-90 ${size / 2} ${size / 2})`}
    />
  </svg>
  <div class="relative z-[1] grid gap-0.5 text-center">
    <strong class="font-mono text-base font-medium tabular-nums">{shown}</strong>
    {#if label}
      <span class="font-mono text-[0.625rem] uppercase tracking-[0.06em] text-dim">{label}</span>
    {/if}
  </div>
</div>
