<script lang="ts">
  import { untrack } from 'svelte';
  import Badge from '../Badge.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import TrafficChart from '../TrafficChart.svelte';
  import LoadingBlock from '../ui/LoadingBlock.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';
  import SegmentedControl from '../ui/SegmentedControl.svelte';
  import { formatBitrate } from '../../format';
  import { liveStore } from '../../live.svelte';
  import { REALTIME_TOPICS } from '../../realtime/protocol';
  import type { RouterMode, TrafficSample } from '../../types';

  type SeriesPoint = { t: number; rx: number | null; tx: number | null };

  const DAY_MS = 24 * 60 * 60 * 1000;

  let {
    history,
    mode,
  }: {
    history: Promise<SeriesPoint[]>;
    mode: RouterMode;
  } = $props();

  let dayPoints = $state<SeriesPoint[] | null>(null);
  let dayLoading = $state(true);
  let dayError = $state<unknown>(null);
  let historyPending = true;
  let pendingSamples: SeriesPoint[] = [];

  function upsertPoint(points: SeriesPoint[], point: SeriesPoint): SeriesPoint[] {
    const last = points[points.length - 1];
    if (!last) return [point];
    let next: SeriesPoint[];
    if (point.t === last.t) {
      next = [...points.slice(0, -1), point];
    } else if (point.t > last.t) {
      next = [...points, point];
    } else {
      const existingIndex = points.findIndex((item) => item.t === point.t);
      if (existingIndex !== -1) {
        next = points.slice();
        next[existingIndex] = point;
      } else {
        const insertAt = points.findIndex((item) => item.t > point.t);
        next =
          insertAt === -1
            ? [...points, point]
            : [...points.slice(0, insertAt), point, ...points.slice(insertAt)];
      }
    }
    const newest = next[next.length - 1].t;
    const cutoff = newest - DAY_MS;
    let start = 0;
    while (start < next.length - 1 && next[start].t < cutoff) start += 1;
    return start > 0 ? next.slice(start) : next;
  }

  function applyPending(points: SeriesPoint[]): SeriesPoint[] {
    let merged = points;
    for (const point of pendingSamples) merged = upsertPoint(merged, point);
    pendingSamples = [];
    return merged;
  }

  $effect(() => {
    const promise = history;
    let active = true;
    historyPending = true;
    if (untrack(() => dayPoints === null)) dayLoading = true;
    dayError = null;
    promise.then(
      (points) => {
        if (!active) return;
        dayPoints = applyPending(points);
        historyPending = false;
        dayLoading = false;
      },
      (error) => {
        if (!active) return;
        dayPoints = applyPending([]);
        historyPending = false;
        dayError = error;
        dayLoading = false;
      },
    );
    return () => {
      active = false;
    };
  });

  $effect(() =>
    liveStore.onTopic<TrafficSample>(REALTIME_TOPICS.trafficSample, (sample) => {
      const point: SeriesPoint = {
        t: sample.t,
        rx: sample.rxSpeedBps,
        tx: sample.txSpeedBps,
      };
      if (historyPending || dayPoints === null) {
        pendingSamples.push(point);
        return;
      }
      dayPoints = upsertPoint(dayPoints, point);
    }),
  );

  const RANGE_OPTIONS = [
    { hours: 24, label: '24-hour', short: '24h' },
    { hours: 168, label: '7-day', short: '7d' },
    { hours: 720, label: '30-day', short: '30d' },
    { hours: 2160, label: '90-day', short: '90d' },
    { hours: 8760, label: '1-year', short: '1y' },
  ] as const;

  type RangeHours = (typeof RANGE_OPTIONS)[number]['hours'];

  let rangeHours = $state<RangeHours>(24);
  let rangeSeries = $state<SeriesPoint[] | null>(null);
  let rangeLoading = $state(false);
  let rangeError = $state<string | null>(null);
  let rangeRequestId = 0;

  const activeRange = $derived(
    RANGE_OPTIONS.find((option) => option.hours === rangeHours) ?? RANGE_OPTIONS[0],
  );

  function formatRate(value: number): string {
    return formatBitrate(value);
  }

  async function selectRange(hours: RangeHours) {
    rangeHours = hours;
    rangeError = null;
    if (hours === 24) {
      rangeRequestId += 1;
      rangeLoading = false;
      rangeSeries = null;
      return;
    }

    rangeLoading = true;
    const requestId = ++rangeRequestId;
    try {
      const response = await fetch(`/api/traffic?hours=${hours}&seriesOnly=1`, {
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) throw new Error(`History request failed (${response.status}).`);
      const payload = (await response.json()) as { series?: SeriesPoint[] };
      if (requestId !== rangeRequestId) return;
      rangeSeries = Array.isArray(payload.series) ? payload.series : [];
    } catch (error) {
      if (requestId !== rangeRequestId) return;
      rangeSeries = [];
      rangeError = error instanceof Error ? error.message : 'Could not load history range.';
    } finally {
      if (requestId === rangeRequestId) rangeLoading = false;
    }
  }
</script>

<GlassPanel padding="lg">
  <PanelHeader
    eyebrow={`Throughput · ${activeRange.short}`}
    title={`${activeRange.label} history`}
  >
    {#snippet actions()}
      <div class="flex flex-wrap items-center justify-end gap-[0.45rem] text-[0.72rem] text-dim max-[760px]:justify-start">
        <SegmentedControl
          value={String(rangeHours)}
          onchange={(value) => selectRange(Number(value) as RangeHours)}
          ariaLabel="History range"
          class="rounded-full border border-border bg-surface-soft/65 p-0.5"
          items={RANGE_OPTIONS.map((option) => ({ value: String(option.hours), label: option.short }))}
        />
        {#if rangeLoading}<span class="text-dim">Loading…</span>{/if}
        {#if mode === 'mock'}<Badge tone="violet" dot>Demo history</Badge>{/if}
      </div>
    {/snippet}
  </PanelHeader>

  {#if dayLoading && dayPoints === null}
    <LoadingBlock class="h-[260px] w-full" />
    <p class="mt-[0.7rem] text-[0.74rem] leading-normal text-dim">Loading throughput history…</p>
  {:else}
    <TrafficChart
      points={rangeSeries ?? dayPoints ?? []}
      mode="line"
      title="{activeRange.label} download and upload throughput"
      rxLabel="Download"
      txLabel="Upload"
      formatValue={formatRate}
      emptyMessage="No history recorded for this range yet."
      height={230}
    />
    {#if rangeError}
      <p class="mt-[0.7rem] text-[0.74rem] leading-normal text-danger">{rangeError}</p>
    {:else if dayError}
      <p class="mt-[0.7rem] text-[0.74rem] leading-normal text-danger">
        {dayError instanceof Error ? dayError.message : 'Could not load throughput history.'}
      </p>
    {:else if rangeHours === 24}
      <p class="mt-[0.7rem] text-[0.74rem] leading-normal text-dim">
        Router throughput over the last 24 hours.
      </p>
    {:else}
      <p class="mt-[0.7rem] text-[0.74rem] leading-normal text-dim">
        Router throughput over the selected range.
      </p>
    {/if}
  {/if}
</GlassPanel>
