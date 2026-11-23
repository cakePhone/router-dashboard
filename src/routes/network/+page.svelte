<script lang="ts">
  import { enhance } from '$app/forms';
  import { invalidateAll } from '$app/navigation';
  import Globe from 'lucide-svelte/icons/globe';
  import RefreshCw from 'lucide-svelte/icons/refresh-cw';
  import RouterIcon from 'lucide-svelte/icons/router';
  import Search from 'lucide-svelte/icons/search';
  import Users from 'lucide-svelte/icons/users';
  import Wifi from 'lucide-svelte/icons/wifi';
  import WifiOff from 'lucide-svelte/icons/wifi-off';
  import Badge from '../../lib/components/Badge.svelte';
  import Banner from '../../lib/components/Banner.svelte';
  import Button from '../../lib/components/Button.svelte';
  import DeviceList from '../../lib/components/DeviceList.svelte';
  import ErrorState from '../../lib/components/ErrorState.svelte';
  import GlassPanel from '../../lib/components/GlassPanel.svelte';
  import PageHeader from '../../lib/components/PageHeader.svelte';
  import RelativeTime from '../../lib/components/RelativeTime.svelte';
  import Toggle from '../../lib/components/Toggle.svelte';
  import { formatDuration } from '../../lib/format';
  import { pushToast } from '../../lib/toasts.svelte';
  import type { ApiError } from '../../lib/types';
  import type { PageProps } from './$types';

  let { data, form }: PageProps = $props();

  type ActionData = { success?: string; error?: ApiError; action?: string };
  type Filter = 'all' | 'wired' | 'wifi' | 'guest';

  let query = $state('');
  let filter = $state<Filter>('all');
  let refreshing = $state(false);

  const snapshot = $derived(data.snapshot);
  const wan = $derived(data.ipv4?.wan ?? snapshot?.wan ?? null);
  const lan = $derived(data.ipv4?.lan ?? snapshot?.lan ?? null);
  const devices = $derived(snapshot?.devices ?? []);
  const wifiBands = $derived(snapshot?.wifi ?? []);

  const wired = $derived(devices.filter((device) => device.connection === 'wired').length);
  const wifi = $derived(
    devices.filter(
      (device) => device.connection === 'host-2g' || device.connection === 'host-5g',
    ).length,
  );
  const guest = $derived(
    devices.filter(
      (device) => device.connection === 'guest-2g' || device.connection === 'guest-5g',
    ).length,
  );

  const filters: Array<{ id: Filter; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'wired', label: 'Wired' },
    { id: 'wifi', label: 'Wi-Fi' },
    { id: 'guest', label: 'Guest' },
  ];

  const filteredDevices = $derived.by(() => {
    const q = query.trim().toLowerCase();

    return devices.filter((device) => {
      const matchesFilter =
        filter === 'all' ||
        (filter === 'wired' && device.connection === 'wired') ||
        (filter === 'wifi' &&
          (device.connection === 'host-2g' || device.connection === 'host-5g')) ||
        (filter === 'guest' &&
          (device.connection === 'guest-2g' || device.connection === 'guest-5g'));

      const matchesQuery =
        !q || `${device.hostname} ${device.ip} ${device.mac}`.toLowerCase().includes(q);

      return matchesFilter && matchesQuery;
    });
  });

  let handledForm: ActionData | null = null;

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
</script>

<svelte:head>
  <title>Network · Router Dashboard</title>
</svelte:head>

<PageHeader
  eyebrow="Network"
  title="Network"
  description="WAN, LAN, wireless and client details from the router's local API."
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
  {/snippet}
</PageHeader>

