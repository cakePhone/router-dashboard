<script lang="ts">
  import { refreshAll } from '$app/navigation';
  import { enhanceAction } from '../../lib/attachments';
  import Cable from 'lucide-svelte/icons/cable';
  import ChevronDown from 'lucide-svelte/icons/chevron-down';
  import Circle from 'lucide-svelte/icons/circle';
  import HardDrive from 'lucide-svelte/icons/hard-drive';
  import History from 'lucide-svelte/icons/history';
  import Laptop from 'lucide-svelte/icons/laptop';
  import Plug from 'lucide-svelte/icons/plug';
  import Printer from 'lucide-svelte/icons/printer';
  import Save from 'lucide-svelte/icons/save';
  import Search from 'lucide-svelte/icons/search';
  import Shield from 'lucide-svelte/icons/shield';
  import Smartphone from 'lucide-svelte/icons/smartphone';
  import Tv from 'lucide-svelte/icons/tv';
  import Users from 'lucide-svelte/icons/users';
  import Wifi from 'lucide-svelte/icons/wifi';
  import WifiOff from 'lucide-svelte/icons/wifi-off';
  import Badge from '../../lib/components/Badge.svelte';
  import Banner from '../../lib/components/Banner.svelte';
  import Button from '../../lib/components/Button.svelte';
  import ErrorState from '../../lib/components/ErrorState.svelte';
  import GlassPanel from '../../lib/components/GlassPanel.svelte';
  import PageHeader from '../../lib/components/PageHeader.svelte';
  import DetailList from '../../lib/components/ui/DetailList.svelte';
  import DetailRow from '../../lib/components/ui/DetailRow.svelte';
  import EmptyState from '../../lib/components/ui/EmptyState.svelte';
  import Field from '../../lib/components/ui/Field.svelte';
  import Input from '../../lib/components/ui/Input.svelte';
  import PageFootnote from '../../lib/components/ui/PageFootnote.svelte';
  import PanelHeader from '../../lib/components/ui/PanelHeader.svelte';
  import SearchInput from '../../lib/components/ui/SearchInput.svelte';
  import SegmentedControl from '../../lib/components/ui/SegmentedControl.svelte';
  import Select from '../../lib/components/ui/Select.svelte';
  import { cn } from '../../lib/utils/cn';
  import PageLoading from '../../lib/components/PageLoading.svelte';
  import RelativeTime from '../../lib/components/RelativeTime.svelte';
  import SignalMeter from '../../lib/components/SignalMeter.svelte';
  import StatCard from '../../lib/components/StatCard.svelte';
  import {
    connectionLabel,
    formatBytes,
    formatDateTime,
    formatDuration,
    formatRelativeTime,
  } from '../../lib/format';
  import { PromiseResource } from '../../lib/promise-resource.svelte';
  import { createTopicResource } from '../../lib/realtime.svelte';
  import { REALTIME_TOPICS } from '../../lib/realtime/protocol';
  import { liveStore } from '../../lib/live.svelte';
  import type { FirewallExtraData } from '../../lib/components/firewall/types';
  import { FIREWALL_TOPICS } from '../firewall/topics';
  import type {
    ApiError,
    ConnectionKind,
    Device,
    DeviceMetadata,
    RouterSnapshot,
    StoredDevice,
  } from '../../lib/types';
  import type { PageProps } from './$types';
  import { useActionToast } from '../../lib/action-feedback.svelte';

  let { data, form }: PageProps = $props();

  type ActionData = { success?: string; error?: ApiError; action?: string };
  type Filter = 'all' | 'online' | 'offline' | 'wired' | 'wifi' | 'guest';

  let query = $state('');
  let filter = $state<Filter>('all');
  let groupFilter = $state('all');

  function normalizeMac(value: string | undefined): string {
    return (value ?? '').trim().replace(/-/g, ':').toUpperCase();
  }

  function sortDevices(devices: StoredDevice[]): StoredDevice[] {
    return devices.sort((a, b) => {
      if (a.present !== b.present) return a.present ? -1 : 1;
      const aName = (a.alias || a.current?.hostname || a.lastHostname || a.mac).toLowerCase();
      const bName = (b.alias || b.current?.hostname || b.lastHostname || b.mac).toLowerCase();
      return aName.localeCompare(bName) || a.mac.localeCompare(b.mac);
    });
  }

  function mergeSnapshotDevices(
    base: StoredDevice[],
    snapshot: RouterSnapshot | null,
  ): StoredDevice[] {
    if (!snapshot) return base;
    const parsedAt = Date.parse(snapshot.fetchedAt);
    const snapshotAt = Number.isFinite(parsedAt) ? parsedAt : undefined;
    const currentByMac = new Map<string, Device>();
    for (const device of snapshot.devices) {
      const mac = normalizeMac(device.mac);
      if (!mac) continue;
      currentByMac.set(mac, { ...device, mac });
    }

    const seen = new Set<string>();
    const next: StoredDevice[] = base.map((stored) => {
      const mac = normalizeMac(stored.mac);
      seen.add(mac);
      const current = currentByMac.get(mac);
      if (!current) {
        if (!stored.present && stored.current === undefined) return stored;
        return { ...stored, mac, present: false, online: false, current: undefined };
      }
      const currentIp = current.ip && current.ip !== '0.0.0.0' ? current.ip : undefined;
      return {
        ...stored,
        mac,
        current,
        present: true,
        online: true,
        lastIp: currentIp ?? stored.lastIp,
        lastHostname: current.hostname || stored.lastHostname,
        lastConnection: current.connection ?? stored.lastConnection,
        lastSeen: snapshotAt ?? stored.lastSeen,
        trafficUsage: current.trafficUsage ?? stored.trafficUsage,
      };
    });

    for (const [mac, current] of currentByMac) {
      if (seen.has(mac)) continue;
      const currentIp = current.ip && current.ip !== '0.0.0.0' ? current.ip : undefined;
      next.push({
        mac,
        present: true,
        online: true,
        current,
        firstSeen: snapshotAt,
        lastSeen: snapshotAt,
        lastIp: currentIp,
        lastHostname: current.hostname || undefined,
        lastConnection: current.connection,
        trafficUsage: current.trafficUsage,
        presence: [],
      });
    }

    return sortDevices(next);
  }

  function effectiveConnection(device: StoredDevice): ConnectionKind {
    return device.current?.connection ?? device.lastConnection ?? 'unknown';
  }

  function isoFromMs(ms: number | undefined): string | undefined {
    return ms !== undefined && Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
  }

  function displayName(device: StoredDevice): string {
    return device.alias || device.current?.hostname || device.lastHostname || device.mac;
  }

  function primaryHostname(device: StoredDevice): string {
    return device.current?.hostname || device.lastHostname || '';
  }

  function deviceIp(device: StoredDevice): string {
    const currentIp = device.current?.ip;
    if (currentIp && currentIp !== '0.0.0.0') return currentIp;
    const lastIp = device.lastIp;
    if (lastIp && lastIp !== '0.0.0.0') return lastIp;
    return '—';
  }

  function connectionTone(kind: ConnectionKind): 'accent' | 'success' | 'violet' | 'neutral' {
    if (kind === 'wired') return 'success';
    if (kind === 'guest-2g' || kind === 'guest-5g') return 'violet';
    if (kind === 'host-2g' || kind === 'host-5g') return 'accent';
    return 'neutral';
  }

  function iconFor(device: StoredDevice, connection: ConnectionKind) {
    const name = `${displayName(device)} ${primaryHostname(device)}`.toLowerCase();
    const vendor = (device.vendor ?? '').toLowerCase();
    if (/iphone|phone|pixel|galaxy|android|ipad|tablet|oneplus|oppo|vivo|honor/.test(name)) {
      return Smartphone;
    }
    if (/tv|television|chromecast|appletv|roku/.test(name)) return Tv;
    if (
      /print|epson|canon|brother/.test(name) ||
      /brother|canon|epson|hewlett packard/.test(vendor)
    ) {
      return Printer;
    }
    if (/plug|tomada|socket|sonoff|shelly|tuya/.test(name)) return Plug;
    if (/nas|server|storage|disk|synology|qnap/.test(name) || /synology|qnap/.test(vendor)) {
      return HardDrive;
    }
    if (/macbook|laptop|portatil|notebook|desktop/.test(name)) return Laptop;
    if (/apple|samsung|xiaomi|google|oneplus|oppo|vivo|honor|huawei/.test(vendor)) {
      return Smartphone;
    }
    if (/netgear|tp-link|mercusys|asustek|ubiquiti|cisco|d-link|zyxel|mikrotik/.test(vendor)) {
      return Wifi;
    }
    if (connection === 'wired') return Laptop;
    return Circle;
  }

  function fieldId(prefix: string, mac: string): string {
    return `${prefix}-${mac.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()}`;
  }

  function presenceMeta(ip: string | undefined, hostname: string | undefined): string {
    return [ip, hostname].filter(Boolean).join(' · ');
  }

  type AclState = FirewallExtraData['acl'];
  type AclStatus = 'allowed' | 'blocked' | 'inactive' | 'unavailable';

  function aclAccessFor(acl: AclState | null | undefined, mac: string) {
    if (!acl || acl.error) {
      return {
        status: 'unavailable' as AclStatus,
        blocked: false,
        activeKind: null,
        matchingRules: [],
      };
    }
    const normalized = normalizeMac(mac);
    const matchingRules = acl.rules.filter((rule) => normalizeMac(rule.mac) === normalized);
    if (!acl.enabled) {
      return {
        status: 'inactive' as AclStatus,
        blocked: false,
        activeKind: acl.mode,
        matchingRules,
      };
    }
    const activeKind = acl.mode === 'black' ? 'black' : 'white';
    const activeRules = matchingRules.filter((rule) => rule.kind === activeKind);
    const hasEnabledRule = activeRules.some((rule) => rule.enabled);
    const blocked = acl.mode === 'black' ? hasEnabledRule : !hasEnabledRule;
    return {
      status: (blocked ? 'blocked' : 'allowed') as AclStatus,
      blocked,
      activeKind,
      matchingRules,
    };
  }

  const contentResource = new PromiseResource<Awaited<PageProps['data']['content']>>();
  $effect(() => contentResource.track(data.content));
  const devicesTopic = createTopicResource<StoredDevice[]>(
    REALTIME_TOPICS.devicesList,
    () => data.content.then((value) => value.devices),
  );
  const aclResource = createTopicResource<FirewallExtraData['acl']>(
    FIREWALL_TOPICS.acl,
    () => data.content.then((value) => value.acl),
  );
  const content = $derived(contentResource.value);
  const acl = $derived(aclResource.value);
  const dataError = $derived.by((): ApiError | null => {
    if (content?.error) return content.error;
    if (contentResource.error) {
      return {
        code: 'network',
        message:
          contentResource.error instanceof Error
            ? contentResource.error.message
            : 'Device data unavailable.',
      };
    }
    return null;
  });

  $effect(() =>
    liveStore.onTopic<DeviceMetadata>(REALTIME_TOPICS.telemetryDevice, (metadata) => {
      const current = devicesTopic.value;
      if (!current) return;
      const mac = normalizeMac(metadata.mac);
      if (!mac) return;
      let found = false;
      const next = current.map((device) => {
        if (normalizeMac(device.mac) !== mac) return device;
        found = true;
        return { ...device, mac, alias: metadata.alias, group: metadata.group };
      });
      if (!found) return;
      devicesTopic.set(next);
    }),
  );

  const liveSnapshot = $derived(liveStore.snapshot);
  const snapshot = $derived(liveSnapshot ?? content?.snapshot ?? null);
  const baseDevices = $derived(devicesTopic.value ?? content?.devices ?? []);
  const devices = $derived(mergeSnapshotDevices(baseDevices, liveSnapshot));
  const presentDevices = $derived(devices.filter((device) => device.present));
  const offlineDevices = $derived(devices.filter((device) => !device.present));

  const warnings = $derived.by(() => {
    const combined = [...(content?.warnings ?? []), ...(snapshot?.warnings ?? [])];
    return Array.from(new Set(combined));
  });

  const wired = $derived(
    presentDevices.filter((device) => effectiveConnection(device) === 'wired').length,
  );
  const wifi = $derived(
    presentDevices.filter((device) => {
      const connection = effectiveConnection(device);
      return connection === 'host-2g' || connection === 'host-5g';
    }).length,
  );
  const guest = $derived(
    presentDevices.filter((device) => {
      const connection = effectiveConnection(device);
      return connection === 'guest-2g' || connection === 'guest-5g';
    }).length,
  );

  const groupOptions = $derived.by(() =>
    Array.from(
      new Set(
        devices
          .map((device) => device.group)
          .filter((group): group is string => Boolean(group)),
      ),
    ).sort((a, b) => a.localeCompare(b)),
  );

  const filters: Array<{ id: Filter; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'online', label: 'Online' },
    { id: 'offline', label: 'Offline' },
    { id: 'wired', label: 'Wired' },
    { id: 'wifi', label: 'Wi-Fi' },
    { id: 'guest', label: 'Guest' },
  ];

  const filteredDevices = $derived.by(() => {
    const q = query.trim().toLowerCase();

    return devices.filter((device) => {
      const connection = effectiveConnection(device);
      const matchesFilter =
        filter === 'all' ||
        (filter === 'online' && device.present) ||
        (filter === 'offline' && !device.present) ||
        (filter === 'wired' && connection === 'wired') ||
        (filter === 'wifi' && (connection === 'host-2g' || connection === 'host-5g')) ||
        (filter === 'guest' && (connection === 'guest-2g' || connection === 'guest-5g'));

      const matchesGroup = groupFilter === 'all' || device.group === groupFilter;
      const matchesQuery =
        !q ||
        [
          device.alias,
          device.current?.hostname,
          device.lastHostname,
          device.vendor,
          device.mac,
          device.current?.ip,
          device.lastIp,
          device.group,
          connectionLabel(connection),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q);

      return matchesFilter && matchesGroup && matchesQuery;
    });
  });

  const emptyMessage = $derived.by(() => {
    if (devices.length === 0) {
      return snapshot ? 'No devices reported by the router.' : 'No device history yet.';
    }
    if (query.trim()) return 'No devices match this search.';
    return 'No devices match this filter.';
  });

  useActionToast(() => form as ActionData | null);
