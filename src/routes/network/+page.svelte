<script lang="ts">
  import { refreshAll } from '$app/navigation';
  import Globe from 'lucide-svelte/icons/globe';
  import RouterIcon from 'lucide-svelte/icons/router';
  import Users from 'lucide-svelte/icons/users';
  import Badge from '../../lib/components/Badge.svelte';
  import Banner from '../../lib/components/Banner.svelte';
  import ErrorState from '../../lib/components/ErrorState.svelte';
  import GlassPanel from '../../lib/components/GlassPanel.svelte';
  import PageHeader from '../../lib/components/PageHeader.svelte';
  import PageLoading from '../../lib/components/PageLoading.svelte';
  import RelativeTime from '../../lib/components/RelativeTime.svelte';
  import DhcpReservationsPanel from '../../lib/components/settings/DhcpReservationsPanel.svelte';
  import DetailList from '../../lib/components/ui/DetailList.svelte';
  import DetailRow from '../../lib/components/ui/DetailRow.svelte';
  import EmptyState from '../../lib/components/ui/EmptyState.svelte';
  import LoadingBlock from '../../lib/components/ui/LoadingBlock.svelte';
  import Note from '../../lib/components/ui/Note.svelte';
  import PanelHeader from '../../lib/components/ui/PanelHeader.svelte';
  import DdnsPanel from '../../lib/components/network/DdnsPanel.svelte';
  import LanIpPanel from '../../lib/components/network/LanIpPanel.svelte';
  import { formatDuration } from '../../lib/format';
  import { liveStore } from '../../lib/live.svelte';
  import { PromiseResource } from '../../lib/promise-resource.svelte';
  import { REALTIME_TOPICS } from '../../lib/realtime/protocol';
  import { createTopicResource } from '../../lib/realtime.svelte';
  import { createSnapshotResource } from '../../lib/snapshot-resource.svelte';
  import type { ApiError } from '../../lib/types';
  import type { PageProps } from './$types';
  import { useActionToast } from '../../lib/action-feedback.svelte';

  let { data, form }: PageProps = $props();

  type ActionData = { success?: string; error?: ApiError; action?: string };
  type NetworkContent = Awaited<PageProps['data']['content']>;

  useActionToast(() => form as ActionData | null);

  const snapshotSource = createSnapshotResource(() => data.snapshot);
  const snapshot = $derived(snapshotSource.snapshot);

  const contentResource = new PromiseResource<NetworkContent>();
  $effect(() => contentResource.track(data.content));
  const content = $derived(contentResource.value);

  const ddnsResource = createTopicResource<NetworkContent['ddns']>(
    REALTIME_TOPICS.networkDdns,
    () => data.content.then((value) => value.ddns),
  );
  const lanConfigResource = createTopicResource<NetworkContent['lanConfig']>(
    REALTIME_TOPICS.networkLan,
    () => data.content.then((value) => value.lanConfig),
  );
  const leasesResource = createTopicResource<NetworkContent['leases']>(
    REALTIME_TOPICS.networkLeases,
    () => data.content.then((value) => value.leases),
  );
  const reservationsResource = createTopicResource<NetworkContent['reservations']>(
    REALTIME_TOPICS.networkReservations,
    () => data.content.then((value) => value.reservations),
  );

  $effect(() => liveStore.onReconnect(() => { void refreshAll(); }));

  const contentError = $derived.by((): ApiError | null => {
    if (content?.error) return content.error;
    if (contentResource.error) {
      return {
        code: 'network',
        message:
          contentResource.error instanceof Error
            ? contentResource.error.message
            : 'Network details unavailable.',
      };
    }
    return null;
  });
  const dataError = $derived(snapshotSource.dataError ?? contentError);

  const ipv6 = $derived(snapshot?.ipv6 ?? content?.ipv6 ?? null);
  const ddns = $derived(ddnsResource.value);
  const ddnsLoading = $derived(ddnsResource.loading && ddnsResource.value === null);
  const lanConfig = $derived(lanConfigResource.value);
  const lanConfigLoading = $derived(lanConfigResource.loading && lanConfigResource.value === null);
  const leases = $derived(leasesResource.value ?? []);
  const leasesLoading = $derived(leasesResource.loading && leasesResource.value === null);
  const reservations = $derived(reservationsResource.value ?? []);
  const reservationsLoading = $derived(
    reservationsResource.loading && reservationsResource.value === null,
  );
  const warnings = $derived(content?.warnings ?? []);
  const wan = $derived(snapshot?.wan ?? null);
  const lan = $derived(snapshot?.lan ?? null);
  const devices = $derived(snapshot?.devices ?? []);
  const cell = $derived(snapshot?.servingCell ?? null);

  const conflicts = $derived.by(() => {
    const byIp = new Map<string, { macs: Set<string>; sources: Set<string> }>();
    const note = (ip: string, mac: string, source: string) => {
      if (!ip || ip === '0.0.0.0') return;
      const entry = byIp.get(ip) ?? { macs: new Set<string>(), sources: new Set<string>() };
      if (mac) entry.macs.add(mac);
      entry.sources.add(source);
      byIp.set(ip, entry);
    };
    for (const device of devices) note(device.ip, device.mac, 'client');
    for (const lease of leases) note(lease.ip, lease.mac, 'lease');
    for (const reservation of reservations) note(reservation.ip, reservation.mac, 'reservation');
    return [...byIp.entries()]
      .filter(([, entry]) => entry.macs.size > 1)
      .map(([ip, entry]) => ({ ip, macs: [...entry.macs], sources: [...entry.sources] }));
  });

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
</script>

