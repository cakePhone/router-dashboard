<script lang="ts">
  import { signalLabel, signalTone } from '../format';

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

<div class="signal signal-{size}" role="img" aria-label={accessibleLabel}>
  <div class="bars" data-tone={tone} aria-hidden="true">
    {#each bars as bar}
      <span class="bar" class:active={bar <= level} style="--bar: {bar}"></span>
    {/each}
  </div>
  {#if showLabel}<span class="label">{label ?? signalLabel(level)}</span>{/if}
</div>

<style>
  .signal {
    display: inline-flex;
    align-items: flex-end;
    gap: 0.5rem;
  }

  .bars {
    display: flex;
    align-items: flex-end;
    gap: 3px;
    height: 22px;
  }

  .bar {
    width: 4px;
    height: calc(5px + var(--bar) * 3.2px);
    border-radius: 999px;
    background: color-mix(in oklch, var(--text-dim) 28%, transparent);
    transition:
      background 0.2s ease,
      height 0.2s ease;
  }

  .bar.active {
    background: var(--signal-color, var(--accent));
    box-shadow: 0 0 10px color-mix(in oklch, var(--signal-color, var(--accent)) 45%, transparent);
  }

  .bars[data-tone='success'] {
    --signal-color: var(--success);
  }

  .bars[data-tone='warn'] {
    --signal-color: var(--warn);
  }

  .bars[data-tone='danger'] {
    --signal-color: var(--danger);
  }

  .label {
    color: var(--text-muted);
    font-size: 0.78rem;
  }

  .signal-sm .bars {
    height: 16px;
    gap: 2px;
  }

  .signal-sm .bar {
    width: 3px;
    height: calc(4px + var(--bar) * 2.2px);
  }

  .signal-sm .label {
    font-size: 0.72rem;
  }

  .signal-lg .bars {
    height: 30px;
    gap: 4px;
  }

  .signal-lg .bar {
    width: 6px;
    height: calc(7px + var(--bar) * 4.4px);
  }

  .signal-lg .label {
    font-size: 0.85rem;
  }
</style>