{#if data.error && !snapshot}
  <ErrorState error={data.error} onRetry={refresh} />
{:else if snapshot}
  {#if data.warnings.length || snapshot.warnings.length}
    <Banner tone="warn">
      {[...data.warnings, ...snapshot.warnings].join(' ')}
    </Banner>
  {/if}

  <div class="page-stack">
    <GlassPanel padding="lg">
      <div class="topology">
        <div class="node">
          <span class="node-icon"><Globe size={22} /></span>
          <span class="node-label">Internet</span>
          <strong>{snapshot.lte.networkTypeLabel}</strong>
          <small>{snapshot.lte.isp || 'Cellular'}</small>
        </div>
        <div class="connector" aria-hidden="true"></div>
        <div class="node node-router">
          <span class="node-icon"><RouterIcon size={22} /></span>
          <span class="node-label">Router</span>
          <strong>{snapshot.firmware.model}</strong>
          <small class="mono">{snapshot.wan.ipv4 ?? '-'}</small>
        </div>
        <div class="connector" aria-hidden="true"></div>
        <div class="node">
          <span class="node-icon"><Users size={22} /></span>
          <span class="node-label">Clients</span>
          <strong>{snapshot.devices.length}</strong>
          <small>{wired} wired · {wifi + guest} Wi-Fi</small>
        </div>
      </div>
    </GlassPanel>

    <div class="split-grid">
      <GlassPanel padding="lg">
        <div class="panel-head">
          <div>
            <span class="eyebrow">WAN</span>
            <h2>Cellular uplink</h2>
          </div>
          <Badge tone={wan?.connected ? 'success' : 'danger'} dot>
            {wan?.connected ? 'Connected' : 'Disconnected'}
          </Badge>
        </div>

        <div class="detail-list">
          <div><span>IPv4</span><strong class="mono">{wan?.ipv4 ?? '-'}</strong></div>
          <div><span>Gateway</span><strong class="mono">{wan?.gateway ?? '-'}</strong></div>
          <div><span>Netmask</span><strong class="mono">{wan?.netmask ?? '-'}</strong></div>
          <div>
            <span>DNS</span>
            <strong class="mono">{wan?.dns?.length ? wan.dns.join(', ') : '-'}</strong>
          </div>
          <div><span>MAC</span><strong class="mono">{wan?.mac ?? '-'}</strong></div>
          <div>
            <span>Type</span>
            <strong>{wan?.connectionType ?? snapshot.lte.networkTypeLabel}</strong>
          </div>
          <div>
            <span>Uptime</span>
            <strong>
              {formatDuration(
                wan?.uptimeSeconds ?? snapshot.wan.uptimeSeconds ?? snapshot.system.uptimeSeconds,
              )}
            </strong>
          </div>
        </div>
      </GlassPanel>

      <GlassPanel padding="lg">
        <div class="panel-head">
          <div>
            <span class="eyebrow">LAN</span>
            <h2>Local network</h2>
          </div>
          <Badge tone={lan?.dhcpEnabled ? 'success' : 'neutral'}>
            {lan?.dhcpEnabled ? 'DHCP on' : 'DHCP off'}
          </Badge>
        </div>

        <div class="detail-list">
          <div>
            <span>IPv4</span>
            <strong class="mono">{lan?.ipv4 ?? snapshot.lan.ipv4 ?? '-'}</strong>
          </div>
          <div>
            <span>Netmask</span>
            <strong class="mono">{lan?.netmask ?? snapshot.lan.netmask ?? '-'}</strong>
          </div>
          <div><span>MAC</span><strong class="mono">{lan?.mac ?? snapshot.lan.mac ?? '-'}</strong></div>
          <div>
            <span>DHCP</span>
            <strong>
              {lan?.dhcpEnabled === true
                ? 'Enabled'
                : lan?.dhcpEnabled === false
                  ? 'Disabled'
                  : '-'}
            </strong>
          </div>
          <div><span>Clients</span><strong>{snapshot.devices.length}</strong></div>
          <div><span>Guest clients</span><strong>{guest}</strong></div>
        </div>
      </GlassPanel>
    </div>

    <GlassPanel padding="lg">
      <div class="panel-head">
        <div>
          <span class="eyebrow">Wireless</span>
          <h2>Wi-Fi networks</h2>
        </div>
        <Badge tone="accent">{wifiBands.length} bands</Badge>
      </div>

      {#if wifiBands.length === 0}
        <div class="empty">
          <WifiOff size={28} />
          <p>No wireless bands reported.</p>
        </div>
      {:else}
        <div class="wifi-list">
          {#each wifiBands as band (band.id)}
            <div class="wifi-row">
              <span class="wifi-icon" class:off={!band.enabled}>
                {#if band.enabled}<Wifi size={18} />{:else}<WifiOff size={18} />{/if}
              </span>
              <div class="wifi-copy">
                <strong>{band.ssid ?? (band.guest ? 'Guest network' : 'Host network')}</strong>
                <span>
                  {band.band}{band.channel ? ` · channel ${band.channel}` : ''}{band.encryption
                    ? ` · ${band.encryption}`
                    : ''}
                </span>
              </div>
              <div class="wifi-meta">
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
      {/if}

      <p class="note">
        SSID and password editing are not exposed by the verified MB115 API path. Use the router UI
        for those fields.
      </p>
    </GlassPanel>

    <GlassPanel padding="lg">
      <div class="panel-head">
        <div>
          <span class="eyebrow">Clients</span>
          <h2>Connected devices</h2>
        </div>
        <Badge tone="accent">{devices.length} total</Badge>
      </div>

      <div class="toolbar">
        <label class="search">
          <Search size={16} />
          <input
            class="input"
            type="search"
            placeholder="Search name, IP or MAC"
            bind:value={query}
            aria-label="Search clients"
          />
        </label>

        <div class="tabs" role="tablist" aria-label="Filter clients">
          {#each filters as item}
            <button
              class="tab"
              class:active={filter === item.id}
              role="tab"
              aria-selected={filter === item.id}
              onclick={() => (filter = item.id)}
            >
              {item.label}
            </button>
          {/each}
        </div>
      </div>

      <DeviceList
        devices={filteredDevices}
        emptyLabel={query ? 'No clients match this search.' : 'No clients in this group.'}
      />
    </GlassPanel>

    <GlassPanel padding="lg">
      <div class="panel-head">
        <div>
          <span class="eyebrow">DHCP</span>
          <h2>Leases</h2>
        </div>
        <Badge tone="neutral">{data.leases.length} entries</Badge>
      </div>

      {#if data.leases.length === 0}
        <div class="empty">
          <Users size={28} />
          <p>No DHCP leases reported.</p>
        </div>
      {:else}
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr><th>Host</th><th>IP</th><th>MAC</th><th>Lease</th></tr>
            </thead>
            <tbody>
              {#each data.leases as lease (lease.mac)}
                <tr>
                  <td>{lease.hostname}</td>
                  <td class="mono">{lease.ip}</td>
                  <td class="mono">{lease.mac}</td>
                  <td>{lease.leaseTime}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </GlassPanel>
  </div>
{/if}

<style>
  .page-stack {
    display: grid;
    gap: 1rem;
  }

  .split-grid {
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

  .eyebrow {
    color: var(--accent);
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .topology {
    display: grid;
    grid-template-columns: 1fr auto 1fr auto 1fr;
    align-items: center;
    gap: 0.5rem;
  }

  .node {
    display: grid;
    justify-items: center;
    gap: 0.2rem;
    padding: 1rem;
    border: 1px solid var(--border);
    border-radius: 1rem;
    background: color-mix(in oklch, var(--surface-soft) 65%, transparent);
    text-align: center;
  }

  .node-router {
    border-color: color-mix(in oklch, var(--accent) 30%, transparent);
    background: color-mix(in oklch, var(--accent) 8%, transparent);
  }

  .node-icon {
    display: grid;
    width: 44px;
    height: 44px;
    place-items: center;
    margin-bottom: 0.25rem;
    border: 1px solid var(--border);
    border-radius: 0.8rem;
    background: var(--surface);
    color: var(--accent);
  }

  .node-label {
    color: var(--text-dim);
    font-size: 0.64rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }

  .node strong {
    font-size: 0.95rem;
  }

  .node small {
    color: var(--text-dim);
    font-size: 0.72rem;
  }

  .connector {
    position: relative;
    width: 52px;
    height: 2px;
    background: linear-gradient(90deg, transparent, var(--border-strong), transparent);
  }

  .connector::after {
    content: '';
    position: absolute;
    top: 50%;
    left: 50%;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--accent);
    box-shadow: 0 0 12px var(--accent);
    transform: translate(-50%, -50%);
  }

  .detail-list {
    display: grid;
  }

  .detail-list div {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.55rem 0;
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

  .wifi-list {
    display: grid;
  }

  .wifi-row {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 0.75rem;
    padding: 0.7rem 0;
    border-bottom: 1px solid color-mix(in oklch, var(--border) 60%, transparent);
  }

  .wifi-row:last-child {
    border-bottom: none;
  }

  .wifi-icon {
    display: grid;
    width: 36px;
    height: 36px;
    place-items: center;
    border: 1px solid color-mix(in oklch, var(--accent) 25%, transparent);
    border-radius: 0.7rem;
    background: color-mix(in oklch, var(--accent) 10%, transparent);
    color: var(--accent);
  }

  .wifi-icon.off {
    border-color: var(--border);
    background: var(--surface-soft);
    color: var(--text-dim);
  }

  .wifi-copy {
    display: grid;
    min-width: 0;
  }

  .wifi-copy strong {
    overflow: hidden;
    font-size: 0.9rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .wifi-copy span {
    color: var(--text-dim);
    font-size: 0.74rem;
  }

  .wifi-meta {
    display: grid;
    justify-items: end;
    gap: 0.2rem;
    color: var(--text-dim);
    font-size: 0.72rem;
  }

  .note {
    margin-top: 0.9rem;
    padding-top: 0.75rem;
    border-top: 1px solid var(--border);
    color: var(--text-dim);
    font-size: 0.74rem;
  }

  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    margin-bottom: 0.9rem;
  }

  .search {
    position: relative;
    flex: 1;
    min-width: 220px;
  }

  .search :global(svg) {
    position: absolute;
    top: 50%;
    left: 0.75rem;
    color: var(--text-dim);
    pointer-events: none;
    transform: translateY(-50%);
  }

  .search .input {
    padding-left: 2.2rem;
  }

  .tabs {
    display: inline-flex;
    gap: 0.2rem;
    padding: 0.2rem;
    border: 1px solid var(--border);
    border-radius: 0.7rem;
    background: color-mix(in oklch, var(--surface-soft) 70%, transparent);
  }

  .tab {
    padding: 0.35rem 0.6rem;
    border: none;
    border-radius: 0.5rem;
    background: transparent;
    color: var(--text-dim);
    font-size: 0.78rem;
    font-weight: 600;
    transition:
      background 0.15s ease,
      color 0.15s ease;
  }

  .tab.active {
    background: color-mix(in oklch, var(--accent) 12%, transparent);
    color: var(--text);
  }

  .table-wrap {
    overflow-x: auto;
  }

  @media (max-width: 900px) {
    .split-grid {
      grid-template-columns: 1fr;
    }
  }

  @media (max-width: 760px) {
    .topology {
      grid-template-columns: 1fr;
      justify-items: center;
    }

    .node {
      width: 100%;
      max-width: 300px;
    }

    .connector {
      width: 2px;
      height: 28px;
      background: linear-gradient(180deg, transparent, var(--border-strong), transparent);
    }

    .wifi-row {
      grid-template-columns: auto minmax(0, 1fr) auto;
    }

    .wifi-meta {
      display: none;
    }
  }

  @media (max-width: 640px) {
    .toolbar {
      align-items: stretch;
      flex-direction: column;
    }

    .tabs {
      justify-content: space-between;
    }

    .tab {
      flex: 1;
    }
  }
</style>
