<script lang="ts">
  import { refreshAll } from '$app/navigation';
  import Activity from 'lucide-svelte/icons/activity';
  import RadioTower from 'lucide-svelte/icons/radio-tower';
  import ShieldCheck from 'lucide-svelte/icons/shield-check';
  import Badge from '../../lib/components/Badge.svelte';
  import Banner from '../../lib/components/Banner.svelte';
  import ErrorState from '../../lib/components/ErrorState.svelte';
  import GlassPanel from '../../lib/components/GlassPanel.svelte';
  import PageHeader from '../../lib/components/PageHeader.svelte';
  import DetailList from '../../lib/components/ui/DetailList.svelte';
  import DetailRow from '../../lib/components/ui/DetailRow.svelte';
  import EmptyState from '../../lib/components/ui/EmptyState.svelte';
  import LoadError from '../../lib/components/ui/LoadError.svelte';
  import LoadingBlock from '../../lib/components/ui/LoadingBlock.svelte';
  import Note from '../../lib/components/ui/Note.svelte';
  import PageFootnote from '../../lib/components/ui/PageFootnote.svelte';
  import PanelHeader from '../../lib/components/ui/PanelHeader.svelte';
  import PageLoading from '../../lib/components/PageLoading.svelte';
  import RelativeTime from '../../lib/components/RelativeTime.svelte';
  import SignalMeter from '../../lib/components/SignalMeter.svelte';
  import Sparkline from '../../lib/components/Sparkline.svelte';
  import ApnProfilesPanel from '../../lib/components/cellular/ApnProfilesPanel.svelte';
  import CellLockPanel from '../../lib/components/cellular/CellLockPanel.svelte';
  import DataSettingsPanel from '../../lib/components/cellular/DataSettingsPanel.svelte';
  import NetworkPanel from '../../lib/components/cellular/NetworkPanel.svelte';
  import SimPinPanel from '../../lib/components/cellular/SimPinPanel.svelte';
  import type {
    ApnConfiguration,
    CellLockConfiguration,
    LteDataSettings,
    LteNetworkConfiguration,
    SimPinState,
  } from '../../lib/components/cellular/types';
  import { untrack } from 'svelte';
  import { liveStore } from '../../lib/live.svelte';
  import { createTopicResource } from '../../lib/realtime.svelte';
  import { REALTIME_TOPICS } from '../../lib/realtime/protocol';
  import type { ApiError, SignalSample } from '../../lib/types';
  import type { PageProps } from './$types';
  import { useActionToast } from '../../lib/action-feedback.svelte';
  import { createSnapshotResource } from '../../lib/snapshot-resource.svelte';

  let { data, form }: PageProps = $props();

  type ActionData = { success?: string; error?: ApiError; action?: string };

  useActionToast(() => form as ActionData | null);

  const snapshotSource = createSnapshotResource(() => data.snapshot);
  const dataError = $derived(snapshotSource.dataError);

  const snapshot = $derived(snapshotSource.snapshot);
  const lte = $derived(snapshot?.lte ?? null);
  const cell = $derived(snapshot?.servingCell ?? null);

  const apn = createTopicResource<ApnConfiguration>(REALTIME_TOPICS.cellularApn, () => data.apn);
  const network = createTopicResource<LteNetworkConfiguration>(
    REALTIME_TOPICS.cellularNetwork,
    () => data.network,
  );
  const cellLock = createTopicResource<CellLockConfiguration>(
    REALTIME_TOPICS.cellularCellLock,
    () => data.cellLock,
  );
  const simPin = createTopicResource<SimPinState>(
    REALTIME_TOPICS.cellularSimPin,
    () => data.simPin,
  );
  const dataSettings = createTopicResource<LteDataSettings>(
    REALTIME_TOPICS.cellularDataSettings,
    () => data.dataSettings,
  );

  const HISTORY_HOURS = 24;
  const HOUR_MS = 60 * 60 * 1000;

  function mergeSignalHistory(current: SignalSample[], incoming: SignalSample[]): SignalSample[] {
    const byTimestamp = new Map<number, SignalSample>();
    for (const sample of current) byTimestamp.set(sample.t, sample);
    for (const sample of incoming) byTimestamp.set(sample.t, sample);
    const merged = [...byTimestamp.values()].sort((a, b) => a.t - b.t);
    if (merged.length === 0) return merged;
    const cutoff = merged[merged.length - 1].t - HISTORY_HOURS * HOUR_MS;
    let start = 0;
    while (start < merged.length && merged[start].t < cutoff) start += 1;
    return start === 0 ? merged : merged.slice(start);
  }

  let signalHistory = $state.raw<SignalSample[]>([]);
  let historyLoading = $state(true);
  let historyError = $state<unknown>(null);
  let historyRequest = 0;

  $effect(() => {
    const initial = data.signalHistory;
    const request = ++historyRequest;
    historyError = null;
    historyLoading = untrack(() => signalHistory.length === 0);
    Promise.resolve(initial).then(
      (samples) => {
        if (request !== historyRequest) return;
        signalHistory = mergeSignalHistory(signalHistory, samples);
        historyError = null;
        historyLoading = false;
      },
      (error: unknown) => {
        if (request !== historyRequest) return;
        historyError = error;
        historyLoading = false;
      },
    );
  });

  let recentSignals = $state.raw<SignalSample[]>([]);
  let recentRequest = 0;

  $effect(() => {
    const initial = data.recentSignals;
    const request = ++recentRequest;
    Promise.resolve(initial).then(
      (samples) => {
        if (request !== recentRequest) return;
        recentSignals = mergeSignalHistory(recentSignals, samples).slice(-6);
      },
      () => {
        // Keep any live samples if the initial recent list fails.
      },
    );
  });

  let pendingChartSample: SignalSample | null = null;
  let chartTimer: ReturnType<typeof setTimeout> | null = null;

  function applyLiveChartSample(sample: SignalSample): void {
    if (signalHistory.length === 0) {
      signalHistory = [sample];
      return;
    }
    const last = signalHistory[signalHistory.length - 1];
    if (sample.t < last.t) return;
    if (signalHistory.length < 12) {
      signalHistory = [...signalHistory, sample];
    } else {
      signalHistory = [...signalHistory.slice(0, -1), sample];
    }
  }

  $effect(() => {
    const stop = liveStore.onTopic<SignalSample>(REALTIME_TOPICS.signalSample, (sample) => {
      recentSignals = mergeSignalHistory(recentSignals, [sample]).slice(-6);
      pendingChartSample = sample;
      if (chartTimer !== null) return;
      chartTimer = setTimeout(() => {
        chartTimer = null;
        const latest = pendingChartSample;
        pendingChartSample = null;
        if (latest) applyLiveChartSample(latest);
      }, 5_000);
    });
    return () => {
      stop();
      if (chartTimer !== null) {
        clearTimeout(chartTimer);
        chartTimer = null;
      }
    };
  });

  $effect(() => liveStore.onReconnect(() => { void refreshAll(); }));

  const signalLoading = $derived(historyLoading && signalHistory.length === 0);

  function buildSeries(values: Array<number | null>, maxPoints = 96) {
    const clean = values.filter(
      (value): value is number => value !== null && Number.isFinite(value),
    );
    if (clean.length === 0) {
      return {
        values: [] as number[],
        latest: null,
        min: null,
        max: null,
        avg: null,
        bounds: { min: 0, max: 1 },
      };
    }
    const min = Math.min(...clean);
    const max = Math.max(...clean);
    const avg = clean.reduce((sum, value) => sum + value, 0) / clean.length;
    const sampled =
      clean.length <= maxPoints
        ? clean
        : Array.from(
            { length: maxPoints },
            (_, index) => clean[Math.round((index * (clean.length - 1)) / (maxPoints - 1))],
          );
    const points = sampled.length === 1 ? [sampled[0], sampled[0]] : sampled;
    const pad = min === max ? 1 : (max - min) * 0.08;
    return {
      values: points,
      latest: clean[clean.length - 1] ?? null,
      min,
      max,
      avg,
      bounds: { min: min - pad, max: max + pad },
    };
  }

  const sortedHistory = $derived(signalHistory);
  const rsrpSeries = $derived(buildSeries(sortedHistory.map((sample) => sample.rsrp)));
  const snrSeries = $derived(buildSeries(sortedHistory.map((sample) => sample.snr)));
  const recentSamples = $derived([...recentSignals].sort((a, b) => a.t - b.t).slice(-6).reverse());
