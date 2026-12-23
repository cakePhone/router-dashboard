<script lang="ts">
  import { untrack } from 'svelte';
  import ArrowDown from 'lucide-svelte/icons/arrow-down';
  import ArrowUp from 'lucide-svelte/icons/arrow-up';
  import ArrowDownUp from 'lucide-svelte/icons/arrow-down-up';
  import Clock from 'lucide-svelte/icons/clock';
  import Gauge from 'lucide-svelte/icons/gauge';
  import Signal from 'lucide-svelte/icons/signal';
  import Badge from '../Badge.svelte';
  import Banner from '../Banner.svelte';
  import RelativeTime from '../RelativeTime.svelte';
  import Sparkline from '../Sparkline.svelte';
  import StatCard from '../StatCard.svelte';
  import {
    dataUsagePercent,
    formatBitrate,
    formatBytes,
    formatPercent,
  } from '../../format';
  import { liveStore } from '../../live.svelte';
  import type { RouterMode, TelemetryThresholds, TrafficSample } from '../../types';

  let {
    mode,
    lastSample,
    limits,
  }: {
    mode: RouterMode;
    lastSample: TrafficSample | null;
    limits: TelemetryThresholds;
  } = $props();

  function isNewerSnapshot(previous: string | null, incoming: string): boolean {
    if (!previous) return true;
    if (previous === incoming) return false;
    const previousMs = Date.parse(previous);
    const incomingMs = Date.parse(incoming);
    if (Number.isFinite(previousMs) && Number.isFinite(incomingMs)) {
      return incomingMs > previousMs;
    }
    return true;
  }

  const snapshot = $derived(liveStore.snapshot);
  const currentError = $derived(liveStore.error);
  const isMock = $derived(mode === 'mock' || snapshot?.mode === 'mock');
  const lastSampleAt = $derived(
    lastSample ? new Date(lastSample.t).toISOString() : null,
  );
  const lteConnected = $derived(
    Boolean(snapshot && (snapshot.lte.connected || snapshot.wan.connected)),
  );
  const signalLevel = $derived(snapshot?.lte.signalLevel ?? lastSample?.signalLevel ?? null);
  const rsrp = $derived(snapshot?.lte.rsrp ?? lastSample?.rsrp ?? null);
  const networkLabel = $derived(
    snapshot?.lte.networkTypeLabel ?? lastSample?.networkType ?? 'Unknown',
  );
  const currentRx = $derived(snapshot?.lte.rxSpeedBps ?? lastSample?.rxSpeedBps ?? null);
  const currentTx = $derived(snapshot?.lte.txSpeedBps ?? lastSample?.txSpeedBps ?? null);
  const rateHint = $derived(
    snapshot
      ? isMock
        ? 'Demo data'
        : 'Current rate'
      : lastSample
        ? 'Last sampled rate'
        : 'Waiting for first sample',
  );
  const routerLimitBytes = $derived(
    snapshot?.lte.dataLimitBytes ?? lastSample?.dataLimitBytes ?? null,
  );
  const routerUsedBytes = $derived(
    snapshot?.lte.dataUsedBytes ?? lastSample?.dataUsedBytes ?? null,
  );
  const usedPercent = $derived(dataUsagePercent(routerUsedBytes, routerLimitBytes));
  const dataLimitValue = $derived(
    usedPercent === null ? 'Unavailable' : formatPercent(usedPercent),
  );
  const dataLimitHint = $derived.by(() => {
    if (routerLimitBytes === null || routerLimitBytes <= 0) {
      return 'Router did not report a data limit';
    }
    if (routerUsedBytes === null) {
      return `Limit ${formatBytes(routerLimitBytes)} · usage unavailable`;
    }
    return `${formatBytes(routerUsedBytes)} of ${formatBytes(routerLimitBytes)}`;
  });
  const limitTone: 'default' | 'accent' | 'success' | 'warn' | 'danger' = $derived.by(() => {
    if (usedPercent === null) return 'default';
    const percent = usedPercent * 100;
    if (percent >= 100) return 'danger';
    if (percent >= limits.dataLimitWarningPercent) return 'warn';
    return 'accent';
  });
  const routerCounterBytes = $derived(routerUsedBytes);
  const routerCounterValue = $derived(
    routerCounterBytes === null ? 'Unavailable' : formatBytes(routerCounterBytes),
  );
  const routerCounterHint = $derived(
    routerCounterBytes === null
      ? 'Router did not report a counter'
      : isMock
        ? 'Router-reported total · demo data'
        : 'Router-reported total',
  );

  let speedHistory = $state(
    untrack(() => {
      const rx = lastSample?.rxSpeedBps ?? null;
      const tx = lastSample?.txSpeedBps ?? null;
      return {
        rx: typeof rx === 'number' && Number.isFinite(rx) ? [rx] : [],
        tx: typeof tx === 'number' && Number.isFinite(tx) ? [tx] : [],
      };
    }),
  );
  let lastSpeedStamp: string | null = untrack(() => snapshot?.fetchedAt ?? null);

  $effect(() => {
    const next = snapshot;
    if (!next) return;
    if (!isNewerSnapshot(lastSpeedStamp, next.fetchedAt)) return;
    lastSpeedStamp = next.fetchedAt;
    const rx = next.lte.rxSpeedBps ?? 0;
    const tx = next.lte.txSpeedBps ?? 0;
    const previous = untrack(() => speedHistory);
    speedHistory = {
      rx: [...previous.rx, rx].slice(-24),
      tx: [...previous.tx, tx].slice(-24),
    };
  });
