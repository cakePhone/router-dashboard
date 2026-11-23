<script lang="ts">
  import { formatPercent } from '../format';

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
  class="gauge"
  style="--size: {size}px"
  data-tone={tone}
  role="img"
  aria-label={`${label}: ${shown}`}
>
  <svg viewBox="0 0 {size} {size}" width={size} height={size} aria-hidden="true">
    <circle class="track" cx={size / 2} cy={size / 2} r={radius} fill="none" stroke-width="8" />
    <circle
      class="value"
      cx={size / 2}
      cy={size / 2}
      r={radius}
      fill="none"
      stroke-width="8"
      stroke-linecap="round"
      stroke-dasharray={circumference}
      stroke-dashoffset={offset}
      transform={`rotate(-90 ${size / 2} ${size / 2})`}
    />
  </svg>
  <div class="center">
    <strong>{shown}</strong>
    {#if label}<span>{label}</span>{/if}
  </div>
</div>

<style>
  .gauge {
    position: relative;
    display: grid;
    width: var(--size);
    height: var(--size);
    place-items: center;
  }

  svg {
    position: absolute;
    inset: 0;
  }

  .track {
    stroke: rgb(255 255 255 / 0.15);
  }

  .value {
    stroke: var(--gauge-color, var(--accent));
    transition: stroke-dashoffset 0.6s var(--ease);
  }

  .gauge[data-tone='success'] {
    --gauge-color: var(--success);
  }

  .gauge[data-tone='warn'] {
    --gauge-color: var(--warn);
  }

  .gauge[data-tone='danger'] {
    --gauge-color: var(--danger);
  }

  .center {
    position: relative;
    z-index: 1;
    display: grid;
    gap: 0.1rem;
    text-align: center;
  }

  .center strong {
    font-family: var(--font-mono);
    font-size: 1rem;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }

  .center span {
    color: var(--text-dim);
    font-family: var(--font-mono);
    font-size: 0.625rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
</style>
