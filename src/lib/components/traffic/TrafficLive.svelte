<script lang="ts">
  import Banner from '../Banner.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import TrafficLivePanel from './TrafficLivePanel.svelte';
  import type { PromiseResource } from '../../promise-resource.svelte';
  import type { RouterMode, TelemetryThresholds, TrafficSample } from '../../types';

  let {
    mode,
    latestSample,
    thresholds,
  }: {
    mode: RouterMode;
    latestSample: PromiseResource<TrafficSample | null>;
    thresholds: PromiseResource<TelemetryThresholds>;
  } = $props();

  const lastSample = $derived(latestSample.value);
  const limits = $derived(thresholds.value);
  const error = $derived(latestSample.error ?? thresholds.error);
  const loading = $derived(
    !error &&
      ((latestSample.loading && latestSample.value === null) ||
        (thresholds.loading && thresholds.value === null)),
  );
</script>

{#if loading}
  <div
    class="mb-4 flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5 rounded-md border border-border bg-surface-soft/60 px-3.5 py-2.5 text-[0.78rem]"
    aria-busy="true"
  >
    <span class="h-4 w-48 animate-pulse rounded bg-white/10"></span>
    <span class="h-4 w-32 animate-pulse rounded bg-white/10"></span>
  </div>
  <div
    class="grid grid-cols-4 gap-4 max-[1240px]:grid-cols-2 max-[760px]:grid-cols-1"
    aria-busy="true"
  >
    {#each [0, 1, 2, 3] as item (item)}
      <GlassPanel padding="md">
        <div class="grid gap-3">
          <span class="h-[0.7rem] w-[40%] animate-pulse rounded bg-white/10"></span>
          <span class="h-7 w-[65%] animate-pulse rounded bg-white/10"></span>
          <span class="h-[0.7rem] w-1/2 animate-pulse rounded bg-white/10"></span>
        </div>
      </GlassPanel>
    {/each}
  </div>
{:else if error}
  <Banner tone="danger">
    <strong>Could not load live traffic data.</strong>
    <span>{error instanceof Error ? error.message : 'Telemetry data is unavailable.'}</span>
  </Banner>
{:else if limits}
  <TrafficLivePanel {mode} {lastSample} {limits} />
{/if}