</script>

<svelte:head>
  <title>Devices · Router Dashboard</title>
</svelte:head>

<PageHeader
  eyebrow="Devices"
  title="Devices"
  description="Connected devices, identities, aliases, groups, presence history and per-device traffic."
>
  {#snippet meta()}
    {#if snapshot?.mode === 'mock'}
      <Badge tone="violet" dot>Demo data</Badge>
    {/if}
    <span class="text-[0.74rem] text-dim">{presentDevices.length} online · {devices.length} known</span>
    <span class="text-[0.74rem] text-dim">Updated <RelativeTime iso={snapshot?.fetchedAt} /></span>
  {/snippet}
</PageHeader>

{#if !content && !dataError}
  <PageLoading label="Loading devices…" panels={5} />
{:else if dataError && devices.length === 0}
  <ErrorState error={dataError} onRetry={() => { void refreshAll(); }} />
{:else}
  {#if dataError}
    <Banner tone="warn">
      <strong>{dataError.message}</strong>
      {#if dataError.hint}<span class="text-dim">{dataError.hint}</span>{/if}
      <span>Showing saved device history.</span>
    </Banner>
  {/if}

  {#if warnings.length > 0}
    <Banner tone="warn">{warnings.join(' ')}</Banner>
  {/if}

  {#if acl?.error}
    <Banner tone="warn">
      <strong>Access control status is unavailable.</strong>
      <span>{acl?.error}</span>
    </Banner>
  {:else if acl && !acl.enabled}
    <Banner tone="info">
      <strong>Access control is off.</strong>
      <span>
        Device blocking is inactive until access control is enabled in
        <a class="text-brand underline underline-offset-2" href="/firewall">Firewall</a>. Existing
        access control rules are preserved.
      </span>
    </Banner>
  {/if}

  <div class="grid gap-4">
    <div class="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-3 max-[640px]:grid-cols-2">
      <StatCard
        label="Current devices"
        value={String(presentDevices.length)}
        hint={snapshot ? 'Reported by the router' : 'Unavailable'}
        tone="accent"
      >
        {#snippet icon()}<Users size={16} />{/snippet}
      </StatCard>

      <StatCard label="Wired" value={String(wired)} hint="Ethernet clients" tone="success">
        {#snippet icon()}<Cable size={16} />{/snippet}
      </StatCard>

      <StatCard label="Wi-Fi" value={String(wifi)} hint="Host 2.4 / 5 GHz">
        {#snippet icon()}<Wifi size={16} />{/snippet}
      </StatCard>

      <StatCard label="Guest" value={String(guest)} hint="Guest network clients">
        {#snippet icon()}<Shield size={16} />{/snippet}
      </StatCard>

      <StatCard
        label="Known devices"
        value={String(devices.length)}
        hint={`${offlineDevices.length} offline · ${presentDevices.length} online`}
      >
        {#snippet icon()}<History size={16} />{/snippet}
      </StatCard>
    </div>

    <GlassPanel padding="lg">
      <PanelHeader eyebrow="Identities" title="Devices">
        {#snippet actions()}
          <span class="whitespace-nowrap font-mono text-[0.68rem] uppercase tracking-[0.04em] text-dim">
            {filteredDevices.length} of {devices.length}
          </span>
        {/snippet}
      </PanelHeader>

      <div class="mb-3.5 flex flex-wrap items-center justify-between gap-3 max-[640px]:flex-col max-[640px]:items-stretch">
        <SearchInput
          bind:value={query}
          placeholder="Search alias, hostname, vendor, IP or MAC"
          ariaLabel="Search devices"
        />

        <SegmentedControl
          value={filter}
          onchange={(value) => (filter = value as Filter)}
          ariaLabel="Filter devices"
          class="max-sm:grid max-sm:w-full max-sm:grid-cols-3"
          items={filters.map((item) => ({ value: item.id, label: item.label }))}
        />

        {#if groupOptions.length > 0}
          <Select
            class="w-auto min-w-[150px] max-[640px]:w-full"
            bind:value={groupFilter}
            aria-label="Filter devices by group"
          >
            <option value="all">All groups</option>
            {#each groupOptions as group (group)}
              <option value={group}>{group}</option>
            {/each}
          </Select>
        {/if}
      </div>

      <datalist id="device-groups">
        {#each groupOptions as group (group)}
          <option value={group}></option>
        {/each}
      </datalist>

      {#if filteredDevices.length === 0}
        <EmptyState description={emptyMessage}>
          {#snippet icon()}<WifiOff size={28} />{/snippet}
        </EmptyState>
      {:else}
        <div class="grid gap-[0.55rem]">
          {#each filteredDevices as device (device.mac)}
            {const current = $derived(device.current)}
            {const connection = $derived(effectiveConnection(device))}
            {const Icon = $derived(iconFor(device, connection))}
            {const name = $derived(displayName(device))}
            {const hostname = $derived(primaryHostname(device))}
            {const ip = $derived(deviceIp(device))}
            {const signal = $derived(current?.signal)}
            {const traffic = $derived(current?.trafficUsage ?? device.trafficUsage)}
            {const downSpeed = $derived(current?.downSpeed)}
            {const upSpeed = $derived(current?.upSpeed)}
            {const firstSeenIso = $derived(isoFromMs(device.firstSeen))}
            {const lastSeenIso = $derived(isoFromMs(device.lastSeen))}
            {const access = $derived(aclAccessFor(acl, device.mac))}
            <details
              class={cn(
                'group/device overflow-hidden rounded-[0.85rem] border border-border/80 bg-surface-soft/55 transition open:border-brand/30 open:bg-surface-soft/70',
                { 'hover:border-border-strong hover:bg-surface-soft/75': true },
              )}
            >
              <summary
                class="grid cursor-pointer list-none grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-[0.85rem] px-3.5 py-3 [grid-template-areas:'icon_identity_side_chevron'] max-[980px]:grid-cols-[auto_minmax(0,1fr)_auto] max-[980px]:items-start max-[980px]:[grid-template-areas:'icon_identity_chevron'_'side_side_side'] max-[640px]:p-3 [&::-webkit-details-marker]:hidden"
              >
                <span
                  class={cn(
                    'grid size-[38px] place-items-center [grid-area:icon] rounded-xl border border-border bg-surface-soft text-muted',
                    !device.present && 'opacity-75',
                    connection === 'wired' && 'border-success/25 bg-success/10 text-success',
                    (connection === 'host-2g' || connection === 'host-5g') &&
                      'border-brand/25 bg-brand/10 text-brand',
                    (connection === 'guest-2g' || connection === 'guest-5g') &&
                      'border-accent/25 bg-accent/10 text-accent',
                  )}
                >
                  <Icon size={18} />
                </span>

                <div class="grid min-w-0 gap-[0.18rem] [grid-area:identity]">
                  <div class="flex min-w-0 flex-wrap items-center gap-x-[0.55rem] gap-y-[0.35rem]">
                    <strong
                      class={cn(
                        'max-w-full truncate text-[0.92rem] font-semibold',
                        !device.present && 'text-muted',
                      )}
                    >
                      {name}
                    </strong>
                    {#if device.alias && hostname && device.alias !== hostname}
                      <span class="truncate text-[0.73rem] text-dim">{hostname}</span>
                    {/if}
                    <span
                      class={cn(
                        'whitespace-nowrap rounded-full border border-border px-1.5 py-px font-mono text-[0.62rem] uppercase tracking-[0.03em] text-muted',
                        !device.vendor && 'text-dim',
                      )}
                    >
                      {device.vendor ?? 'Unknown vendor'}
                    </span>
                  </div>

                  <div
                    class="flex break-anywhere font-mono text-[0.71rem] text-muted max-sm:flex-col max-sm:items-start max-sm:gap-0.5 sm:flex-wrap sm:items-center sm:gap-[0.35rem]"
                  >
                    <span>{device.mac}</span>
                    <span class="opacity-50 max-sm:hidden" aria-hidden="true">·</span>
                    <span>{ip}</span>
                  </div>

                  <div class="flex flex-wrap items-center gap-x-[0.4rem] gap-y-[0.3rem] text-[0.67rem] text-dim">
                    <span>
                      First seen
                      {#if firstSeenIso}
                        <RelativeTime iso={firstSeenIso} />
                      {:else}
                        <span class="text-dim">-</span>
                      {/if}
                    </span>
                    <span class="opacity-50" aria-hidden="true">·</span>
                    <span>
                      Last seen
                      {#if lastSeenIso}
                        <RelativeTime iso={lastSeenIso} />
                      {:else}
                        <span class="text-dim">-</span>
                      {/if}
                    </span>
                  </div>
                </div>

                <div
                  class="grid min-w-0 justify-items-end gap-[0.35rem] [grid-area:side] max-[980px]:justify-items-start max-[980px]:gap-[0.4rem]"
                >
                  <div
                    class="flex flex-wrap items-center justify-end gap-[0.35rem] max-[980px]:justify-start"
                  >
                    <Badge tone={connectionTone(connection)}>{connectionLabel(connection)}</Badge>
                    {#if device.group}
                      <Badge tone="neutral">{device.group}</Badge>
                    {/if}
                    {#if access.status === 'blocked'}
                      <Badge tone="danger" dot>Blocked</Badge>
                    {:else if access.status === 'allowed'}
                      <Badge tone="success" dot>Allowed</Badge>
                    {:else if access.status === 'inactive'}
                      <Badge tone="neutral">ACL off</Badge>
                    {/if}
                    {#if device.present}
                      <Badge tone="success" dot>Online now</Badge>
                    {:else}
                      <Badge tone="neutral" dot>
                        {#if lastSeenIso}
                          Last seen <RelativeTime iso={lastSeenIso} />
                        {:else}
                          Offline
                        {/if}
                      </Badge>
                    {/if}
                  </div>

                  <div
                    class="flex flex-wrap items-center justify-end gap-x-2 gap-y-1 whitespace-nowrap text-[0.72rem] text-muted max-[980px]:justify-start"
                  >
                    <span class="font-mono text-[0.76rem] tabular-nums text-fg">
                      {formatBytes(traffic)}
                    </span>
                    {#if downSpeed !== undefined || upSpeed !== undefined}
                      <small class="text-[0.65rem] text-dim">
                        {formatBytes(downSpeed)}/s down · {formatBytes(upSpeed)}/s up
                      </small>
                    {:else if current}
                      <small class="text-[0.65rem] text-dim">No rates reported</small>
                    {:else}
                      <small class="text-[0.65rem] text-dim">Last known traffic</small>
                    {/if}
                    {#if signal !== undefined && connection !== 'wired'}
                      <SignalMeter level={signal} showLabel={false} size="sm" />
                    {/if}
                  </div>
                </div>

                <span
                  class="grid place-items-center text-dim transition-transform [grid-area:chevron] group-open/device:rotate-180"
                  aria-hidden="true"
                >
                  <ChevronDown size={16} />
                </span>
              </summary>

              <div
                class="grid grid-cols-[minmax(350px,1fr)_minmax(380px,1.1fr)] gap-5 border-t border-border/70 bg-black/20 p-4 max-[1100px]:grid-cols-1"
              >
                <section class="grid min-w-0 content-start gap-[0.55rem]">
                  <h3 class="m-0 font-mono text-[0.7rem] font-normal uppercase tracking-[0.06em] text-muted">
                    Presence history
                  </h3>
                  {#if device.presence.length === 0}
                    <p class="text-[0.72rem] leading-normal text-dim">
                      No presence changes recorded yet. History fills in as this device connects or
                      disconnects.
                    </p>
                  {:else}
                    <ol class="m-0 grid max-h-[280px] list-none gap-[0.4rem] overflow-y-auto pr-1 pl-0">
                      {#each device.presence as change}
                        {const timeIso = $derived(isoFromMs(change.at))}
                        {const metaLine = $derived(presenceMeta(change.ip, change.hostname))}
                        <li
                          class="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-[0.55rem] rounded-[0.6rem] border border-border/55 bg-surface-soft/45 px-2.5 py-[0.45rem]"
                        >
                          <span
                            class={cn(
                              'mt-1 size-2 rounded-full',
                              change.online
                                ? 'bg-brand shadow-[0_0_0_3px_color-mix(in_oklch,var(--accent)_16%,transparent)]'
                                : 'bg-dim shadow-[0_0_0_3px_color-mix(in_oklch,var(--text-dim)_14%,transparent)]',
                            )}
                            aria-hidden="true"
                          ></span>
                          <div class="grid min-w-0 gap-[0.15rem]">
                            <div class="flex flex-wrap items-baseline justify-between gap-x-[0.6rem] gap-y-1">
                              <strong
                                class={cn(
                                  'text-[0.78rem] font-semibold',
                                  change.online && 'text-fg',
                                )}
                              >
                                {change.online ? 'Online' : 'Offline'}
                              </strong>
                              <span class="text-[0.66rem] text-muted">
                                {formatDateTime(timeIso)}
                                <span class="text-dim">· {formatRelativeTime(timeIso)}</span>
                              </span>
                            </div>
                            {#if metaLine}
                              <span class="truncate font-mono text-[0.64rem] text-dim">{metaLine}</span>
                            {/if}
                          </div>
                        </li>
                      {/each}
                    </ol>
                  {/if}
                </section>

                <div class="grid min-w-0 content-start gap-4">
                  <section class="grid min-w-0 content-start gap-[0.55rem]">
                    <h3 class="m-0 font-mono text-[0.7rem] font-normal uppercase tracking-[0.06em] text-muted">
                      Identity &amp; traffic
                    </h3>
                    <DetailList>
                      <DetailRow label="Hostname" value={hostname || '-'} />
                      <DetailRow label="Vendor" value={device.vendor ?? 'Unknown vendor'} />
                      <DetailRow label="MAC" mono value={device.mac} />
                      <DetailRow label="IP address" mono value={ip} />
                      <DetailRow label="Connection" value={connectionLabel(connection)} />
                      <DetailRow label="First seen">
                        {#if firstSeenIso}<RelativeTime iso={firstSeenIso} />{:else}-{/if}
                      </DetailRow>
                      <DetailRow label="Last seen">
                        {#if lastSeenIso}<RelativeTime iso={lastSeenIso} />{:else}-{/if}
                      </DetailRow>
                      <DetailRow label="Traffic total" value={formatBytes(traffic)} />
                      <DetailRow
                        label="Down / Up"
                        value={`${formatBytes(downSpeed)}/s · ${formatBytes(upSpeed)}/s`}
                      />
                      {#if signal !== undefined}
                        <DetailRow label="Signal">
                          <SignalMeter level={signal} size="sm" />
                        </DetailRow>
                      {/if}
                      {#if current?.onlineTime !== undefined}
                        <DetailRow label="Online time" value={formatDuration(current.onlineTime)} />
                      {/if}
                      {#if current?.rxRate !== undefined || current?.txRate !== undefined}
                        <DetailRow
                          label="Link rate"
                          value={`${current?.rxRate ?? '-'} / ${current?.txRate ?? '-'} Mbps`}
                        />
                      {/if}
                      {#if device.group}
                        <DetailRow label="Group" value={device.group} />
                      {/if}
                    </DetailList>
                  </section>

                  <section class="grid min-w-0 content-start gap-[0.55rem]">
                    <h3 class="m-0 font-mono text-[0.7rem] font-normal uppercase tracking-[0.06em] text-muted">
                      Access control
                    </h3>
                    {#if !acl || acl.error}
                      <p class="text-[0.72rem] leading-normal text-dim">
                        Access control status is unavailable.{#if acl?.error}
                          {' '}{acl?.error}{/if}
                        Manage device rules on
                        <a class="text-brand underline underline-offset-2" href="/firewall">Firewall</a>.
                      </p>
                    {:else if !acl.enabled}
                      <div class="flex flex-wrap items-center gap-2">
                        <Badge tone="neutral">Access control off</Badge>
                        <span class="text-[0.72rem] leading-normal text-dim">
                          Device blocking is inactive until access control is enabled on
                          <a class="text-brand underline underline-offset-2" href="/firewall">Firewall</a>.
                        </span>
                      </div>
                      <p class="text-[0.72rem] leading-normal text-dim">
                        Existing rules are preserved. Enable access control to block or unblock
                        devices from this page.
                      </p>
                    {:else}
                      <div class="flex flex-wrap items-center gap-2">
                        {#if access.status === 'blocked'}
                          <Badge tone="danger" dot>Blocked</Badge>
                        {:else}
                          <Badge tone="success" dot>Allowed</Badge>
                        {/if}
                        <span class="text-[0.72rem] leading-normal text-dim">
                          {#if access.activeKind === 'black'}
                            Blacklist mode: devices are allowed unless a blacklist rule blocks them.
                          {:else}
                            Whitelist mode: devices are blocked unless a whitelist rule allows them.
                          {/if}
                        </span>
                      </div>
                      <form
                        method="POST"
                        action="?/setDeviceBlocked"
                        {@attach enhanceAction}
                        class="flex flex-wrap items-center gap-2"
                      >
                        <input type="hidden" name="mac" value={device.mac} />
                        <input type="hidden" name="name" value={device.alias || hostname} />
                        <input type="hidden" name="blocked" value={access.blocked ? '0' : '1'} />
                        <Button
                          variant={access.blocked ? 'soft' : 'danger'}
                          size="sm"
                          type="submit"
                        >
                          {access.blocked ? 'Unblock device' : 'Block device'}
                        </Button>
                        <span class="text-[0.72rem] leading-normal text-dim">
                          {#if access.activeKind === 'black'}
                            {access.blocked
                              ? "Unblocking disables this device's blacklist rule."
                              : 'Blocking adds or enables a blacklist rule for this MAC.'}
                          {:else}
                            {access.blocked
                              ? 'Unblocking adds or enables a whitelist rule for this MAC.'
                              : "Blocking disables this device's whitelist rule."}
                          {/if}
                        </span>
                      </form>
                    {/if}
                  </section>

                  <section class="grid min-w-0 content-start gap-[0.55rem]">
                    <h3 class="m-0 font-mono text-[0.7rem] font-normal uppercase tracking-[0.06em] text-muted">
                      Alias &amp; group
                    </h3>
                    <form
                      method="POST"
                      action="?/updateDevice"
                      {@attach enhanceAction}
                      class="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-end gap-2.5 max-[640px]:grid-cols-1"
                    >
                      <input type="hidden" name="mac" value={device.mac} />
                      <Field label="Alias" for={fieldId('alias', device.mac)}>
                        <Input
                          id={fieldId('alias', device.mac)}
                          name="alias"
                          value={device.alias ?? ''}
                          placeholder={hostname || device.mac}
                          maxlength={64}
                          autocomplete="off"
                        />
                      </Field>
                      <Field label="Group" for={fieldId('group', device.mac)}>
                        <Input
                          id={fieldId('group', device.mac)}
                          name="group"
                          value={device.group ?? ''}
                          placeholder="Family, IoT, Work"
                          maxlength={32}
                          autocomplete="off"
                          list="device-groups"
                        />
                      </Field>
                      <Button variant="primary" type="submit" class="col-span-full justify-self-start max-[640px]:col-span-1">
                        <Save size={16} />
                        Save
                      </Button>
                    </form>
                    <p class="text-[0.72rem] leading-normal text-dim">
                      Saved in this dashboard for this device. Leave a field blank to clear it.
                    </p>
                  </section>
                </div>
              </div>
            </details>
          {/each}
        </div>
      {/if}
    </GlassPanel>
  </div>

  <PageFootnote>
    DHCP leases, IP-conflict checks and static reservations live here. Devices are on
    <a class="text-brand underline underline-offset-2" href="/devices">Devices</a>.
  </PageFootnote>
{/if}
