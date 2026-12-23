<script lang="ts">
  import { untrack } from 'svelte';
  import ArrowDown from 'lucide-svelte/icons/arrow-down';
  import ArrowUp from 'lucide-svelte/icons/arrow-up';
  import ArrowDownUp from 'lucide-svelte/icons/arrow-down-up';
  import Gauge from 'lucide-svelte/icons/gauge';
  import Badge from '../Badge.svelte';
  import Banner from '../Banner.svelte';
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

  const snapshot = $derived(liveStore.snapshot);
  const currentError = $derived(liveStore.error);
  const isMock = $derived(mode === 'mock' || snapshot?.mode === 'mock');
  const currentRx = $derived(lastSample?.rxSpeedBps ?? snapshot?.lte.rxSpeedBps ?? null);
  const currentTx = $derived(lastSample?.txSpeedBps ?? snapshot?.lte.txSpeedBps ?? null);
  const rateHint = $derived(
    isMock
      ? 'Demo data'
      : lastSample
        ? 'Live sample'
        : snapshot
          ? 'Current rate'
          : 'Waiting for first sample',
  );
  const routerLimitBytes = $derived(
    lastSample?.dataLimitBytes ?? snapshot?.lte.dataLimitBytes ?? null,
  );
  const routerUsedBytes = $derived(
    lastSample?.dataUsedBytes ?? snapshot?.lte.dataUsedBytes ?? null,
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
  let lastSpeedT: number | null = untrack(() => lastSample?.t ?? null);

  $effect(() => {
    const sample = lastSample;
    if (!sample) return;
    if (lastSpeedT !== null && sample.t <= lastSpeedT) return;
    lastSpeedT = sample.t;
    const previous = untrack(() => speedHistory);
    speedHistory = {
      rx: [...previous.rx, sample.rxSpeedBps ?? 0].slice(-24),
      tx: [...previous.tx, sample.txSpeedBps ?? 0].slice(-24),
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
