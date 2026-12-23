<script module lang="ts">
  export interface TrafficChartPoint {
    t?: number;
    label?: string;
    value?: number | null;
    rx?: number | null;
    tx?: number | null;
  }
</script>

<script lang="ts">
  let {
    points,
    values,
    mode = 'line',
    title = 'Traffic chart',
    ariaLabel,
    emptyMessage = 'No data available yet.',
    height = 220,
    rxLabel = 'Download',
    txLabel = 'Upload',
    formatValue,
    formatLabel,
    showLegend = true,
  }: {
    points?: TrafficChartPoint[];
    values?: Array<number | null>;
    mode?: 'line' | 'bar';
    title?: string;
    ariaLabel?: string;
    emptyMessage?: string;
    height?: number;
    rxLabel?: string;
    txLabel?: string;
    formatValue?: (value: number) => string;
    formatLabel?: (point: TrafficChartPoint, index: number) => string;
    showLegend?: boolean;
  } = $props();

  type SeriesKey = 'rx' | 'tx' | 'value';

  interface ChartSeries {
    key: SeriesKey;
    label: string;
    color: string;
  }

  interface LineGeometry extends ChartSeries {
    path: string;
    area: string;
    last: { x: number; y: number; value: number } | null;
  }

  interface BarGeometry {
    x: number;
    y: number;
    width: number;
    height: number;
    value: number;
    title: string;
  }

  interface AxisTick {
    x: number;
    y: number;
    label: string;
    anchor: 'start' | 'middle' | 'end';
  }

  let container: HTMLDivElement | undefined = $state();
  let measuredWidth = $state(0);

  $effect(() => {
    if (!container) return;
    let lastWidth = -1;
    const update = () => {
      const next = container?.clientWidth ?? 0;
      if (next === lastWidth) return;
      lastWidth = next;
      measuredWidth = next;
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(container);
    return () => observer.disconnect();
  });

  let plot: HTMLDivElement | undefined = $state();
  let tooltip: HTMLDivElement | undefined = $state();
  let activeIndex = $state<number | null>(null);
  let hovering = $state(false);
  let keyboardFocused = $state(false);
  let touchPinned = $state(false);

  const WIDTH = 720;
  const compact = $derived(measuredWidth > 0 && measuredWidth < 480);
  const width = $derived(measuredWidth > 0 ? Math.max(260, Math.round(measuredWidth)) : WIDTH);
  const pad = $derived(
    compact
      ? { top: 14, right: 12, bottom: 24, left: 60 }
      : { top: 16, right: 18, bottom: 30, left: 58 },
  );
  const Y_FRACTIONS = [0, 0.25, 0.5, 0.75, 1];

  const compactFormatter = new Intl.NumberFormat('en', {
    notation: 'compact',
    maximumFractionDigits: 1,
  });
  const timeFormatter = new Intl.DateTimeFormat('en', {
    hour: 'numeric',
    minute: '2-digit',
  });
  const dayFormatter = new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
  });
  const tooltipTimeFormatter = new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  });

  const rawPoints: TrafficChartPoint[] = $derived.by(() => {
    if (points && points.length > 0) return points;
    if (values && values.length > 0) return values.map((value) => ({ value }));
    return [];
  });

  const hasValue = $derived(rawPoints.some((point) => point.value !== undefined));
  const isDual = $derived(
    !hasValue &&
      rawPoints.some((point) => point.rx !== undefined || point.tx !== undefined),
  );

  const series: ChartSeries[] = $derived.by(() => {
    if (mode === 'bar' || !isDual) {
      return [{ key: 'value', label: title, color: 'var(--accent)' }];
    }
    return [
      { key: 'rx', label: rxLabel, color: 'var(--accent)' },
      { key: 'tx', label: txLabel, color: 'var(--accent-2)' },
    ];
  });

  function valueOf(point: TrafficChartPoint, key: SeriesKey): number | null {
    const raw = key === 'value' ? point.value : point[key];
    if (raw === undefined || raw === null || !Number.isFinite(raw) || raw < 0) {
      return null;
    }
    return raw;
  }

  function selectTickIndices(count: number, maxTicks = 5): number[] {
    if (count <= 0) return [];
    if (count <= maxTicks) {
      return Array.from({ length: count }, (_, index) => index);
    }
    const indices = new Set<number>();
    for (let i = 0; i < maxTicks; i += 1) {
      indices.add(Math.round((i * (count - 1)) / (maxTicks - 1)));
    }
    return Array.from(indices).sort((a, b) => a - b);
  }

  function xLabel(
    point: TrafficChartPoint,
    index: number,
    minT: number,
    maxT: number,
  ): string {
    if (formatLabel) return formatLabel(point, index);
    if (point.label) return point.label;
    if (typeof point.t === 'number' && Number.isFinite(point.t)) {
      const date = new Date(point.t);
      if (Number.isNaN(date.getTime())) return String(index + 1);
      return maxT - minT > 36 * 3600_000
        ? dayFormatter.format(date)
        : timeFormatter.format(date);
    }
    return String(index + 1);
  }

  const allValues: number[] = $derived.by(() => {
    const collected: number[] = [];
    for (const point of rawPoints) {
      for (const item of series) {
        const value = valueOf(point, item.key);
        if (value !== null) collected.push(value);
      }
    }
    return collected;
  });

  const hasData = $derived(allValues.length > 0);

  const yMax = $derived.by(() => {
    let max = 0;
    for (const value of allValues) {
      if (value > max) max = value;
    }
    return max > 0 ? max * 1.1 : 1;
  });

  const chart = $derived.by(() => {
    const chartHeight = Math.max(140, height);
    const innerW = width - pad.left - pad.right;
    const innerH = Math.max(40, chartHeight - pad.top - pad.bottom);
    const baseY = pad.top + innerH;
    const count = rawPoints.length;

    let hasTime = false;
    let minT = Infinity;
    let maxT = -Infinity;
    for (const point of rawPoints) {
      if (typeof point.t === 'number' && Number.isFinite(point.t)) {
        hasTime = true;
        if (point.t < minT) minT = point.t;
        if (point.t > maxT) maxT = point.t;
      }
    }
    if (!hasTime) {
      minT = 0;
      maxT = 0;
    }

    const lineXs = rawPoints.map((point, index) => {
      if (hasTime && typeof point.t === 'number' && Number.isFinite(point.t)) {
        if (maxT > minT) {
          return pad.left + ((point.t - minT) / (maxT - minT)) * innerW;
        }
        return pad.left + innerW / 2;
      }
      if (count <= 1) return pad.left + innerW / 2;
      return pad.left + (index / (count - 1)) * innerW;
    });

    const slot = innerW / Math.max(1, count);
    const barWidth = mode === 'bar' ? Math.max(1, Math.min(slot * 0.72, 34)) : 0;
    const barCenters = rawPoints.map((_, index) => pad.left + (index + 0.5) * slot);
    const centers = mode === 'bar' ? barCenters : lineXs;

    const yTicks = Y_FRACTIONS.map((fraction) => {
      const value = yMax * fraction;
      return {
        y: pad.top + innerH * (1 - fraction),
        value,
        label: formatValue ? formatValue(value) : compactFormatter.format(value),
      };
    });

    const bars: BarGeometry[] =
      mode === 'bar'
        ? rawPoints.map((point, index) => {
            const value = valueOf(point, 'value') ?? 0;
            const barHeight = Math.max(0, (value / yMax) * innerH);
            return {
              x: pad.left + index * slot + (slot - barWidth) / 2,
              y: baseY - barHeight,
              width: barWidth,
              height: barHeight,
              value,
              title: `${xLabel(point, index, minT, maxT)}: ${
                formatValue ? formatValue(value) : compactFormatter.format(value)
              }`,
            };
          })
        : [];

    const lines: LineGeometry[] =
      mode === 'line'
        ? series.map((item) => {
            const coords: Array<{ x: number; y: number; value: number } | null> =
              rawPoints.map((point, index) => {
                const value = valueOf(point, item.key);
                if (value === null) return null;
                return {
                  x: lineXs[index],
                  y: baseY - (value / yMax) * innerH,
                  value,
                };
              });

            let path = '';
            let penDown = false;
            for (const coord of coords) {
              if (coord === null) {
                penDown = false;
                continue;
              }
              path += `${penDown ? 'L' : 'M'}${coord.x.toFixed(2)},${coord.y.toFixed(2)} `;
              penDown = true;
            }
            path = path.trim();

            const validCoords = coords.filter(
              (coord): coord is { x: number; y: number; value: number } => coord !== null,
            );
            const last = validCoords.length > 0 ? validCoords[validCoords.length - 1] : null;

            let area = '';
            if (coords.length > 1 && validCoords.length === coords.length) {
              const first = validCoords[0];
              const lastPoint = validCoords[validCoords.length - 1];
              const segments = validCoords
                .map((coord) => `L${coord.x.toFixed(2)},${coord.y.toFixed(2)}`)
                .join(' ');
              area = `M${first.x.toFixed(2)},${baseY.toFixed(2)} ${segments} L${lastPoint.x.toFixed(2)},${baseY.toFixed(2)} Z`;
            }

            return { ...item, path, area, last };
          })
        : [];

    const xTicks: AxisTick[] = selectTickIndices(count, compact ? 3 : 5).map((index) => {
      const point = rawPoints[index];
      const center = centers[index];
      const isSingle = count <= 1;
      const anchor: AxisTick['anchor'] = isSingle
        ? 'middle'
        : index === 0
          ? 'start'
          : index === count - 1
            ? 'end'
            : 'middle';
      const x =
        mode === 'bar'
          ? center
          : anchor === 'start'
            ? pad.left
            : anchor === 'end'
              ? width - pad.right
              : center;

      return {
        x,
        y: chartHeight - 9,
        label: xLabel(point, index, minT, maxT),
        anchor,
      };
    });

    return {
      height: chartHeight,
      baseY,
      pointXs: centers,
      yTicks,
      bars,
      lines,
      xTicks,
    };
  });

  const resolvedLabel = $derived(ariaLabel ?? title);

  function formatMetric(value: number): string {
    return formatValue ? formatValue(value) : compactFormatter.format(value);
  }

  function tooltipTime(point: TrafficChartPoint, index: number): string {
    if (typeof point.t === 'number' && Number.isFinite(point.t)) {
      const date = new Date(point.t);
      if (!Number.isNaN(date.getTime())) return tooltipTimeFormatter.format(date);
    }
    return point.label ?? String(index + 1);
  }

  const activePoint = $derived.by(() => {
    if (activeIndex === null || rawPoints.length === 0) return null;
    const index = Math.min(Math.max(activeIndex, 0), rawPoints.length - 1);
    return { point: rawPoints[index], index };
  });

  const activeX = $derived.by(() => {
    if (!activePoint) return null;
    return chart.pointXs[activePoint.index] ?? pad.left;
  });
  const activeXPercent = $derived(activeX === null ? 0 : (activeX / width) * 100);

  const activeSeries = $derived.by(() => {
    if (!activePoint) {
      return [] as Array<{
        key: SeriesKey;
        label: string;
        color: string;
        value: number;
        y: number;
      }>;
    }
    const innerH = Math.max(1, chart.baseY - pad.top);
    const values: Array<{
      key: SeriesKey;
      label: string;
      color: string;
      value: number;
      y: number;
    }> = [];
    for (const item of series) {
      const value = valueOf(activePoint.point, item.key);
      if (value === null) continue;
      values.push({
        ...item,
        value,
        y: chart.baseY - (value / yMax) * innerH,
      });
    }
    return values;
  });

  const activeAnchorY = $derived(
    activeSeries.length > 0 ? Math.min(...activeSeries.map((item) => item.y)) : chart.baseY,
  );

  const liveText = $derived.by(() => {
    if (!activePoint) return '';
    const time = tooltipTime(activePoint.point, activePoint.index);
    const values = activeSeries
      .map((item) => `${item.label} ${formatMetric(item.value)}`)
      .join(', ');
    return values ? `${time}, ${values}` : time;
  });

  function selectFromClientX(clientX: number): void {
    if (!plot || rawPoints.length === 0) return;
    const rect = plot.getBoundingClientRect();
    if (rect.width <= 0) return;
    const targetX = ((clientX - rect.left) / rect.width) * width;
    let nearest = 0;
    let bestDistance = Infinity;
    for (let index = 0; index < chart.pointXs.length; index += 1) {
      const distance = Math.abs(chart.pointXs[index] - targetX);
      if (distance < bestDistance) {
        bestDistance = distance;
        nearest = index;
      }
    }
    activeIndex = nearest;
  }

  function handlePointerDown(event: PointerEvent): void {
    if (rawPoints.length === 0) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    keyboardFocused = false;
    touchPinned = event.pointerType === 'touch';
    hovering = event.pointerType !== 'touch';
    selectFromClientX(event.clientX);
  }

  function handlePointerMove(event: PointerEvent): void {
    if (rawPoints.length === 0) return;
    if (event.pointerType === 'touch' && !touchPinned) return;
    if (event.pointerType !== 'touch') hovering = true;
    selectFromClientX(event.clientX);
  }

  function handlePointerLeave(event: PointerEvent): void {
    if (event.pointerType === 'touch') return;
    hovering = false;
    if (!keyboardFocused) activeIndex = null;
  }

  function handlePointerCancel(event: PointerEvent): void {
    if (event.pointerType !== 'touch') return;
    touchPinned = false;
    if (!keyboardFocused) activeIndex = null;
  }

  function handleFocus(): void {
    if (rawPoints.length === 0) return;
    if (activeIndex === null) {
      activeIndex = rawPoints.length - 1;
      keyboardFocused = true;
    }
  }

  function handleBlur(): void {
    keyboardFocused = false;
    touchPinned = false;
    if (!hovering) activeIndex = null;
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (rawPoints.length === 0) return;
    if (event.key === 'Escape') {
      activeIndex = null;
      touchPinned = false;
      return;
    }
    const count = rawPoints.length;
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
    if (plot && target instanceof Node && plot.contains(target)) return;
    touchPinned = false;
    if (!keyboardFocused) activeIndex = null;
  }

  function updateTooltipPosition(): void {
    if (!plot || !tooltip || !activePoint || activeX === null) return;
    const plotRect = plot.getBoundingClientRect();
    const tooltipRect = tooltip.getBoundingClientRect();
    const pointX = plotRect.left + (activeX / width) * plotRect.width;
    const pointY = plotRect.top + (activeAnchorY / chart.height) * plotRect.height;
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

{#if !hasData}
  <div
    class="grid place-items-center rounded-md border border-dashed border-border px-4 py-8 text-center text-[0.82rem] leading-normal text-dim"
    role="status"
    style="min-height: {Math.max(120, height - 40)}px"
  >
    {emptyMessage}
  </div>
{:else}
  <div class="grid min-w-0 gap-[0.55rem]" bind:this={container}>
    {#if showLegend && isDual}
      <div
        class="flex flex-wrap justify-end gap-x-[0.85rem] gap-y-[0.35rem] font-mono text-[0.68rem] uppercase tracking-[0.05em] text-dim"
      >
        {#each series as item (item.key)}
          <span class="inline-flex items-center gap-[0.35rem]">
            <span class="size-2 rounded-[2px]" style="background: {item.color}"></span>
            {item.label}
          </span>
        {/each}
      </div>
    {/if}

    <div
      bind:this={plot}
      class="relative rounded-md select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      style="height: {chart.height}px; touch-action: pan-y;"
      role="slider"
      aria-orientation="horizontal"
      aria-valuemin={0}
      aria-valuemax={Math.max(0, rawPoints.length - 1)}
      aria-valuenow={activeIndex ?? Math.max(0, rawPoints.length - 1)}
      aria-valuetext={activePoint ? liveText : resolvedLabel}
      tabindex="0"
      aria-label={`${resolvedLabel}. Hover, tap or use the left and right arrow keys to inspect samples.`}
      onpointerdown={handlePointerDown}
      onpointermove={handlePointerMove}
      onpointerleave={handlePointerLeave}
      onpointercancel={handlePointerCancel}
      onfocus={handleFocus}
      onblur={handleBlur}
      onkeydown={handleKeydown}
    >
      <svg
        class="block h-full w-full overflow-visible"
        viewBox="0 0 {width} {chart.height}"
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
        focusable="false"
      >
      <title>{title}</title>

      {#each chart.yTicks as tick}
        <line
          class="stroke-border [stroke-dasharray:2_4] [stroke-width:1]"
          x1={pad.left}
          x2={width - pad.right}
          y1={tick.y}
          y2={tick.y}
        />
        <text
          class="fill-dim font-mono text-[10px] tabular-nums"
          x={pad.left - 10}
          y={tick.y + 3.5}
          text-anchor="end"
        >
          {tick.label}
        </text>
      {/each}

      <line
        class="stroke-border-strong [stroke-width:1]"
        x1={pad.left}
        x2={width - pad.right}
        y1={chart.baseY}
        y2={chart.baseY}
      />

      {#if mode === 'bar'}
        {#each chart.bars as bar, index (index)}
          {#if bar.height > 0}
            <rect
              class="fill-brand opacity-[0.82] transition-opacity duration-150 hover:opacity-100"
              x={bar.x}
              y={bar.y}
              width={bar.width}
              height={bar.height}
              rx={Math.min(3, bar.width / 3)}
            >
              <title>{bar.title}</title>
            </rect>
          {/if}
        {/each}
      {:else}
        {#each chart.lines as line (line.key)}
          {#if line.area}
            <path d={line.area} fill={line.color} opacity="0.1" />
          {/if}
          {#if line.path}
            <path
              d={line.path}
              fill="none"
              stroke={line.color}
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              vector-effect="non-scaling-stroke"
            />
          {/if}
          {#if line.last}
            <circle
              cx={line.last.x}
              cy={line.last.y}
              r="3"
              fill={line.color}
              stroke="var(--bg)"
              stroke-width="1"
            />
          {/if}
        {/each}
      {/if}

      {#each chart.xTicks as tick, index (index)}
        <text
          class="fill-dim font-mono text-[10px] tabular-nums"
          x={tick.x}
          y={tick.y}
          text-anchor={tick.anchor}
        >
          {tick.label}
        </text>
      {/each}
      </svg>

      {#if activePoint}
        <div
          class="pointer-events-none absolute w-px -translate-x-1/2 opacity-55"
          style="left: {activeXPercent}%; top: {pad.top}px; height: {Math.max(0, chart.baseY - pad.top)}px; background: var(--border-strong);"
          aria-hidden="true"
        ></div>
        {#each activeSeries as item (item.key)}
          <span
            class="pointer-events-none absolute z-10 size-[9px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
            style="left: {activeXPercent}%; top: {(item.y / chart.height) * 100}%; background: {item.color}; border-color: var(--bg);"
            aria-hidden="true"
          ></span>
        {/each}
        <div
          bind:this={tooltip}
          popover="manual"
          role="tooltip"
          class="pointer-events-none fixed inset-auto z-50 m-0 w-max max-w-[min(20rem,calc(100vw-1rem))] rounded-lg border border-border-strong bg-[#1b1b1b] px-2.5 py-1.5 text-left shadow-[0_12px_30px_-14px_rgb(0_0_0/0.95)]"
        >
          <time
            class="block font-mono text-[0.6rem] leading-tight tracking-[0.04em] text-dim"
            datetime={activePoint.point.t !== undefined &&
            Number.isFinite(activePoint.point.t)
              ? new Date(activePoint.point.t).toISOString()
              : undefined}
          >
            {tooltipTime(activePoint.point, activePoint.index)}
          </time>
          <div class="mt-1 grid gap-0.5">
            {#each activeSeries as item (item.key)}
              <div class="flex items-center justify-between gap-3 font-mono text-[0.68rem]">
                <span class="inline-flex items-center gap-1.5 text-dim">
                  <span
                    class="size-2 rounded-[2px]"
                    style="background: {item.color};"
                    aria-hidden="true"
                  ></span>
                  {item.label}
                </span>
                <strong class="text-fg">{formatMetric(item.value)}</strong>
              </div>
            {/each}
          </div>
        </div>
      {/if}

      <span class="sr-only" role="status" aria-live="polite" aria-atomic="true">{liveText}</span>
    </div>
  </div>
{/if}
