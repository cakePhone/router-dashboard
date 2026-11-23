<script lang="ts">
  import { enhance } from '$app/forms';
  import { invalidateAll } from '$app/navigation';
  import Activity from 'lucide-svelte/icons/activity';
  import Cpu from 'lucide-svelte/icons/cpu';
  import Database from 'lucide-svelte/icons/database';
  import Globe from 'lucide-svelte/icons/globe';
  import Power from 'lucide-svelte/icons/power';
  import RefreshCw from 'lucide-svelte/icons/refresh-cw';
  import RotateCcw from 'lucide-svelte/icons/rotate-ccw';
  import ShieldCheck from 'lucide-svelte/icons/shield-check';
  import Terminal from 'lucide-svelte/icons/terminal';
  import Wifi from 'lucide-svelte/icons/wifi';
  import WifiOff from 'lucide-svelte/icons/wifi-off';
  import Badge from '../../lib/components/Badge.svelte';
  import Banner from '../../lib/components/Banner.svelte';
  import Button from '../../lib/components/Button.svelte';
  import ErrorState from '../../lib/components/ErrorState.svelte';
  import Gauge from '../../lib/components/Gauge.svelte';
  import GlassPanel from '../../lib/components/GlassPanel.svelte';
  import PageHeader from '../../lib/components/PageHeader.svelte';
  import RelativeTime from '../../lib/components/RelativeTime.svelte';
  import Toggle from '../../lib/components/Toggle.svelte';
  import {
    dataUsagePercent,
    formatBitrate,
    formatBytes,
    formatDuration,
  } from '../../lib/format';
  import { pushToast } from '../../lib/toasts.svelte';
  import type { ApiError } from '../../lib/types';
  import type { PageProps } from './$types';

  let { data, form }: PageProps = $props();

  type ActionData = { success?: string; error?: ApiError; action?: string };
  type Health = {
    ok: boolean;
    mode: string;
    latencyMs: number;
    error?: ApiError | null;
    firmware?: { model: string; softwareVersion: string } | null;
    fetchedAt?: string | null;
  };

  let refreshing = $state(false);
  let rebootForm: HTMLFormElement | undefined;
  let handledForm: ActionData | null = null;
  let health = $state<Health | null>(null);
  let healthLoading = $state(false);
  let healthError = $state<string | null>(null);

  const snapshot = $derived(data.snapshot);
  const hostWifi = $derived(snapshot?.wifi.find((band) => !band.guest) ?? null);
  const guestWifi = $derived(snapshot?.wifi.find((band) => band.guest) ?? null);
  const bands = $derived(
    [hostWifi, guestWifi].filter((band): band is NonNullable<typeof band> => band !== null),
  );
  const usedPercent = $derived(
    dataUsagePercent(snapshot?.lte.dataUsedBytes, snapshot?.lte.dataLimitBytes),
  );

  $effect(() => {
    const action = form as ActionData | null;
    if (!action || action === handledForm) return;
    handledForm = action;
    if (action.success) pushToast('success', action.success);
    if (action.error) pushToast('error', action.error.message, action.error.hint);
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

  async function runHealthCheck() {
    healthLoading = true;
    healthError = null;

    try {
      const response = await fetch('/api/health', { headers: { Accept: 'application/json' } });
      const payload = (await response.json()) as Health;
      health = payload;
      if (!payload.ok) healthError = payload.error?.message ?? 'Health check failed.';
    } catch {
      healthError = 'Could not reach the dashboard server.';
    } finally {
      healthLoading = false;
    }
  }
</script>

<svelte:head>
  <title>Settings · Router Dashboard</title>
</svelte:head>

<PageHeader
  eyebrow="System"
  title="Settings"
  description="Safe controls and read-only router details. Destructive actions are clearly marked."
>
  {#snippet meta()}
    <Badge
      tone={snapshot?.mode === 'mock' ? 'violet' : snapshot ? 'success' : 'neutral'}
      dot
    >
      {snapshot?.mode === 'mock' ? 'Demo data' : snapshot ? 'Live' : 'Offline'}
    </Badge>
    <span class="dim">Updated <RelativeTime iso={snapshot?.fetchedAt} /></span>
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

{#if data.error && !snapshot}
  <ErrorState error={data.error} onRetry={refresh} />
{:else if snapshot}
  {#if snapshot.warnings.length}
    <Banner tone="warn">{snapshot.warnings.join(' ')}</Banner>
  {/if}

  <div class="settings-grid">
    <GlassPanel padding="lg">
      <div class="panel-head">
        <div>
          <span class="eyebrow">Wireless</span>
          <h2>Wi-Fi networks</h2>
        </div>
        <span class="head-icon"><Wifi size={18} /></span>
      </div>

      <div class="band-list">
        {#each bands as band (band.id)}
          <div class="band-row">
            <span class="band-icon" class:off={!band.enabled}>
              {#if band.enabled}<Wifi size={18} />{:else}<WifiOff size={18} />{/if}
            </span>
            <div class="band-copy">
              <strong>{band.ssid ?? (band.guest ? 'Guest network' : 'Host network')}</strong>
              <span>
                {band.band}{band.channel ? ` · channel ${band.channel}` : ''}{band.encryption
                  ? ` · ${band.encryption}`
                  : ''}
              </span>
            </div>
            <div class="band-meta">
              <span>{band.clients} clients</span>
              <Badge tone={band.enabled ? 'success' : 'neutral'}>
                {band.enabled ? 'On' : 'Off'}
              </Badge>
            </div>
            <form method="POST" action="?/toggleWifi" use:enhance>
              <input type="hidden" name="id" value={band.id} />
              <input type="hidden" name="enabled" value={band.enabled ? '0' : '1'} />
              <Toggle
                checked={band.enabled}
                label={`${band.enabled ? 'Disable' : 'Enable'} ${band.guest ? 'guest' : 'host'} Wi-Fi`}
              />
            </form>
          </div>
        {/each}
      </div>

      <p class="note">
        SSID and password editing are not exposed by the verified MB115 API path. Use the router UI
        for those fields.
      </p>
    </GlassPanel>

    <GlassPanel padding="lg">
      <div class="panel-head">
        <div>
          <span class="eyebrow">LTE</span>
          <h2>Mobile network</h2>
        </div>
        <span class="head-icon"><Database size={18} /></span>
      </div>

      <div class="detail-list">
        <div><span>Network</span><strong>{snapshot.lte.networkTypeLabel}</strong></div>
        <div><span>ISP</span><strong>{snapshot.lte.isp || '-'}</strong></div>
        <div><span>Signal</span><strong>{snapshot.lte.signalLevel} / 5</strong></div>
        <div><span>RSRP</span><strong>{snapshot.lte.rsrp ?? '-'} dBm</strong></div>
        <div><span>SIM</span><strong>{snapshot.lte.simStatusLabel}</strong></div>
        <div><span>Roaming</span><strong>{snapshot.lte.roaming ? 'Yes' : 'No'}</strong></div>
        <div><span>Data used</span><strong>{formatBytes(snapshot.lte.dataUsedBytes)}</strong></div>
        <div>
          <span>Data limit</span>
          <strong>{formatBytes(snapshot.lte.dataLimitBytes)}</strong>
        </div>
        <div>
          <span>Down / Up</span>
          <strong>
            {formatBitrate(snapshot.lte.rxSpeedBps)} / {formatBitrate(snapshot.lte.txSpeedBps)}
          </strong>
        </div>
      </div>

      <div class="usage-bar" aria-hidden="true">
        <span style="width: {Math.round((usedPercent ?? 0) * 100)}%"></span>
      </div>

      <p class="note">The data limit and network mode are read-only here.</p>
    </GlassPanel>

    <GlassPanel padding="lg">
      <div class="panel-head">
        <div>
          <span class="eyebrow">System</span>
          <h2>Router health</h2>
        </div>
        <span class="head-icon"><Cpu size={18} /></span>
      </div>

      <div class="gauge-row">
        <Gauge
          value={snapshot.system.cpuUsage ?? 0}
          label="CPU"
          size={96}
          tone={(snapshot.system.cpuUsage ?? 0) > 0.8 ? 'warn' : 'accent'}
        />
        <Gauge
          value={snapshot.system.memoryUsage ?? 0}
          label="Memory"
          size={96}
          tone={(snapshot.system.memoryUsage ?? 0) > 0.85 ? 'warn' : 'success'}
        />
      </div>

      <div class="detail-list">
        <div><span>Model</span><strong>{snapshot.firmware.model}</strong></div>
        <div>
          <span>Hardware</span>
          <strong>{snapshot.firmware.hardwareVersion || '-'}</strong>
        </div>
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

    <GlassPanel padding="lg">
      <div class="panel-head">
        <div>
          <span class="eyebrow">Diagnostics</span>
          <h2>Connection checks</h2>
        </div>
        <span class="head-icon"><Terminal size={18} /></span>
      </div>

      <div class="detail-list">
        <div><span>Router host</span><strong class="mono">{snapshot.routerHost}</strong></div>
        <div><span>Mode</span><strong>{snapshot.mode}</strong></div>
        <div><span>Session</span><strong>Server-managed</strong></div>
      </div>

      <div class="actions-row">
        <Button variant="soft" onclick={runHealthCheck} loading={healthLoading}>
          <Activity size={16} /> Run health check
        </Button>
        <form method="POST" action="?/resetSession" use:enhance>
          <Button variant="ghost" type="submit">
            <RotateCcw size={16} /> Reset session
          </Button>
        </form>
      </div>

      {#if health}
        <div class="health-result" class:ok={health.ok}>
          <Badge tone={health.ok ? 'success' : 'danger'} dot>
            {health.ok ? 'Healthy' : 'Error'}
          </Badge>
          <span class="dim">{health.latencyMs} ms</span>
          {#if health.fetchedAt}
            <span class="dim">Updated <RelativeTime iso={health.fetchedAt} /></span>
          {/if}
        </div>
      {/if}

      {#if healthError}<p class="field-error">{healthError}</p>{/if}

      <p class="note">
        The router allows one management session. Resetting forces a fresh login on the next
        request.
      </p>
    </GlassPanel>

    <div class="danger-cell">
      <GlassPanel padding="lg">
        <div class="danger-copy">
          <span class="danger-icon"><Power size={20} /></span>
          <div>
            <span class="eyebrow">Danger zone</span>
            <h2>Reboot the router</h2>
            <p class="note">
              All clients disconnect for about a minute. The dashboard reconnects automatically when
              the router is back.
            </p>
          </div>
          <Button variant="danger" type="button" onclick={confirmReboot}>
            <Power size={16} /> Reboot router
          </Button>
        </div>
      </GlassPanel>
    </div>
  </div>

  <p class="footnote">
    <ShieldCheck size={14} />
    The router password never leaves this server. All changes are validated before they reach the
    router API.
  </p>
{/if}

<style>
  .settings-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1rem;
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

  .head-icon {
    display: grid;
    place-items: center;
    color: var(--text-dim);
  }

  .eyebrow {
    color: var(--accent);
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .band-list {
    display: grid;
  }

  .band-row {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 0.75rem;
    padding: 0.65rem 0;
    border-bottom: 1px solid color-mix(in oklch, var(--border) 60%, transparent);
  }

  .band-row:last-child {
    border-bottom: none;
  }

  .band-icon {
    display: grid;
    width: 36px;
    height: 36px;
    place-items: center;
    border: 1px solid color-mix(in oklch, var(--accent) 25%, transparent);
    border-radius: 0.7rem;
    background: color-mix(in oklch, var(--accent) 10%, transparent);
    color: var(--accent);
  }

  .band-icon.off {
    border-color: var(--border);
    background: var(--surface-soft);
    color: var(--text-dim);
  }

  .band-copy {
    display: grid;
    min-width: 0;
  }

  .band-copy strong {
    overflow: hidden;
    font-size: 0.9rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .band-copy span {
    color: var(--text-dim);
    font-size: 0.74rem;
  }

  .band-meta {
    display: grid;
    justify-items: end;
    gap: 0.2rem;
    color: var(--text-dim);
    font-size: 0.72rem;
  }

  .detail-list {
    display: grid;
  }

  .detail-list div {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.5rem 0;
    border-bottom: 1px solid color-mix(in oklch, var(--border) 60%, transparent);
  }

  .detail-list div:last-child {
    border-bottom: none;
  }

  .detail-list span {
    flex: none;
    color: var(--text-dim);
    font-size: 0.7rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .detail-list strong {
    overflow-wrap: anywhere;
    font-size: 0.8rem;
    font-weight: 600;
    text-align: right;
  }

  .usage-bar {
    height: 6px;
    margin-top: 0.75rem;
    overflow: hidden;
    border-radius: 999px;
    background: color-mix(in oklch, var(--text-dim) 16%, transparent);
  }

  .usage-bar span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: linear-gradient(90deg, var(--accent), var(--accent-teal));
  }

  .gauge-row {
    display: flex;
    justify-content: space-around;
    gap: 1rem;
    margin: 0.4rem 0 1rem;
  }

  .actions-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: 0.9rem;
  }

  .health-result {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
    margin-top: 0.8rem;
    padding: 0.55rem 0.7rem;
    border: 1px solid color-mix(in oklch, var(--danger) 28%, transparent);
    border-radius: 0.7rem;
    background: color-mix(in oklch, var(--danger) 7%, transparent);
    font-size: 0.78rem;
  }

  .health-result.ok {
    border-color: color-mix(in oklch, var(--success) 28%, transparent);
    background: color-mix(in oklch, var(--success) 7%, transparent);
  }

  .note {
    margin-top: 0.75rem;
    color: var(--text-dim);
    font-size: 0.74rem;
    line-height: 1.5;
  }

  .danger-cell {
    grid-column: 1 / -1;
  }

  .danger-cell :global(.glass) {
    border-color: color-mix(in oklch, var(--danger) 30%, transparent);
    background: color-mix(in oklch, var(--danger) 5%, var(--surface));
  }

  .danger-copy {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 1rem;
  }

  .danger-icon {
    display: grid;
    width: 46px;
    height: 46px;
    place-items: center;
    border: 1px solid color-mix(in oklch, var(--danger) 30%, transparent);
    border-radius: 0.9rem;
    background: color-mix(in oklch, var(--danger) 12%, transparent);
    color: var(--danger);
  }

  .danger-copy h2 {
    margin-top: 0.1rem;
    font-size: 1.05rem;
  }

  .danger-copy .note {
    margin-top: 0.3rem;
  }

  .footnote {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    margin-top: 1.25rem;
    color: var(--text-dim);
    font-size: 0.74rem;
  }

  @media (max-width: 900px) {
    .settings-grid {
      grid-template-columns: 1fr;
    }

    .danger-cell {
      grid-column: auto;
    }

    .danger-copy {
      grid-template-columns: auto minmax(0, 1fr);
    }

    .danger-copy :global(.btn) {
      grid-column: 1 / -1;
      justify-self: start;
    }
  }

  @media (max-width: 560px) {
    .band-row {
      grid-template-columns: auto minmax(0, 1fr) auto;
    }

    .band-meta {
      display: none;
    }
  }
</style>
