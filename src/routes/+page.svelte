<script lang="ts">
  import ArrowDown from 'lucide-svelte/icons/arrow-down';
  import ArrowUp from 'lucide-svelte/icons/arrow-up';
  import ChevronRight from 'lucide-svelte/icons/chevron-right';
  import Cpu from 'lucide-svelte/icons/cpu';
  import Globe from 'lucide-svelte/icons/globe';
  import ListChecks from 'lucide-svelte/icons/list-checks';
  import MessageSquare from 'lucide-svelte/icons/message-square';
  import RadioTower from 'lucide-svelte/icons/radio-tower';
  import RefreshCw from 'lucide-svelte/icons/refresh-cw';
  import ShieldCheck from 'lucide-svelte/icons/shield-check';
  import Users from 'lucide-svelte/icons/users';
  import Wifi from 'lucide-svelte/icons/wifi';
  import Badge from '../lib/components/Badge.svelte';
  import Banner from '../lib/components/Banner.svelte';
  import Button from '../lib/components/Button.svelte';
  import DeviceList from '../lib/components/DeviceList.svelte';
  import ErrorState from '../lib/components/ErrorState.svelte';
  import Gauge from '../lib/components/Gauge.svelte';
  import GlassPanel from '../lib/components/GlassPanel.svelte';
  import PageHeader from '../lib/components/PageHeader.svelte';
  import PageFootnote from '../lib/components/ui/PageFootnote.svelte';
  import PanelHeader from '../lib/components/ui/PanelHeader.svelte';
  import { buttonVariants } from '../lib/components/ui/button-variants';
  import PageLoading from '../lib/components/PageLoading.svelte';
  import RelativeTime from '../lib/components/RelativeTime.svelte';
  import SignalMeter from '../lib/components/SignalMeter.svelte';
  import Sparkline from '../lib/components/Sparkline.svelte';
  import StatCard from '../lib/components/StatCard.svelte';
  import { untrack } from 'svelte';
  import {
    dataUsagePercent,
    formatBitrate,
    formatBytes,
    formatPercent,
  } from '../lib/format';
  import { liveStore } from '../lib/live.svelte';
  import { PromiseResource } from '../lib/promise-resource.svelte';
  import type { ApiError, Result, RouterSnapshot } from '../lib/types';
  import type { PageProps } from './$types';
  import { createRefresher } from '../lib/refresh.svelte';
  import { createSnapshotResource } from '../lib/snapshot-resource.svelte';

  let { data }: PageProps = $props();

  const refresher = createRefresher();
  const refreshing = $derived(refresher.refreshing);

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

  const snapshotSource = createSnapshotResource(() => data.snapshot);
  const dataError = $derived(snapshotSource.dataError);

  let speedHistory = $state({ rx: [] as number[], tx: [] as number[] });
  let lastSpeedStamp: string | null = null;

  const snapshot = $derived(snapshotSource.snapshot);
  const currentError = $derived(liveStore.error ?? dataError);
  const currentUpdated = $derived(liveStore.lastUpdated ?? snapshot?.fetchedAt ?? null);
  const unread = $derived(snapshot?.sms.unread ?? 0);
  const hostWifi = $derived(snapshot?.wifi.find((band) => !band.guest) ?? null);
  const guestWifi = $derived(snapshot?.wifi.find((band) => band.guest) ?? null);
  const usedPercent = $derived(
    dataUsagePercent(snapshot?.lte.dataUsedBytes, snapshot?.lte.dataLimitBytes),
  );
  const wiredCount = $derived(
    snapshot?.devices.filter((device) => device.connection === 'wired').length ?? 0,
  );
  const wifiCount = $derived(
    snapshot?.devices.filter((device) => device.connection.startsWith('host')).length ?? 0,
  );
  const guestCount = $derived(
    snapshot?.devices.filter((device) => device.connection.startsWith('guest')).length ?? 0,
  );
  const wanClass = $derived.by(() => {
    const ip = snapshot?.wan.ipv4;
    if (!ip) return 'No WAN address';
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) return 'Public WAN';
    const [a, b] = parts;
    if (a === 100 && b >= 64 && b <= 127) return 'CGNAT';
    if (a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)) {
      return 'Private WAN';
    }
    return 'Public WAN';
  });
  const cell = $derived(snapshot?.servingCell ?? null);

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

  const refresh = refresher.refresh;