</script>

{#if isMock}
  <Banner tone="warn">
    <strong>Demo mode.</strong>
    <span>Router speeds, data counter and history shown here are synthetic demo data.</span>
  </Banner>
{/if}

{#if currentError}
  {#if !snapshot}
    <Banner tone="danger">
      <strong>{currentError.message}</strong>
      <span class="text-dim">
        Router data is unavailable. Showing recent history. {currentError.hint ?? ''}
      </span>
    </Banner>
  {:else}
    <Banner tone="warn">
      <strong>Live connection error.</strong>
      <span>{currentError.message}</span>
      {#if currentError.hint}<span class="text-dim">{currentError.hint}</span>{/if}
    </Banner>
  {/if}
{/if}

{#if snapshot?.warnings.length}
  <Banner tone="warn">{snapshot.warnings.join(' ')}</Banner>
{/if}

<div
  class="mb-4 flex flex-wrap items-center justify-between gap-x-5 gap-y-[0.65rem] rounded-md border border-border bg-surface-soft/60 px-3.5 py-2.5 text-[0.78rem]"
>
  <div class="flex min-w-0 flex-wrap items-center gap-x-[0.95rem] gap-y-2">
    <Badge tone={snapshot ? (lteConnected ? 'success' : 'warn') : 'neutral'} dot>
      {snapshot ? (lteConnected ? 'Connected' : 'Offline') : 'Unavailable'}
    </Badge>
    <span class="inline-flex items-center gap-[0.3rem] text-[0.76rem] text-muted">
      <Signal size={14} />
      <span class="text-dim">Signal</span>
      <strong class="font-semibold text-fg">{signalLevel === null ? '-' : `${signalLevel} / 5`}</strong>
    </span>
    <span class="inline-flex items-center gap-[0.3rem] text-[0.76rem] text-muted">
      <span class="text-dim">RSRP</span>
      <strong class="font-semibold text-fg">{rsrp === null ? '-' : `${rsrp} dBm`}</strong>
    </span>
  </div>
  <div class="flex min-w-0 flex-wrap items-center gap-x-[0.95rem] gap-y-2">
    <span class="inline-flex items-center gap-[0.3rem] text-[0.76rem] text-muted">
      <span class="text-dim">Network</span>
      <strong class="font-semibold text-fg">{networkLabel}</strong>
    </span>
    <span class="inline-flex items-center gap-[0.3rem] text-[0.76rem] text-muted">
      <Clock size={14} />
      <span class="text-dim">Last sample</span>
      <strong class="font-semibold text-fg">
        {#if lastSampleAt}
          <RelativeTime iso={lastSampleAt} />
        {:else}
          -
        {/if}
      </strong>
    </span>
  </div>
</div>

<div class="grid grid-cols-4 gap-4 max-[1240px]:grid-cols-2 max-[760px]:grid-cols-1">
  <StatCard
    label="Current download"
    value={formatBitrate(currentRx)}
    hint={rateHint}
    tone="accent"
  >
    {#snippet icon()}<ArrowDown size={16} />{/snippet}
    <Sparkline
      values={speedHistory.rx}
      height={30}
      stroke="var(--accent)"
      fill="var(--accent)"
      label="Download speed trend"
    />
  </StatCard>

  <StatCard
    label="Current upload"
    value={formatBitrate(currentTx)}
    hint={rateHint}
    tone="warn"
  >
    {#snippet icon()}<ArrowUp size={16} />{/snippet}
    <Sparkline
      values={speedHistory.tx}
      height={30}
      stroke="var(--accent-2)"
      fill="var(--accent-2)"
      label="Upload speed trend"
    />
  </StatCard>

  <StatCard
    label="Router counter"
    value={routerCounterValue}
    hint={routerCounterHint}
    tone="success"
  >
    {#snippet icon()}<ArrowDownUp size={16} />{/snippet}
    <div class="flex flex-wrap items-center gap-[0.4rem]">
      <Badge tone={routerCounterBytes === null ? 'neutral' : 'success'}>
        {routerCounterBytes === null ? 'Unavailable' : 'Measured'}
      </Badge>
    </div>
  </StatCard>

  <StatCard label="Data limit" value={dataLimitValue} hint={dataLimitHint} tone={limitTone}>
    {#snippet icon()}<Gauge size={16} />{/snippet}
    <div class="flex flex-wrap items-center gap-[0.4rem]">
      <Badge tone={usedPercent === null ? 'neutral' : 'success'}>
        {usedPercent === null ? 'Unavailable' : 'Measured'}
      </Badge>
    </div>
    {#if usedPercent !== null}
      <div class="mt-2 h-1.5 overflow-hidden rounded-full bg-dim/15" aria-hidden="true">
        <span
          class="block h-full rounded-full bg-[linear-gradient(90deg,var(--accent),var(--accent-2))]"
          style="width: {Math.round(usedPercent * 100)}%"
        ></span>
      </div>
    {/if}
  </StatCard>
</div>