</script>

<svelte:head>
  <title>Cellular · Router Dashboard</title>
</svelte:head>

<PageHeader
  eyebrow="Carrier"
  title="Cellular"
  description="LTE registration, serving cell, APN and radio configuration, SIM PIN and data settings."
>
  {#snippet meta()}
    {#if snapshot?.mode === 'mock'}
      <Badge tone="violet" dot>Demo data</Badge>
    {/if}
    <span class="text-[0.74rem] text-dim">Updated <RelativeTime iso={snapshot?.fetchedAt} /></span>
  {/snippet}
</PageHeader>

{#if dataError && !snapshot}
  <ErrorState error={dataError} onRetry={() => { void refreshAll(); }} />
{:else if lte}
  {#if snapshot && snapshot.warnings.length > 0}
    <Banner tone="warn">{snapshot.warnings.join(' ')}</Banner>
  {/if}

  <div class="grid gap-4">
    <GlassPanel padding="lg">
      <PanelHeader eyebrow="Mobile network" title="LTE connection &amp; serving cell">
        {#snippet actions()}
          <div class="flex flex-wrap items-center gap-2">
            {#if lte.roaming}<Badge tone="warn">Roaming</Badge>{/if}
            <Badge tone={lte.connected ? 'success' : 'warn'} dot>
              {lte.connected ? 'Registered' : 'Offline'}
            </Badge>
          </div>
        {/snippet}
      </PanelHeader>

      <div
        class="mb-4 flex flex-wrap items-center justify-between gap-4 rounded-[0.8rem] border border-border bg-surface-soft/55 px-3.5 py-3"
      >
        <div class="flex items-center gap-2.5">
          <span
            class="grid size-10 flex-none place-items-center rounded-xl border border-brand/25 bg-brand/10 text-brand"
          >
            <RadioTower size={22} />
          </span>
          <div class="grid gap-[0.1rem]">
            <strong class="text-base">{lte.isp || 'Unknown ISP'}</strong>
            <span class="text-dim">{lte.networkTypeLabel}</span>
          </div>
        </div>
        <SignalMeter level={lte.signalLevel} size="lg" />
      </div>

      <div class="grid grid-cols-2 gap-5 max-[820px]:grid-cols-1">
        <DetailList>
          <DetailRow label="Carrier" value={lte.isp || '-'} />
          <DetailRow label="Technology" value={lte.networkTypeLabel} />
          <DetailRow label="SIM state" value={lte.simStatusLabel} />
          <DetailRow label="Roaming" value={lte.roaming ? 'Yes' : 'No'} />
          <DetailRow label="Signal level" value={`${lte.signalLevel} / 5`} />
        </DetailList>

        <DetailList>
          <DetailRow
            label="Band"
            value={cell?.band ? `LTE B${cell.band}` : lte.band ? `LTE B${lte.band}` : 'Not reported'}
          />
          <DetailRow label="EARFCN" mono value={cell?.arfcn ?? lte.earfcn ?? '-'} />
          <DetailRow
            label="PCI / Cell ID"
            mono
            value={`${cell?.pci ?? lte.pci ?? '-'} / ${cell?.cellId ?? lte.cellId ?? '-'}`}
          />
          <DetailRow label="RSRP" value={`${cell?.rsrp ?? lte.rsrp ?? '-'} dBm`} />
          <DetailRow label="RSRQ" value={`${cell?.rsrq ?? lte.rsrq ?? '-'} dB`} />
          <DetailRow label="SINR" value={`${lte.snr ?? '-'} dB`} />
          <DetailRow label="RSSI" value={`${cell?.rssi ?? lte.rssi ?? '-'} dBm`} />
        </DetailList>
      </div>

      <Note class="mt-3.5">
        Mobile data and roaming controls are in <a class="text-brand underline underline-offset-2" href="/settings">Settings</a>.
        APN profiles, network mode, bands, cell lock, SIM PIN and data limit controls are below.
        Data usage and speeds are on <a class="text-brand underline underline-offset-2" href="/traffic">Traffic</a>.
      </Note>
    </GlassPanel>

    <GlassPanel padding="lg">
      <PanelHeader eyebrow="Mobile signal" title="Signal history">
        {#snippet actions()}
          <div class="flex flex-wrap items-center gap-2">
            <SignalMeter level={lte.signalLevel} size="sm" />
            {#if signalLoading}
              <Badge tone="neutral">
                <span class="inline-block h-[0.7rem] w-16 animate-pulse rounded bg-white/10" aria-hidden="true"></span>
              </Badge>
            {:else}
              <Badge tone="neutral">
                {signalHistory.length} point{signalHistory.length === 1 ? '' : 's'} · 24 h
              </Badge>
            {/if}
          </div>
        {/snippet}
      </PanelHeader>

      {#if signalLoading}
        <LoadingBlock class="min-h-32" />
      {:else if historyError && signalHistory.length === 0}
        <LoadError message="Could not load signal history." error={historyError} />
      {:else if signalHistory.length === 0}
        <EmptyState
          description="No signal history yet. Samples are recorded every second and aggregated to build the 24-hour RSRP and SINR series."
        >
          {#snippet icon()}<Activity size={20} />{/snippet}
        </EmptyState>
      {:else}
        <div class="grid grid-cols-2 gap-4 max-[820px]:grid-cols-1">
          <div class="grid gap-[0.55rem] rounded-xl border border-border bg-surface-soft/55 px-3 py-[0.7rem]">
            <div class="flex items-center justify-between gap-2.5">
              <span class="font-mono text-[0.65rem] uppercase tracking-[0.08em] text-dim">RSRP</span>
              <strong class="font-mono text-[0.85rem]">
                {rsrpSeries.latest !== null ? `${rsrpSeries.latest} dBm` : '—'}
              </strong>
            </div>
            {#if rsrpSeries.latest !== null}
              <Sparkline
                values={rsrpSeries.values}
                height={52}
                min={rsrpSeries.bounds.min}
                max={rsrpSeries.bounds.max}
                stroke="var(--accent)"
                fill="var(--accent)"
                label="RSRP history over the last 24 hours"
              />
              <div class="flex items-center justify-between gap-2.5 font-mono text-[0.66rem] text-dim">
                <span>{rsrpSeries.min?.toFixed(0) ?? '—'}</span>
                <span class="text-muted">avg {rsrpSeries.avg?.toFixed(1) ?? '—'} dBm</span>
                <span>{rsrpSeries.max?.toFixed(0) ?? '—'}</span>
              </div>
            {:else}
              <p class="my-2 text-[0.75rem] text-dim">No RSRP values in the last 24 hours.</p>
            {/if}
          </div>

          <div class="grid gap-[0.55rem] rounded-xl border border-border bg-surface-soft/55 px-3 py-[0.7rem]">
            <div class="flex items-center justify-between gap-2.5">
              <span class="font-mono text-[0.65rem] uppercase tracking-[0.08em] text-dim">SINR</span>
              <strong class="font-mono text-[0.85rem]">
                {snrSeries.latest !== null ? `${snrSeries.latest} dB` : '—'}
              </strong>
            </div>
            {#if snrSeries.latest !== null}
              <Sparkline
                values={snrSeries.values}
                height={52}
                min={snrSeries.bounds.min}
                max={snrSeries.bounds.max}
                stroke="var(--accent-2)"
                fill="var(--accent-2)"
                label="SINR history over the last 24 hours"
              />
              <div class="flex items-center justify-between gap-2.5 font-mono text-[0.66rem] text-dim">
                <span>{snrSeries.min?.toFixed(0) ?? '—'}</span>
                <span class="text-muted">avg {snrSeries.avg?.toFixed(1) ?? '—'} dB</span>
                <span>{snrSeries.max?.toFixed(0) ?? '—'}</span>
              </div>
            {:else}
              <p class="my-2 text-[0.75rem] text-dim">No SINR values in the last 24 hours.</p>
            {/if}
          </div>
        </div>

        <div class="mt-4 mb-2 flex items-center justify-between gap-2.5 text-[0.7rem] uppercase tracking-[0.06em]">
          <span>Recent samples</span>
          <span class="font-mono normal-case tracking-normal text-dim">{recentSamples.length} latest</span>
        </div>
        <div class="overflow-x-auto rounded-xl border border-border">
          <table class="w-full border-collapse text-[0.76rem]">
            <thead>
              <tr>
                <th class="border-b border-border px-2.5 py-2 text-left font-mono text-[0.6rem] font-medium uppercase tracking-[0.06em] text-dim" scope="col">Time</th>
                <th class="border-b border-border px-2.5 py-2 text-left font-mono text-[0.6rem] font-medium uppercase tracking-[0.06em] text-dim" scope="col">RSRP</th>
                <th class="border-b border-border px-2.5 py-2 text-left font-mono text-[0.6rem] font-medium uppercase tracking-[0.06em] text-dim" scope="col">RSRQ</th>
                <th class="border-b border-border px-2.5 py-2 text-left font-mono text-[0.6rem] font-medium uppercase tracking-[0.06em] text-dim" scope="col">SINR</th>
                <th class="border-b border-border px-2.5 py-2 text-left font-mono text-[0.6rem] font-medium uppercase tracking-[0.06em] text-dim" scope="col">Level</th>
              </tr>
            </thead>
            <tbody>
              {#each recentSamples as sample (sample.t)}
                <tr class="[&+tr>td]:border-t [&+tr>td]:border-border/50">
                  <td class="whitespace-nowrap px-2.5 py-2 text-left"><RelativeTime iso={new Date(sample.t).toISOString()} /></td>
                  <td class="whitespace-nowrap px-2.5 py-2 text-left font-mono">{sample.rsrp ?? '—'}</td>
                  <td class="whitespace-nowrap px-2.5 py-2 text-left font-mono">{sample.rsrq ?? '—'}</td>
                  <td class="whitespace-nowrap px-2.5 py-2 text-left font-mono">{sample.snr ?? '—'}</td>
                  <td class="whitespace-nowrap px-2.5 py-2 text-left font-mono">{sample.signalLevel ?? '—'}/5</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </GlassPanel>

    <div class="grid grid-cols-2 gap-4 max-[820px]:grid-cols-1 [&>*]:min-w-0">
      <div class="col-span-full min-w-0">
        <ApnProfilesPanel apn={apn} />
      </div>
      <div class="col-span-full min-w-0">
        <NetworkPanel network={network} />
      </div>
      <div class="col-span-full min-w-0">
        <SimPinPanel sim={simPin} />
      </div>
      <CellLockPanel cellLock={cellLock} servingCell={cell} />
      <DataSettingsPanel data={dataSettings} />
    </div>
  </div>

  <PageFootnote>
    <ShieldCheck size={14} />
    Full LTE feature availability is listed on
    <a class="text-brand underline underline-offset-2" href="/capabilities">Capabilities</a>.
  </PageFootnote>
{:else}
  <PageLoading label="Loading cellular details…" panels={2} />
{/if}