</script>

<svelte:head>
  <title>Overview · Router Dashboard</title>
</svelte:head>

<PageHeader eyebrow="Mercusys MB115-4G" title="Overview">
  {#snippet meta()}
    {#if snapshot?.mode === 'mock'}
      <Badge tone="violet" dot>Demo data</Badge>
    {/if}
    <span class="text-[0.74rem] text-dim">Updated <RelativeTime iso={currentUpdated} /></span>
  {/snippet}

  {#snippet actions()}
    <Button variant="ghost" onclick={refresh} loading={refreshing} class="max-sm:hidden">
      {#if !refreshing}<RefreshCw size={16} />{/if}
      Refresh
    </Button>
  {/snippet}
</PageHeader>

{#if currentError && !snapshot}
  <ErrorState error={currentError} onRetry={refresh} />
{:else if snapshot}
  {#if currentError}
    <Banner tone="danger">
      <strong>{currentError.message}</strong>
      {#if currentError.hint}<span class="text-dim">{currentError.hint}</span>{/if}
    </Banner>
  {/if}

  {#if snapshot.warnings.length}
    <Banner tone="warn">{snapshot.warnings.join(' ')}</Banner>
  {/if}

  <div class="grid grid-cols-[1.25fr_1fr_1fr] gap-4 max-[1240px]:grid-cols-2 max-[760px]:grid-cols-1">
    <div class="flex min-w-0">
      <GlassPanel padding="lg" class="h-full w-full">
        <div class="mb-[0.9rem] flex items-center justify-between gap-3">
          <span class="text-[0.68rem] font-bold uppercase tracking-[0.12em] text-brand">Connection</span>
          <Badge tone={snapshot.wan.connected ? 'success' : 'danger'} dot>
            {snapshot.wan.connected ? 'Online' : 'Offline'}
          </Badge>
        </div>

        <div class="flex items-center justify-between gap-4">
          <div class="grid min-w-0 gap-0.5">
            <span
              class="block overflow-hidden text-ellipsis whitespace-nowrap text-[1.65rem] tabular-nums max-[760px]:text-[1.45rem]"
            >
              {snapshot.wan.ipv4 ?? 'No WAN address'}
            </span>
            <span class="text-dim">
              {snapshot.wan.connectionType ?? 'Cellular'} · {snapshot.lte.isp || 'Unknown ISP'} · {wanClass}
            </span>
          </div>
          <span
            class="grid size-[54px] flex-none place-items-center rounded-2xl border border-brand/25 bg-brand/10 text-brand"
          >
            <Globe size={28} />
          </span>
        </div>

        <div class="mt-4 grid grid-cols-2 gap-x-4 gap-y-[0.65rem]">
          <div class="grid min-w-0 gap-[0.1rem]">
            <span class="text-[0.66rem] uppercase tracking-[0.07em] text-dim">Gateway</span>
            <strong class="break-anywhere font-mono text-[0.82rem] font-semibold">
              {snapshot.wan.gateway ?? '-'}
            </strong>
          </div>
          <div class="grid min-w-0 gap-[0.1rem]">
            <span class="text-[0.66rem] uppercase tracking-[0.07em] text-dim">LAN</span>
            <strong class="break-anywhere font-mono text-[0.82rem] font-semibold">
              {snapshot.lan.ipv4 ?? '-'}
            </strong>
          </div>
          <div class="grid min-w-0 gap-[0.1rem]">
            <span class="text-[0.66rem] uppercase tracking-[0.07em] text-dim">Clients</span>
            <strong class="break-anywhere text-[0.82rem] font-semibold">
              {snapshot.devices.length}
            </strong>
          </div>
        </div>

        <div class="mt-4 flex flex-wrap items-center gap-3">
          <SignalMeter level={snapshot.lte.signalLevel} />
          <span class="text-dim">RSRP {snapshot.lte.rsrp ?? '-'} dBm</span>
        </div>
      </GlassPanel>
    </div>

    <div class="flex min-w-0">
      <GlassPanel padding="lg" class="h-full w-full">
        <div class="mb-[0.9rem] flex items-center justify-between gap-3">
          <span class="text-[0.68rem] font-bold uppercase tracking-[0.12em] text-brand">Mobile network</span>
          <Badge tone={snapshot.lte.connected ? 'success' : 'warn'} dot>
            {snapshot.lte.connected ? 'Connected' : 'Offline'}
          </Badge>
        </div>

        <div class="flex items-center justify-between gap-4">
          <div class="grid min-w-0 gap-0.5">
            <span class="block text-[1.65rem] tabular-nums max-[760px]:text-[1.45rem]">
              {snapshot.lte.networkTypeLabel}
            </span>
            <span class="text-dim">{snapshot.lte.isp || 'Unknown ISP'}</span>
          </div>
          <SignalMeter level={snapshot.lte.signalLevel} size="lg" showLabel={false} />
        </div>

        <div class="mt-4 grid grid-cols-2 gap-x-4 gap-y-[0.65rem]">
          <div class="grid min-w-0 gap-[0.1rem]">
            <span class="text-[0.66rem] uppercase tracking-[0.07em] text-dim">RSRP</span>
            <strong class="break-anywhere text-[0.82rem] font-semibold">
              {snapshot.lte.rsrp ?? '-'} dBm
            </strong>
          </div>
          <div class="grid min-w-0 gap-[0.1rem]">
            <span class="text-[0.66rem] uppercase tracking-[0.07em] text-dim">SNR</span>
            <strong class="break-anywhere text-[0.82rem] font-semibold">
              {snapshot.lte.snr ?? '-'} dB
            </strong>
          </div>
          <div class="grid min-w-0 gap-[0.1rem]">
            <span class="text-[0.66rem] uppercase tracking-[0.07em] text-dim">SIM</span>
            <strong class="break-anywhere text-[0.82rem] font-semibold">{snapshot.lte.simStatusLabel}</strong>
          </div>
          <div class="grid min-w-0 gap-[0.1rem]">
            <span class="text-[0.66rem] uppercase tracking-[0.07em] text-dim">Band</span>
            <strong class="break-anywhere text-[0.82rem] font-semibold">
              {cell?.band ? `LTE B${cell.band}` : snapshot.lte.band ? `LTE B${snapshot.lte.band}` : '-'}
            </strong>
          </div>
        </div>

        <div class="mt-3 flex flex-wrap items-center gap-2">
          {#if snapshot.lte.roaming}<Badge tone="warn">Roaming</Badge>{/if}
          <a class="inline-flex items-center gap-0.5 text-[0.78rem] font-semibold text-brand" href="/cellular">
            Serving cell &amp; signal history <ChevronRight size={14} />
          </a>
        </div>
      </GlassPanel>
    </div>

    <div class="flex min-w-0 max-[1240px]:col-span-full max-[760px]:col-span-auto">
      <GlassPanel padding="lg" class="h-full w-full">
        <div class="mb-[0.9rem] flex items-center justify-between gap-3">
          <span class="text-[0.68rem] font-bold uppercase tracking-[0.12em] text-brand">Data</span>
          <Badge tone="accent">
            {snapshot.lte.dataLimitBytes
              ? `${formatBytes(snapshot.lte.dataUsedBytes)} / ${formatBytes(snapshot.lte.dataLimitBytes)}`
              : formatBytes(snapshot.lte.dataUsedBytes)}
          </Badge>
        </div>

        <div class="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-[1.1rem] max-[760px]:grid-cols-1">
          <Gauge
            value={usedPercent ?? 0}
            label="used"
            display={usedPercent === null
              ? formatBytes(snapshot.lte.dataUsedBytes)
              : formatPercent(usedPercent)}
            tone={usedPercent !== null && usedPercent > 0.85 ? 'warn' : 'accent'}
          />

          <div class="grid min-w-0 gap-[0.7rem]">
            <div class="grid min-w-0 grid-cols-[auto_auto] items-center gap-x-2.5 gap-y-[0.15rem]">
              <div class="inline-flex items-center gap-[0.3rem] text-[0.74rem] text-dim">
                <ArrowDown size={14} /><span>Down</span>
              </div>
              <strong class="justify-self-end font-mono text-[0.82rem] tabular-nums">
                {formatBitrate(snapshot.lte.rxSpeedBps)}
              </strong>
              <div class="col-span-full">
                <Sparkline
                  values={speedHistory.rx}
                  height={28}
                  stroke="var(--accent)"
                  fill="var(--accent)"
                  label="Download speed trend"
                />
              </div>
            </div>
            <div class="grid min-w-0 grid-cols-[auto_auto] items-center gap-x-2.5 gap-y-[0.15rem]">
              <div class="inline-flex items-center gap-[0.3rem] text-[0.74rem] text-dim">
                <ArrowUp size={14} /><span>Up</span>
              </div>
              <strong class="justify-self-end font-mono text-[0.82rem] tabular-nums">
                {formatBitrate(snapshot.lte.txSpeedBps)}
              </strong>
              <div class="col-span-full">
                <Sparkline
                  values={speedHistory.tx}
                  height={28}
                  stroke="var(--accent-2)"
                  fill="var(--accent-2)"
                  label="Upload speed trend"
                />
              </div>
            </div>
          </div>
        </div>
      </GlassPanel>
    </div>
  </div>

  <div class="mt-4 grid grid-cols-3 gap-4 max-[1240px]:grid-cols-2 max-[760px]:grid-cols-1">
    <StatCard
      label="Devices"
      value={String(snapshot.devices.length)}
      hint={`${wiredCount} wired · ${wifiCount} Wi-Fi · ${guestCount} guest`}
      tone="accent"
    >
      {#snippet icon()}<Users size={16} />{/snippet}
      <div class="grid gap-1 border-t border-border pt-1.5">
        {#each snapshot.devices.slice(0, 3) as device (device.mac)}
          <div class="flex items-center justify-between gap-2 text-[0.76rem] tabular-nums">
            <span class="truncate">{device.hostname || device.ip}</span>
            <span class="flex-none font-mono text-[0.68rem] text-dim">{device.ip}</span>
          </div>
        {/each}
      </div>
    </StatCard>

    <StatCard
      label="Host Wi-Fi"
      value={hostWifi?.enabled ? (hostWifi.ssid ?? 'Enabled') : 'Disabled'}
      hint={hostWifi
        ? `${hostWifi.band} · channel ${hostWifi.channel ?? '-'} · ${hostWifi.clients} clients`
        : 'Not reported'}
      tone={hostWifi?.enabled ? 'success' : 'warn'}
    >
      {#snippet icon()}<Wifi size={16} />{/snippet}
      <span class="text-dim">Guest {guestWifi ? (guestWifi.enabled ? 'on' : 'off') : 'not reported'}</span>
      <a class="inline-flex items-center gap-0.5 text-[0.78rem] font-semibold text-brand" href="/wifi">
        Manage Wi-Fi <ChevronRight size={14} />
      </a>
    </StatCard>

    <StatCard
      label="Messages"
      value={String(unread)}
      unit="unread"
      hint={snapshot.sms.latest[0]?.from
        ? `Latest from ${snapshot.sms.latest[0].from}`
        : 'No messages yet'}
      tone={unread > 0 ? 'warn' : 'default'}
    >
      {#snippet icon()}<MessageSquare size={16} />{/snippet}
      <a class="inline-flex items-center gap-0.5 text-[0.78rem] font-semibold text-brand" href="/sms">
        Open inbox <ChevronRight size={14} />
      </a>
    </StatCard>
  </div>

  <div class="mt-4 grid gap-4">
    <GlassPanel padding="lg">
      <PanelHeader eyebrow="Clients" title="Connected devices">
        {#snippet actions()}
          <a class={buttonVariants('ghost', 'sm')} href="/devices">
            View all <ChevronRight size={14} />
          </a>
        {/snippet}
      </PanelHeader>
      <DeviceList devices={snapshot.devices.slice(0, 6)} compact />
    </GlassPanel>
  </div>

  <div class="mt-4 grid grid-cols-3 gap-3 max-[1240px]:grid-cols-2 max-[760px]:grid-cols-1">
    <a
      class="glass flex items-center gap-2.5 px-3 py-2.5 text-muted transition hover:border-border-strong hover:bg-brand/5 hover:text-fg"
      href="/devices"
    >
      <Users size={16} class="flex-none text-brand" />
      <span class="grid min-w-0 flex-1">
        <strong class="text-[0.82rem] font-semibold">Devices</strong>
        <small class="truncate text-[0.68rem] text-dim">Aliases, groups, presence history</small>
      </span>
      <ChevronRight size={14} class="flex-none text-dim" />
    </a>
    <a
      class="glass flex items-center gap-2.5 px-3 py-2.5 text-muted transition hover:border-border-strong hover:bg-brand/5 hover:text-fg"
      href="/traffic"
    >
      <ArrowDown size={16} class="flex-none text-brand" />
      <span class="grid min-w-0 flex-1">
        <strong class="text-[0.82rem] font-semibold">Traffic</strong>
        <small class="truncate text-[0.68rem] text-dim">Traffic history and alerts</small>
      </span>
      <ChevronRight size={14} class="flex-none text-dim" />
    </a>
    <a
      class="glass flex items-center gap-2.5 px-3 py-2.5 text-muted transition hover:border-border-strong hover:bg-brand/5 hover:text-fg"
      href="/diagnostics"
    >
      <ShieldCheck size={16} class="flex-none text-brand" />
      <span class="grid min-w-0 flex-1">
        <strong class="text-[0.82rem] font-semibold">Diagnostics</strong>
        <small class="truncate text-[0.68rem] text-dim">Connectivity and network checks</small>
      </span>
      <ChevronRight size={14} class="flex-none text-dim" />
    </a>
    <a
      class="glass flex items-center gap-2.5 px-3 py-2.5 text-muted transition hover:border-border-strong hover:bg-brand/5 hover:text-fg"
      href="/cellular"
    >
      <RadioTower size={16} class="flex-none text-brand" />
      <span class="grid min-w-0 flex-1">
        <strong class="text-[0.82rem] font-semibold">Cellular</strong>
        <small class="truncate text-[0.68rem] text-dim">Serving cell and signal history</small>
      </span>
      <ChevronRight size={14} class="flex-none text-dim" />
    </a>
    <a
      class="glass flex items-center gap-2.5 px-3 py-2.5 text-muted transition hover:border-border-strong hover:bg-brand/5 hover:text-fg"
      href="/system"
    >
      <Cpu size={16} class="flex-none text-brand" />
      <span class="grid min-w-0 flex-1">
        <strong class="text-[0.82rem] font-semibold">System</strong>
        <small class="truncate text-[0.68rem] text-dim">Firmware, event history and reboot</small>
      </span>
      <ChevronRight size={14} class="flex-none text-dim" />
    </a>
    <a
      class="glass flex items-center gap-2.5 px-3 py-2.5 text-muted transition hover:border-border-strong hover:bg-brand/5 hover:text-fg"
      href="/capabilities"
    >
      <ListChecks size={16} class="flex-none text-brand" />
      <span class="grid min-w-0 flex-1">
        <strong class="text-[0.82rem] font-semibold">Capabilities</strong>
        <small class="truncate text-[0.68rem] text-dim">Feature availability and limits</small>
      </span>
      <ChevronRight size={14} class="flex-none text-dim" />
    </a>
  </div>

  <PageFootnote>
    <ShieldCheck size={14} />
    Router credentials stay private.
  </PageFootnote>
{:else}
  <PageLoading label="Loading overview…" panels={4} />
{/if}
