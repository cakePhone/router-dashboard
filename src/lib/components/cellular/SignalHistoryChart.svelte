<script lang="ts">
  import type { SignalSample } from '../../types';

  type SignalMetric = 'rsrp' | 'rsrq' | 'snr';

  interface SeriesPoint {
    sample: SignalSample;
    value: number;
    x: number;
    y: number;
  }

  interface SeriesStats {
    latest: number | null;
    min: number | null;
    max: number | null;
    avg: number | null;
    minBound: number;
    maxBound: number;
  }

  let {
    samples,
    metric,
    label,
    unit,
    stroke = 'var(--accent)',
    fill = 'var(--accent)',
    emptyMessage = 'No values in the last 24 hours.',
    maxPoints = 96,
    chartHeight = 56,
  }: {
    samples: SignalSample[];
    metric: SignalMetric;
    label: string;
    unit: string;
    stroke?: string;
    fill?: string;
    emptyMessage?: string;
    maxPoints?: number;
    chartHeight?: number;
  } = $props();

  const VIEW_WIDTH = 120;

  const timeFormatter = new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  });

  function formatSampleTime(t: number): string {
    const date = new Date(t);
    return Number.isNaN(date.getTime()) ? '—' : timeFormatter.format(date);
  }

  function sampleIso(t: number): string | undefined {
    const date = new Date(t);
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
  }

  const clean = $derived.by(() => {
    const result: Array<{ sample: SignalSample; value: number }> = [];
    for (const sample of samples) {
      const value = sample[metric];
      if (value !== null && Number.isFinite(value)) {
        result.push({ sample, value });
      }
    }
    return result;
  });

  const stats: SeriesStats = $derived.by(() => {
    if (clean.length === 0) {
      return {
        latest: null,
        min: null,
        max: null,
        avg: null,
        minBound: 0,
        maxBound: 1,
      };
    }
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    for (const entry of clean) {
      if (entry.value < min) min = entry.value;
      if (entry.value > max) max = entry.value;
      sum += entry.value;
    }
    const pad = min === max ? 1 : (max - min) * 0.08;
    return {
      latest: clean[clean.length - 1].value,
      min,
      max,
      avg: sum / clean.length,
      minBound: min - pad,
      maxBound: max + pad,
    };
  });

  const points: SeriesPoint[] = $derived.by(() => {
    if (clean.length === 0) return [];
    const sampled =
      clean.length <= maxPoints
        ? clean
        : Array.from(
            { length: maxPoints },
            (_, index) => clean[Math.round((index * (clean.length - 1)) / (maxPoints - 1))],
          );
    const display = sampled.length === 1 ? [sampled[0], sampled[0]] : sampled;
    const range = stats.maxBound - stats.minBound || 1;
    return display.map(({ sample, value }, index) => ({
      sample,
      value,
      x: (index / Math.max(1, display.length - 1)) * VIEW_WIDTH,
      y: chartHeight - ((value - stats.minBound) / range) * chartHeight,
    }));
  });

  const polylinePoints = $derived(
    points.map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(' '),
  );
  const areaPoints = $derived(
    points.length > 0 ? `0,${chartHeight} ${polylinePoints} ${VIEW_WIDTH},${chartHeight}` : '',
  );

  let wrapper: HTMLDivElement | undefined = $state();
  let tooltip: HTMLDivElement | undefined = $state();
  let activeIndex = $state<number | null>(null);
  let hovering = $state(false);
  let keyboardFocused = $state(false);
  let touchPinned = $state(false);

  const safeIndex = $derived.by(() => {
    if (activeIndex === null || points.length === 0) return null;
    return Math.min(Math.max(activeIndex, 0), points.length - 1);
  });
  const activePoint = $derived(safeIndex === null ? null : points[safeIndex]);

  const activeLeft = $derived(
    activePoint ? `${(activePoint.x / VIEW_WIDTH) * 100}%` : '0%',
  );
  const activeTop = $derived(
    activePoint ? `${(activePoint.y / chartHeight) * 100}%` : '0%',
  );
  const liveText = $derived.by(() => {
    if (!activePoint) return '';
    const sample = activePoint.sample;
    const parts = [
      `${label} ${activePoint.value} ${unit}`,
      `at ${formatSampleTime(sample.t)}`,
    ];
    if (metric !== 'rsrq' && sample.rsrq !== null) {
      parts.push(`RSRQ ${sample.rsrq} dB`);
    }
    if (sample.signalLevel !== null) {
      parts.push(`signal level ${sample.signalLevel} of 5`);
    }
    return parts.join(', ');
  });

  function selectFromClientX(clientX: number): void {
    if (!wrapper || points.length === 0) return;
    const rect = wrapper.getBoundingClientRect();
    if (rect.width <= 0) return;
    const fraction = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    activeIndex = Math.round(fraction * (points.length - 1));
  }

  function handlePointerDown(event: PointerEvent): void {
    if (points.length === 0) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    keyboardFocused = false;
    touchPinned = event.pointerType === 'touch';
    hovering = event.pointerType !== 'touch';
    selectFromClientX(event.clientX);
  }

  function handlePointerMove(event: PointerEvent): void {
    if (points.length === 0) return;
    if (event.pointerType === 'touch' && !touchPinned) return;
    if (event.pointerType !== 'touch') hovering = true;
    selectFromClientX(event.clientX);
  }

  function handlePointerLeave(event: PointerEvent): void {
    if (event.pointerType === 'touch') return;
    hovering = false;
    if (!keyboardFocused) {
      activeIndex = null;
    }
  }

  function handlePointerCancel(event: PointerEvent): void {
    if (event.pointerType !== 'touch') return;
    touchPinned = false;
    if (!keyboardFocused) {
      activeIndex = null;
    }
  }

  function handleFocus(): void {
    if (points.length === 0) return;
    if (activeIndex === null) {
      activeIndex = points.length - 1;
      keyboardFocused = true;
    }
  }

  function handleBlur(): void {
    keyboardFocused = false;
    touchPinned = false;
    if (!hovering) {
      activeIndex = null;
    }
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (points.length === 0) return;
    if (event.key === 'Escape') {
      activeIndex = null;
      touchPinned = false;
      return;
    }
    const count = points.length;
    let next: number | null = null;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      next = activeIndex === null ? count - 2 : activeIndex - 1;
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      next = activeIndex === null ? count - 1 : activeIndex + 1;
    } else if (event.key === 'Home') {
      next = 0;
    } else if (event.key === 'End') {
      next = count - 1;
    }
    if (next === null) return;
    event.preventDefault();
    keyboardFocused = true;
    touchPinned = false;
    activeIndex = Math.min(count - 1, Math.max(0, next));
  }

  function handleWindowPointerDown(event: PointerEvent): void {
    if (!touchPinned) return;
    const target = event.target;
    if (wrapper && target instanceof Node && wrapper.contains(target)) return;
    touchPinned = false;
    if (!keyboardFocused) {
      activeIndex = null;
    }
  }

  function updateTooltipPosition(): void {
    if (!wrapper || !tooltip || !activePoint) return;
    const wrapperRect = wrapper.getBoundingClientRect();
    const tooltipRect = tooltip.getBoundingClientRect();
    const pointX = wrapperRect.left + (activePoint.x / VIEW_WIDTH) * wrapperRect.width;
    const pointY = wrapperRect.top + (activePoint.y / chartHeight) * wrapperRect.height;
    const margin = 8;
    const maxLeft = Math.max(margin, window.innerWidth - tooltipRect.width - margin);
    const left = Math.min(Math.max(margin, pointX - tooltipRect.width / 2), maxLeft);
    let top = pointY - tooltipRect.height - 12;
    if (top < margin) {
      top = Math.min(
        Math.max(margin, window.innerHeight - tooltipRect.height - margin),
        pointY + 14,
      );
    }
    tooltip.style.left = `${Math.round(left)}px`;
    tooltip.style.top = `${Math.round(Math.max(margin, top))}px`;
  }

  $effect(() => {
    const element = tooltip;
    const point = activePoint;
    if (!element) return;
    if (!point) {
      if (element.matches(':popover-open')) element.hidePopover();
      return;
    }
    if (!element.matches(':popover-open')) {
      try {
        element.showPopover();
      } catch {
        return;
      }
    }
    updateTooltipPosition();
  });

  function handleViewportChange(): void {
    if (activePoint) updateTooltipPosition();
  }