<svelte:head>
  <title>Network · Router Dashboard</title>
</svelte:head>

<PageHeader
  eyebrow="Network"
  title="Network"
  description="WAN, LAN, IPv6, DHCP leases, IP conflicts and static reservations."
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
{:else if snapshot}
  {#if warnings.length || snapshot.warnings.length}
    <Banner tone="warn">{[...warnings, ...snapshot.warnings].join(' ')}</Banner>
  {/if}

  {#if conflicts.length}
    <Banner tone="warn">
      <strong>IP address conflict detected:</strong>
      {conflicts
        .map((item) => `${item.ip} (${item.macs.join(', ')} across ${item.sources.join('/')})`)
        .join('; ')}
    </Banner>
  {/if}

  <div class="grid gap-4">
    <GlassPanel padding="lg">
      <div class="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-3 max-md:grid-cols-1">
        <div class="grid justify-items-center gap-1 text-center">
          <span class="grid size-10 place-items-center rounded-xl border border-brand/25 bg-brand/10 text-brand"><Globe size={22} /></span>
          <span class="font-mono text-[0.6rem] uppercase tracking-[0.08em] text-dim">Internet</span>
          <strong class="text-[0.88rem]">{snapshot.lte.networkTypeLabel}</strong>
          <small class="text-[0.68rem] text-dim">
            {snapshot.lte.isp || 'Cellular'}{cell?.band ? ` · B${cell.band}` : ''}
          </small>
        </div>
        <div class="h-px bg-gradient-to-r from-transparent via-border to-transparent max-md:hidden" aria-hidden="true"></div>
        <div class="grid justify-items-center gap-1 text-center">
          <span class="grid size-10 place-items-center rounded-xl border border-border bg-surface-soft text-fg"><RouterIcon size={22} /></span>
          <span class="font-mono text-[0.6rem] uppercase tracking-[0.08em] text-dim">Router</span>
          <strong class="text-[0.88rem]">{snapshot.firmware.model}</strong>
          <small class="font-mono text-[0.68rem] text-dim">{snapshot.wan.ipv4 ?? '-'}</small>
        </div>
        <div class="h-px bg-gradient-to-r from-transparent via-border to-transparent max-md:hidden" aria-hidden="true"></div>
        <div class="grid justify-items-center gap-1 text-center">
          <span class="grid size-10 place-items-center rounded-xl border border-brand/25 bg-brand/10 text-brand"><Users size={22} /></span>
          <span class="font-mono text-[0.6rem] uppercase tracking-[0.08em] text-dim">Clients</span>
          <strong class="text-[0.88rem]">{snapshot.devices.length}</strong>
          <small class="text-[0.68rem] text-dim">{wired} wired · {wifi + guest} Wi-Fi</small>
        </div>
      </div>
    </GlassPanel>

    <div class="grid gap-4 lg:grid-cols-2">
      <GlassPanel padding="lg">
        <PanelHeader eyebrow="WAN" title="WAN connection">
          {#snippet actions()}
            <Badge tone={wan?.connected ? 'success' : 'danger'} dot>
              {wan?.connected ? 'Connected' : 'Disconnected'}
            </Badge>
          {/snippet}
        </PanelHeader>
        <DetailList>
          <DetailRow label="IPv4" mono value={wan?.ipv4 ?? '-'} />
          <DetailRow label="Gateway" mono value={wan?.gateway ?? '-'} />
          <DetailRow label="Netmask" mono value={wan?.netmask ?? '-'} />
          <DetailRow label="DNS" mono value={wan?.dns?.length ? wan.dns.join(', ') : '-'} />
          <DetailRow label="MAC" mono value={wan?.mac ?? '-'} />
          <DetailRow label="Type" value={wan?.connectionType ?? snapshot.lte.networkTypeLabel} />
          <DetailRow label="Uptime">
            {formatDuration(
              wan?.uptimeSeconds ?? snapshot.wan.uptimeSeconds ?? snapshot.system.uptimeSeconds,
            )}
          </DetailRow>
        </DetailList>
        <Note class="mt-3">
          Cellular registration, serving cell and signal history are on
          <a href="/cellular">Cellular</a>.
        </Note>
      </GlassPanel>

      <GlassPanel padding="lg">
        <PanelHeader eyebrow="LAN" title="Local network">
          {#snippet actions()}
            <Badge tone={lan?.dhcpEnabled ? 'success' : 'neutral'}>
              {lan?.dhcpEnabled ? 'DHCP on' : 'DHCP off'}
            </Badge>
          {/snippet}
        </PanelHeader>
        <DetailList>
          <DetailRow label="IPv4" mono value={lan?.ipv4 ?? snapshot.lan.ipv4 ?? '-'} />
          <DetailRow label="Netmask" mono value={lan?.netmask ?? snapshot.lan.netmask ?? '-'} />
          <DetailRow label="MAC" mono value={lan?.mac ?? snapshot.lan.mac ?? '-'} />
          <DetailRow
            label="DHCP"
            value={lan?.dhcpEnabled === true ? 'Enabled' : lan?.dhcpEnabled === false ? 'Disabled' : '-'}
          />
          <DetailRow label="Clients" value={snapshot.devices.length} />
          <DetailRow label="Guest clients" value={guest} />
        </DetailList>
        <Note class="mt-3">
          DHCP pool, lease time, gateway, DNS and domain are configured in
          <a href="/settings">Settings</a>. Connected device identities are on
          <a href="/devices">Devices</a>.
        </Note>
      </GlassPanel>
    </div>

    <GlassPanel padding="lg">
      <PanelHeader eyebrow="IPv6" title="WAN IPv6">
        {#snippet actions()}
          <Badge tone={ipv6?.enabled ? (ipv6.connected ? 'success' : 'warn') : 'neutral'}>
            {ipv6 ? (ipv6.enabled ? (ipv6.connected ? 'Enabled' : 'Disconnected') : 'Disabled') : 'Unavailable'}
          </Badge>
        {/snippet}
      </PanelHeader>
      {#if ipv6}
        <DetailList>
          <DetailRow label="Address" mono value={ipv6.address ?? '-'} />
          <DetailRow label="Gateway" mono value={ipv6.gateway ?? '-'} />
          <DetailRow label="DNS" mono value={ipv6.dns.length ? ipv6.dns.join(', ') : '-'} />
          <DetailRow label="Site prefix" mono>
            {ipv6.prefix ? `${ipv6.prefix}/${ipv6.prefixLength ?? '-'}` : '-'}
          </DetailRow>
          <DetailRow label="Type" value={ipv6.connectionType ?? snapshot.wan.connectionType ?? '-'} />
        </DetailList>
      {:else}
        <EmptyState title="IPv6 status is unavailable." />
      {/if}
      <Note class="mt-3">IPv6 status is read-only.</Note>
    </GlassPanel>

    <div class="grid gap-4 lg:grid-cols-2">
      <DdnsPanel {ddns} loading={ddnsLoading} />
      <LanIpPanel lan={lanConfig} loading={lanConfigLoading} />
    </div>

    <GlassPanel padding="lg">
      <PanelHeader eyebrow="DHCP" title="Leases">
        {#snippet actions()}
          {#if leasesLoading}
            <Badge tone="neutral">
              <span class="inline-block h-[0.7rem] w-16 animate-pulse rounded bg-white/10" aria-hidden="true"></span>
            </Badge>
          {:else}
            <Badge tone="neutral">{leases.length} leases</Badge>
          {/if}
        {/snippet}
      </PanelHeader>
      {#if leasesLoading}
        <LoadingBlock class="min-h-32" />
      {:else if leases.length === 0}
        <EmptyState title="No DHCP leases reported." />
      {:else}
        <div class="overflow-x-auto rounded-xl border border-border">
          <table class="w-full border-collapse text-[0.88rem] [&_th]:border-b [&_th]:border-border [&_th]:px-3 [&_th]:py-2.5 [&_th]:text-left [&_th]:text-[0.7rem] [&_th]:font-semibold [&_th]:uppercase [&_th]:tracking-[0.06em] [&_th]:text-dim [&_td]:border-b [&_td]:border-border/60 [&_td]:px-3 [&_td]:py-3 [&_tr:last-child_td]:border-b-0">
            <thead>
              <tr><th>Host</th><th>IP</th><th>MAC</th><th>Lease</th></tr>
            </thead>
            <tbody>
              {#each leases as lease (lease.mac)}
                <tr>
                  <td>{lease.hostname}</td>
                  <td class="font-mono">{lease.ip}</td>
                  <td class="font-mono">{lease.mac}</td>
                  <td>{lease.leaseTime}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
      <Note class="mt-3">
        IP conflicts are detected by comparing active clients with DHCP leases and static
        reservations. Manage static reservations below.
      </Note>
    </GlassPanel>

    <DhcpReservationsPanel
      {reservations}
      hosts={devices}
      loading={reservationsLoading}
    />
  </div>
{:else}
  <PageLoading label="Loading network details…" panels={4} />
{/if}
