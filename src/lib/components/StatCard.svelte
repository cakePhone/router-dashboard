<script lang="ts">
  import type { Snippet } from 'svelte';
  import GlassPanel from './GlassPanel.svelte';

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
    tone?: 'default' | 'accent' | 'success' | 'warn' | 'danger';
    children?: Snippet;
    class?: string;
  } = $props();
</script>

<GlassPanel class="stat-card {className}" padding="md">
  <div class="stat-head">
    <span class="stat-label">{label}</span>
    {#if icon}<span class="stat-icon" data-tone={tone}>{@render icon()}</span>{/if}
  </div>
  <div class="stat-value" data-tone={tone}>
    <strong>{value}</strong>
    {#if unit}<span class="unit">{unit}</span>{/if}
  </div>
  {#if hint}<p class="stat-hint">{hint}</p>{/if}
  {#if children}<div class="stat-extra">{@render children()}</div>{/if}
</GlassPanel>

<style>
  :global(.stat-card) {
    display: grid;
    gap: 0.45rem;
    min-width: 0;
    height: 100%;
  }

  .stat-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .stat-label {
    color: var(--text-dim);
    font-family: var(--font-mono);
    font-size: 0.6875rem;
    font-weight: 400;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .stat-icon {
    display: grid;
    width: 28px;
    height: 28px;
    place-items: center;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: rgb(255 255 255 / 0.06);
    color: var(--text-muted);
  }

  .stat-icon :global(svg) {
    width: 16px;
    height: 16px;
  }

  .stat-icon[data-tone='accent'] {
    color: var(--accent);
    border-color: color-mix(in oklch, var(--accent) 30%, transparent);
  }

  .stat-icon[data-tone='success'] {
    color: var(--success);
    border-color: color-mix(in oklch, var(--success) 30%, transparent);
  }

  .stat-icon[data-tone='warn'] {
    color: var(--warn);
    border-color: color-mix(in oklch, var(--warn) 30%, transparent);
  }

  .stat-icon[data-tone='danger'] {
    color: var(--danger);
    border-color: color-mix(in oklch, var(--danger) 30%, transparent);
  }

  .stat-value {
    display: flex;
    align-items: baseline;
    gap: 0.35rem;
    min-width: 0;
  }

  .stat-value strong {
    overflow: hidden;
    font-family: var(--font-mono);
    font-size: 1.75rem;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .stat-value[data-tone='accent'] strong {
    color: var(--accent);
  }

  .stat-value[data-tone='success'] strong {
    color: var(--success);
  }

  .stat-value[data-tone='warn'] strong {
    color: var(--warn);
  }

  .stat-value[data-tone='danger'] strong {
    color: var(--danger);
  }

  .unit {
    color: var(--text-dim);
    font-family: var(--font-mono);
    font-size: 0.75rem;
    font-weight: 400;
  }

  .stat-hint {
    color: var(--text-dim);
    font-size: 0.75rem;
  }

  .stat-extra {
    margin-top: 0.25rem;
  }
</style>