</script>

<svelte:window
  onpointerdown={handleWindowPointerDown}
  onresize={handleViewportChange}
  onscroll={handleViewportChange}
/>

<div class="grid gap-[0.55rem] rounded-xl border border-border bg-surface-soft/55 px-3 py-[0.7rem]">
  <div class="flex items-center justify-between gap-2.5">
    <span class="font-mono text-[0.65rem] uppercase tracking-[0.08em] text-dim">{label}</span>
    <strong class="font-mono text-[0.85rem]">
      {stats.latest !== null ? `${stats.latest} ${unit}` : '—'}
    </strong>
  </div>

  {#if points.length > 0}
    <div
      bind:this={wrapper}
      class="relative rounded-md select-none"
      style="touch-action: pan-y;"
      role="slider"
      aria-orientation="horizontal"
      aria-valuemin={0}
      aria-valuemax={Math.max(0, points.length - 1)}
      aria-valuenow={safeIndex ?? Math.max(0, points.length - 1)}
      aria-valuetext={activePoint ? liveText : `${label} history over the last 24 hours`}
      tabindex="0"
      aria-label={`${label} history over the last 24 hours. Focus or hover to inspect samples; use the left and right arrow keys to move between them.`}
      onpointerdown={handlePointerDown}
      onpointermove={handlePointerMove}
      onpointerleave={handlePointerLeave}
      onpointercancel={handlePointerCancel}
      onfocus={handleFocus}
      onblur={handleBlur}
      onkeydown={handleKeydown}
    >
      <svg
        class="block w-full"
        style="height: {chartHeight}px"
        viewBox="0 0 {VIEW_WIDTH} {chartHeight}"
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable="false"
      >
        <polygon points={areaPoints} {fill} opacity="0.13" />
        <polyline
          points={polylinePoints}
          fill="none"
          {stroke}
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          vector-effect="non-scaling-stroke"
        />
      </svg>

      {#if activePoint}
        <div
          class="pointer-events-none absolute top-0 bottom-0 w-px -translate-x-1/2 opacity-55"
          style="left: {activeLeft}; background: {stroke};"
          aria-hidden="true"
        ></div>
        <span
          class="pointer-events-none absolute z-10 size-[9px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
          style="left: {activeLeft}; top: {activeTop}; background: {stroke}; border-color: var(--bg);"
          aria-hidden="true"
        ></span>
        <div
          bind:this={tooltip}
          popover="manual"
          role="tooltip"
          class="pointer-events-none fixed inset-auto z-50 m-0 w-max max-w-[min(18rem,calc(100vw-1rem))] rounded-lg border border-border-strong bg-[#1b1b1b] px-2.5 py-1.5 text-left shadow-[0_12px_30px_-14px_rgb(0_0_0/0.95)]"
        >
          <time
            class="block font-mono text-[0.6rem] leading-tight tracking-[0.04em] text-dim"
            datetime={sampleIso(activePoint.sample.t)}
          >
            {formatSampleTime(activePoint.sample.t)}
          </time>
          <div class="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 font-mono">
            <span class="text-[0.6rem] uppercase tracking-[0.08em] text-dim">{label}</span>
            <strong class="text-[0.78rem] text-fg">{activePoint.value} {unit}</strong>
          </div>
          {#if (metric !== 'rsrq' && activePoint.sample.rsrq !== null) || activePoint.sample.signalLevel !== null}
            <div
              class="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[0.62rem] text-dim"
            >
              {#if metric !== 'rsrq' && activePoint.sample.rsrq !== null}
                <span>RSRQ {activePoint.sample.rsrq} dB</span>
              {/if}
              {#if activePoint.sample.signalLevel !== null}
                <span>Level {activePoint.sample.signalLevel}/5</span>
              {/if}
            </div>
          {/if}
        </div>
      {/if}

      <span class="sr-only" role="status" aria-live="polite" aria-atomic="true">{liveText}</span>
    </div>

    <div class="flex items-center justify-between gap-2.5 font-mono text-[0.66rem] text-dim">
      <span>{stats.min?.toFixed(0) ?? '—'}</span>
      <span class="text-muted">avg {stats.avg?.toFixed(1) ?? '—'} {unit}</span>
      <span>{stats.max?.toFixed(0) ?? '—'}</span>
    </div>
  {:else}
    <p class="my-2 text-[0.75rem] text-dim">{emptyMessage}</p>
  {/if}
</div>
