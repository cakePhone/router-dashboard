<script lang="ts">
  import Check from 'lucide-svelte/icons/check';
  import SlidersHorizontal from 'lucide-svelte/icons/sliders-horizontal';
  import { enhanceAction } from '../../attachments';
  import Button from '../Button.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import DetailList from '../ui/DetailList.svelte';
  import DetailRow from '../ui/DetailRow.svelte';
  import Field from '../ui/Field.svelte';
  import Input from '../ui/Input.svelte';
  import LoadError from '../ui/LoadError.svelte';
  import Note from '../ui/Note.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';
  import { formatBytes } from '../../format';
  import { liveStore } from '../../live.svelte';
  import type { TelemetryThresholds, TrafficSample } from '../../types';

  let {
    thresholds,
    latestSample,
  }: {
    thresholds: Promise<TelemetryThresholds>;
    latestSample: Promise<TrafficSample | null>;
  } = $props();

  const initial = $derived(Promise.all([thresholds, latestSample]));

  function formatRouterLimit(lastSample: TrafficSample | null): string {
    const value = liveStore.snapshot?.lte.dataLimitBytes ?? lastSample?.dataLimitBytes ?? null;
    return value ? formatBytes(value) : 'Not reported';
  }
</script>

<GlassPanel padding="lg">
  <PanelHeader eyebrow="Thresholds" title="Limits &amp; warnings">
    {#snippet icon()}<SlidersHorizontal size={18} />{/snippet}
  </PanelHeader>

  {#await initial}
    <div class="grid gap-3.5 py-1.5" aria-busy="true">
      <span class="h-3.5 w-full animate-pulse rounded bg-white/10"></span>
      <span class="h-3.5 w-full animate-pulse rounded bg-white/10"></span>
      <span class="h-10 w-full animate-pulse rounded bg-white/10"></span>
    </div>
  {:then [limits, lastSample]}
    <DetailList>
      <DetailRow label="Router data limit" value={formatRouterLimit(lastSample)} />
      <DetailRow label="Warning percent" value={`${limits.dataLimitWarningPercent}% of router limit`} />
    </DetailList>

    <form class="mt-4 grid gap-3.5" method="POST" action="?/thresholds" {@attach enhanceAction}>
      <Field
        label="Warning percent"
        for="dataLimitWarningPercent"
        hint="Warn when router-reported data usage reaches this percent of the router data limit."
      >
        <Input
          id="dataLimitWarningPercent"
          type="number"
          name="dataLimitWarningPercent"
          min="1"
          max="100"
          step="1"
          required
          value={limits.dataLimitWarningPercent}
        />
      </Field>

      <Button variant="primary" type="submit" class="justify-self-start">
        <Check size={16} />
        Save warning
      </Button>
    </form>

    <Note class="mt-3.5">
      Alerts fire when the router reports data usage at or above this percent of its data limit. The
      router data limit itself can only be changed on the router.
    </Note>
  {:catch error}
    <LoadError message="Could not load thresholds." {error} />
  {/await}
</GlassPanel>
