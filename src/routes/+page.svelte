<script lang="ts">
  import { enhance } from '$app/forms';
  import { invalidateAll } from '$app/navigation';
  import ArrowDown from 'lucide-svelte/icons/arrow-down';
  import ArrowUp from 'lucide-svelte/icons/arrow-up';
  import ChevronRight from 'lucide-svelte/icons/chevron-right';
  import Cpu from 'lucide-svelte/icons/cpu';
  import Globe from 'lucide-svelte/icons/globe';
  import MessageSquare from 'lucide-svelte/icons/message-square';
  import Power from 'lucide-svelte/icons/power';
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
  import RelativeTime from '../lib/components/RelativeTime.svelte';
  import SignalMeter from '../lib/components/SignalMeter.svelte';
  import Sparkline from '../lib/components/Sparkline.svelte';
  import StatCard from '../lib/components/StatCard.svelte';
  import Toggle from '../lib/components/Toggle.svelte';
  import {
    dataUsagePercent,
    formatBitrate,
    formatBytes,
    formatDuration,
    formatPercent,
  } from '../lib/format';
  import { pushToast } from '../lib/toasts.svelte';
  import type { ApiError, Result, RouterSnapshot } from '../lib/types';
  import type { PageProps } from './$types';

  let { data, form }: PageProps = $props();

  type ActionData = { success?: string; error?: ApiError };

  let live = $state<RouterSnapshot | null>(null);
  let error = $state<ApiError | null>(null);
  let connected = $state(false);
  let lastUpdated = $state<string | null>(null);
  let refreshing = $state(false);
  let rebootForm: HTMLFormElement | undefined;

  let speedHistory = $state({ rx: [] as number[], tx: [] as number[] });

  const snapshot = $derived(live ?? data.snapshot);
  const currentError = $derived(live ? error : (error ?? data.error));
  const currentUpdated = $derived(lastUpdated ?? data.snapshot?.fetchedAt ?? null);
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

  let handledForm: ActionData | null = null;

  $effect(() => {
    const action = form as ActionData | null;
    if (!action || action === handledForm) return;
    handledForm = action;
    if (action.success) pushToast('success', action.success);
    if (action.error) pushToast('error', action.error.message, action.error.hint);
  });

  $effect(() => {
    const source = new EventSource('/api/stream');

    source.onopen = () => {
      connected = true;
    };

    source.onerror = () => {
      connected = false;
    };

    source.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data) as Result<RouterSnapshot>;
        if (payload.ok) {
          live = payload.data;
          error = null;
          lastUpdated = payload.data.fetchedAt;
          const rx = payload.data.lte.rxSpeedBps ?? 0;
          const tx = payload.data.lte.txSpeedBps ?? 0;
          speedHistory = {
            rx: [...speedHistory.rx, rx].slice(-24),
            tx: [...speedHistory.tx, tx].slice(-24),
          };
        } else {
          error = payload.error;
        }
        connected = true;
      } catch {
        // Ignore malformed frames and wait for the next one.
      }
    };

    return () => source.close();
  });

  async function refresh() {
    refreshing = true;
    try {
      await invalidateAll();
    } finally {
      refreshing = false;
    }
  }

  function confirmReboot() {
    if (!rebootForm) return;
    if (confirm('Reboot the router? The connection will drop for about a minute.')) {
      rebootForm.requestSubmit();
    }
  }
</script>

<svelte:head>
  <title>Overview · Router Dashboard</title>
</svelte:head>

<PageHeader
  eyebrow="Mercusys MB115-4G"
  title="Overview"
  description="A live, server-rendered view of your router. Every request is proxied by this server, so the router's UI never runs in your browser."
