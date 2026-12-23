<script lang="ts">
  import Clock from 'lucide-svelte/icons/clock';
  import Badge from '../Badge.svelte';
  import RelativeTime from '../RelativeTime.svelte';
  import { liveStore } from '../../live.svelte';
  import type { PromiseResource } from '../../promise-resource.svelte';
  import type { RouterMode, TrafficSample } from '../../types';

  let {
    mode,
    latestSample,
  }: {
    mode: RouterMode;
    latestSample: PromiseResource<TrafficSample | null>;
  } = $props();

  const snapshot = $derived(liveStore.snapshot);
  const sample = $derived(latestSample.value);
  const sampleLoading = $derived(latestSample.loading && latestSample.value === null);
  const connected = $derived(
    Boolean(snapshot && (snapshot.lte.connected || snapshot.wan.connected)),
  );
</script>

{#if mode === 'mock'}
  <Badge tone="violet" dot>Demo data</Badge>
{/if}
{#if snapshot}
  <Badge tone={connected ? 'success' : 'warn'} dot>
    {connected ? 'Connected' : 'Offline'}
  </Badge>
{:else if liveStore.error}
  <Badge tone="warn" dot>Unavailable</Badge>
{:else}
  <span class="h-4 w-[5.5rem] animate-pulse rounded bg-white/10" aria-hidden="true"></span>
{/if}
<span class="inline-flex items-center gap-[0.3rem] text-[0.76rem] text-dim">
  <Clock size={13} />
  Last sample
  {#if sampleLoading}
    <span class="h-[0.8rem] w-[3.25rem] animate-pulse rounded bg-white/10" aria-hidden="true"></span>
  {:else if sample}
    <RelativeTime iso={new Date(sample.t).toISOString()} />
  {:else}
    -
  {/if}
</span>
