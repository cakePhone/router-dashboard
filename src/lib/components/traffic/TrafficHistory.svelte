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

  $effect(() => {
    const promise = history;
    let active = true;
    if (untrack(() => dayPoints === null)) dayLoading = true;
    dayError = null;
    promise.then(
      (points) => {
        if (!active) return;
        dayPoints = points;
        dayLoading = false;
      },
      (error) => {
        if (!active) return;
        dayPoints = [];
        dayError = error;
        dayLoading = false;
      },
    );
    return () => {
      active = false;
    };
  });

  const RANGE_OPTIONS = [
    { hours: 0.5, label: '30-minute', short: '30m' },
    { hours: 12, label: '12-hour', short: '12h' },
    { hours: 24, label: '24-hour', short: '24h' },
    { hours: 168, label: '7-day', short: '7d' },
  ] as const;

  type RangeHours = (typeof RANGE_OPTIONS)[number]['hours'];

  let rangeHours = $state<RangeHours>(24);
  let rangeSeries = $state<SeriesPoint[] | null>(null);
  let rangeLoading = $state(false);
  let rangeError = $state<string | null>(null);
  let rangeRequestId = 0;

  const activeRange = $derived(
    RANGE_OPTIONS.find((option) => option.hours === rangeHours) ?? RANGE_OPTIONS[2],
  );

  function formatRate(value: number): string {
    return formatBitrate(value);
  }

  async function fetchSeries(hours: number): Promise<SeriesPoint[]> {
    const response = await fetch(`/api/traffic?hours=${hours}&seriesOnly=1`, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`History request failed (${response.status}).`);
    const payload = (await response.json()) as { series?: SeriesPoint[] };
    return Array.isArray(payload.series) ? payload.series : [];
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
      const series = await fetchSeries(hours);
      if (requestId !== rangeRequestId) return;
      rangeSeries = series;
    } catch (error) {
      if (requestId !== rangeRequestId) return;
      rangeSeries = [];
      rangeError = error instanceof Error ? error.message : 'Could not load history range.';
    } finally {
      if (requestId === rangeRequestId) rangeLoading = false;
    }
  }

  let refreshTimer: ReturnType<typeof setTimeout> | null = null;
  let refreshInFlight = false;

  async function refreshActiveSeries() {
    if (refreshInFlight) return;
    refreshInFlight = true;
    const hours = rangeHours;
    try {
      const series = await fetchSeries(hours);
      if (hours !== rangeHours) return;
      if (hours === 24) {
        dayPoints = series;
        dayError = null;
      } else {
        rangeSeries = series;
        rangeError = null;
      }
    } catch (error) {
      if (hours !== rangeHours) return;
      if (hours === 24) dayError = error;
      else rangeError = error instanceof Error ? error.message : 'Could not load history range.';
    } finally {
      refreshInFlight = false;
    }
  }

  $effect(() => {
    const stop = liveStore.onTopic<TrafficSample>(REALTIME_TOPICS.trafficSample, () => {
      if (refreshTimer !== null) return;
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        void refreshActiveSeries();
      }, 10_000);
    });
    return () => {
      stop();
      if (refreshTimer !== null) {
        clearTimeout(refreshTimer);
        refreshTimer = null;
      }
    };
  });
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
          class="max-w-full rounded-lg border border-border bg-surface-soft/65 p-0.5"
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