>
  {#snippet meta()}
    <Badge
      tone={snapshot?.mode === 'mock' ? 'violet' : connected ? 'success' : 'warn'}
      dot
    >
      {snapshot?.mode === 'mock'
        ? 'Demo data'
        : connected
          ? 'Live stream'
          : 'Reconnecting'}
    </Badge>
    <span class="dim">Updated <RelativeTime iso={currentUpdated} /></span>
  {/snippet}

  {#snippet actions()}
    <Button variant="ghost" onclick={refresh} loading={refreshing}>
      {#if !refreshing}<RefreshCw size={16} />{/if}
      Refresh
    </Button>
    <form method="POST" action="?/reboot" bind:this={rebootForm} use:enhance>
      <Button variant="danger" type="button" onclick={confirmReboot}>
        <Power size={16} />
        Reboot
      </Button>
    </form>
  {/snippet}
</PageHeader>

{#if currentError && !snapshot}
  <ErrorState error={currentError} onRetry={refresh} />
{:else if snapshot}
  {#if currentError}
    <Banner tone="danger">
      <strong>{currentError.message}</strong>
      {#if currentError.hint}<span class="dim">{currentError.hint}</span>{/if}
    </Banner>
  {/if}

  {#if snapshot.warnings.length}
    <Banner tone="warn">{snapshot.warnings.join(' ')}</Banner>
  {/if}

  <div class="hero-grid">
    <div class="hero-cell">
      <GlassPanel padding="lg">
        <div class="card-head">
          <span class="eyebrow">Connection</span>
          <Badge tone={snapshot.wan.connected ? 'success' : 'danger'} dot>
            {snapshot.wan.connected ? 'Online' : 'Offline'}
          </Badge>
        </div>

        <div class="connection-main">
          <div class="connection-copy">
            <span class="big-value mono">{snapshot.wan.ipv4 ?? 'No WAN address'}</span>
            <span class="dim">
              {snapshot.wan.connectionType ?? 'Cellular'} · {snapshot.lte.isp || 'Unknown ISP'}
            </span>
          </div>
          <span class="connection-icon"><Globe size={28} /></span>
        </div>

        <div class="meta-grid">
          <div>
            <span>Gateway</span>
            <strong class="mono">{snapshot.wan.gateway ?? '-'}</strong>
          </div>
          <div>
            <span>Uptime</span>
            <strong>{formatDuration(snapshot.wan.uptimeSeconds ?? snapshot.system.uptimeSeconds)}</strong>
          </div>
          <div>
            <span>LAN</span>
            <strong class="mono">{snapshot.lan.ipv4 ?? '-'}</strong>
          </div>
          <div>
            <span>Clients</span>
            <strong>{snapshot.devices.length}</strong>
          </div>
        </div>

        <div class="signal-row">
          <SignalMeter level={snapshot.lte.signalLevel} />
          <span class="dim">RSRP {snapshot.lte.rsrp ?? '-'} dBm</span>
        </div>
      </GlassPanel>
    </div>

    <div class="hero-cell">
      <GlassPanel padding="lg">
        <div class="card-head">
          <span class="eyebrow">Mobile network</span>
          <Badge tone={snapshot.lte.connected ? 'success' : 'warn'} dot>
            {snapshot.lte.connected ? 'Connected' : 'Offline'}
          </Badge>
        </div>

        <div class="lte-main">
          <div class="connection-copy">
            <span class="big-value">{snapshot.lte.networkTypeLabel}</span>
            <span class="dim">{snapshot.lte.isp || 'Unknown ISP'}</span>
          </div>
          <SignalMeter level={snapshot.lte.signalLevel} size="lg" showLabel={false} />
        </div>

        <div class="meta-grid">
          <div>
            <span>RSRP</span>
            <strong>{snapshot.lte.rsrp ?? '-'} dBm</strong>
          </div>
          <div>
            <span>RSRQ</span>
            <strong>{snapshot.lte.rsrq ?? '-'} dB</strong>
          </div>
          <div>
            <span>SNR</span>
            <strong>{snapshot.lte.snr ?? '-'} dB</strong>
          </div>
          <div>
            <span>SIM</span>
            <strong>{snapshot.lte.simStatusLabel}</strong>
          </div>
        </div>

        {#if snapshot.lte.roaming}<Badge tone="warn">Roaming</Badge>{/if}
      </GlassPanel>
    </div>

    <div class="hero-cell usage-cell">
      <GlassPanel padding="lg">
        <div class="card-head">
          <span class="eyebrow">Data</span>
          <Badge tone="accent">
            {snapshot.lte.dataLimitBytes
              ? `${formatBytes(snapshot.lte.dataUsedBytes)} / ${formatBytes(snapshot.lte.dataLimitBytes)}`
              : formatBytes(snapshot.lte.dataUsedBytes)}
          </Badge>
        </div>

        <div class="usage-body">
          <Gauge
            value={usedPercent ?? 0}
            label="used"
            display={usedPercent === null
              ? formatBytes(snapshot.lte.dataUsedBytes)
              : formatPercent(usedPercent)}
            tone={usedPercent !== null && usedPercent > 0.85 ? 'warn' : 'accent'}
          />

          <div class="speeds">
            <div class="speed-row">
              <div class="speed-label"><ArrowDown size={14} /><span>Down</span></div>
              <strong class="mono">{formatBitrate(snapshot.lte.rxSpeedBps)}</strong>
              <Sparkline
                values={speedHistory.rx}
                height={28}
                stroke="var(--accent)"
                fill="var(--accent)"
                label="Download speed trend"
              />
            </div>
            <div class="speed-row">
              <div class="speed-label"><ArrowUp size={14} /><span>Up</span></div>
              <strong class="mono">{formatBitrate(snapshot.lte.txSpeedBps)}</strong>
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
      </GlassPanel>
    </div>
  </div>

  <div class="stats-grid">
    <StatCard
      label="Devices"
      value={String(snapshot.devices.length)}
      hint={`${wiredCount} wired · ${wifiCount} Wi-Fi · ${guestCount} guest`}
      tone="accent"
    >
      {#snippet icon()}<Users size={16} />{/snippet}
      <div class="mini-devices">
        {#each snapshot.devices.slice(0, 3) as device (device.mac)}
          <span class="mini-device">
            <span>{device.hostname || device.ip}</span>
            <span class="dim mono">{device.ip}</span>
          </span>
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
      {#if hostWifi}
        <form method="POST" action="?/toggleWifi" use:enhance class="inline-form">
          <input type="hidden" name="id" value={hostWifi.id} />
          <input type="hidden" name="enabled" value={hostWifi.enabled ? '0' : '1'} />
          <Toggle
            checked={hostWifi.enabled}
            label={`${hostWifi.enabled ? 'Disable' : 'Enable'} host Wi-Fi`}
          />
          <span class="dim">{hostWifi.enabled ? 'On' : 'Off'}</span>
        </form>
      {/if}
      {#if guestWifi}
        <form method="POST" action="?/toggleWifi" use:enhance class="inline-form">
          <input type="hidden" name="id" value={guestWifi.id} />
          <input type="hidden" name="enabled" value={guestWifi.enabled ? '0' : '1'} />
          <Toggle
            checked={guestWifi.enabled}
            label={`${guestWifi.enabled ? 'Disable' : 'Enable'} guest Wi-Fi`}
          />
          <span class="dim">Guest</span>
        </form>
      {/if}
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
      <a class="stat-link" href="/sms">Open inbox <ChevronRight size={14} /></a>
    </StatCard>

    <StatCard
      label="System"
      value={formatPercent(snapshot.system.cpuUsage)}
      hint={`Memory ${formatPercent(snapshot.system.memoryUsage)}`}
    >
      {#snippet icon()}<Cpu size={16} />{/snippet}
      <div class="bar-row">
        <span>CPU</span>
        <div class="bars">
          <span style="width: {Math.round((snapshot.system.cpuUsage ?? 0) * 100)}%"></span>
        </div>
      </div>
      <div class="bar-row">
        <span>MEM</span>
        <div class="bars">
          <span style="width: {Math.round((snapshot.system.memoryUsage ?? 0) * 100)}%"></span>
        </div>
      </div>
    </StatCard>
  </div>

  <div class="bottom-grid">
    <div class="bottom-cell">
      <GlassPanel padding="lg">
        <div class="panel-head">
          <div>
            <span class="eyebrow">Clients</span>
            <h2>Connected devices</h2>
          </div>
          <a class="btn btn-ghost btn-sm" href="/network">
            View all <ChevronRight size={14} />
          </a>
        </div>
        <DeviceList devices={snapshot.devices.slice(0, 6)} compact />
      </GlassPanel>
    </div>

    <div class="bottom-cell">
      <GlassPanel padding="lg">
        <div class="panel-head">
          <div>
            <span class="eyebrow">System</span>
            <h2>Router health</h2>
          </div>
        </div>

        <div class="health-grid">
          <Gauge
            value={snapshot.system.cpuUsage ?? 0}
            label="CPU"
            size={92}
            tone={(snapshot.system.cpuUsage ?? 0) > 0.8 ? 'warn' : 'accent'}
          />
          <Gauge
            value={snapshot.system.memoryUsage ?? 0}
            label="Memory"
            size={92}
            tone={(snapshot.system.memoryUsage ?? 0) > 0.85 ? 'warn' : 'success'}
          />
        </div>

        <div class="meta-list">
          <div><span>Model</span><strong>{snapshot.firmware.model}</strong></div>
          <div>
            <span>Firmware</span>
            <strong class="mono">{snapshot.firmware.softwareVersion || '-'}</strong>
          </div>
          <div>
            <span>Uptime</span>
            <strong>{formatDuration(snapshot.system.uptimeSeconds ?? snapshot.wan.uptimeSeconds)}</strong>
          </div>
          <div><span>Router</span><strong class="mono">{snapshot.routerHost}</strong></div>
        </div>
      </GlassPanel>
    </div>
  </div>

  <p class="footnote">
    <ShieldCheck size={14} />
    Credentials stay on this server. The browser only receives normalized dashboard data.
  </p>
{/if}

<style>
  .hero-grid {
    display: grid;
    grid-template-columns: 1.25fr 1fr 1fr;
    gap: 1rem;
  }

  .hero-cell,
  .bottom-cell {
    display: flex;
    min-width: 0;
  }

  .hero-cell :global(.glass),
  .bottom-cell :global(.glass) {
    flex: 1;
    height: 100%;
  }

  .card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    margin-bottom: 0.9rem;
  }

  .eyebrow {
    color: var(--accent);
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .big-value {
    display: block;
    overflow: hidden;
    font-size: 1.65rem;
    font-variant-numeric: tabular-nums;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .connection-main,
  .lte-main {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
  }

  .connection-copy {
    display: grid;
    min-width: 0;
    gap: 0.15rem;
  }

  .connection-icon {
    display: grid;
    width: 54px;
    height: 54px;
    flex: none;
    place-items: center;
    border: 1px solid color-mix(in oklch, var(--accent) 25%, transparent);
    border-radius: 1rem;
    background: color-mix(in oklch, var(--accent) 10%, transparent);
    color: var(--accent);
  }

  .meta-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.65rem 1rem;
    margin-top: 1rem;
  }

  .meta-grid div {
    display: grid;
    gap: 0.1rem;
    min-width: 0;
  }

  .meta-grid span {
    color: var(--text-dim);
    font-size: 0.66rem;
    letter-spacing: 0.07em;
    text-transform: uppercase;
  }

  .meta-grid strong {
    overflow-wrap: anywhere;
    font-size: 0.82rem;
    font-weight: 600;
  }

  .signal-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
    margin-top: 1rem;
  }

  .usage-body {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 1.1rem;
    align-items: center;
  }

  .speeds {
    display: grid;
    gap: 0.7rem;
    min-width: 0;
  }

  .speed-row {
    display: grid;
    grid-template-columns: auto auto;
    align-items: center;
    gap: 0.15rem 0.6rem;
    min-width: 0;
  }

  .speed-row :global(.sparkline) {
    grid-column: 1 / -1;
  }

  .speed-label {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    color: var(--text-dim);
    font-size: 0.74rem;
  }

  .speed-row strong {
    justify-self: end;
    font-size: 0.82rem;
  }

  .stats-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 1rem;
    margin-top: 1rem;
  }

  .mini-devices {
    display: grid;
    gap: 0.2rem;
    padding-top: 0.35rem;
    border-top: 1px solid var(--border);
  }

  .mini-device {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.76rem;
  }

  .mini-device span:first-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mini-device span:last-child {
    flex: none;
    font-size: 0.68rem;
  }

  .inline-form {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .stat-link {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    color: var(--accent);
    font-size: 0.78rem;
    font-weight: 600;
  }

  .bar-row {
    display: grid;
    grid-template-columns: 2.2rem minmax(0, 1fr);
    align-items: center;
    gap: 0.5rem;
  }

  .bar-row > span {
    color: var(--text-dim);
    font-size: 0.64rem;
    letter-spacing: 0.06em;
  }

  .bars {
    height: 6px;
    overflow: hidden;
    border-radius: 999px;
    background: color-mix(in oklch, var(--text-dim) 16%, transparent);
  }

  .bars span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: linear-gradient(90deg, var(--accent), var(--accent-teal));
  }

  .bottom-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
    gap: 1rem;
    margin-top: 1rem;
  }

  .panel-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 0.9rem;
  }

  .panel-head h2 {
    margin-top: 0.15rem;
    font-size: 1.1rem;
  }

  .health-grid {
    display: flex;
    justify-content: space-around;
    gap: 1rem;
    margin: 0.5rem 0 1.1rem;
  }

  .meta-list {
    display: grid;
    gap: 0.5rem;
  }

  .meta-list div {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding-bottom: 0.45rem;
    border-bottom: 1px solid color-mix(in oklch, var(--border) 60%, transparent);
  }

  .meta-list div:last-child {
    border-bottom: none;
  }

  .meta-list span {
    color: var(--text-dim);
    font-size: 0.72rem;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .meta-list strong {
    overflow-wrap: anywhere;
    font-size: 0.8rem;
    font-weight: 600;
    text-align: right;
  }

  .footnote {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    margin-top: 1.25rem;
    color: var(--text-dim);
    font-size: 0.74rem;
  }

  @media (max-width: 1240px) {
    .hero-grid {
      grid-template-columns: 1fr 1fr;
    }

    .usage-cell {
      grid-column: 1 / -1;
    }

    .stats-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .bottom-grid {
      grid-template-columns: 1fr;
    }
  }

  @media (max-width: 760px) {
    .hero-grid,
    .stats-grid {
      grid-template-columns: 1fr;
    }

    .usage-cell {
      grid-column: auto;
    }

    .usage-body {
      grid-template-columns: 1fr;
    }

    .big-value {
      font-size: 1.45rem;
    }
  }
</style>
