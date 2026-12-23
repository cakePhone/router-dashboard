<script lang="ts">
  import { refreshAll } from '$app/navigation';
  import { enhanceAction } from '../../lib/attachments';
  import Users from 'lucide-svelte/icons/users';
  import Wifi from 'lucide-svelte/icons/wifi';
  import WifiOff from 'lucide-svelte/icons/wifi-off';
  import Badge from '../../lib/components/Badge.svelte';
  import Banner from '../../lib/components/Banner.svelte';
  import DeviceList from '../../lib/components/DeviceList.svelte';
  import ErrorState from '../../lib/components/ErrorState.svelte';
  import GlassPanel from '../../lib/components/GlassPanel.svelte';
  import PageHeader from '../../lib/components/PageHeader.svelte';
  import PageLoading from '../../lib/components/PageLoading.svelte';
  import RelativeTime from '../../lib/components/RelativeTime.svelte';
  import DetailList from '../../lib/components/ui/DetailList.svelte';
  import DetailRow from '../../lib/components/ui/DetailRow.svelte';
  import EmptyState from '../../lib/components/ui/EmptyState.svelte';
  import PageFootnote from '../../lib/components/ui/PageFootnote.svelte';
  import PanelHeader from '../../lib/components/ui/PanelHeader.svelte';
  import Toggle from '../../lib/components/Toggle.svelte';
  import WifiExtraPanels from '../../lib/components/wifi/WifiExtraPanels.svelte';
  import WirelessSchedulePanel from '../../lib/components/wifi/WirelessSchedulePanel.svelte';
  import { createTopicResource } from '../../lib/realtime.svelte';
  import { createSnapshotResource } from '../../lib/snapshot-resource.svelte';
  import { pushToast } from '../../lib/toasts.svelte';
  import type {
    AdvancedRadioSettings,
    GuestAccessSettings,
    RadioSettings,
    WirelessSchedule,
    WpsInfo,
  } from '../../lib/server/features/wifi-extra';
  import type { ApiError, Device } from '../../lib/types';
  import type { PageProps } from './$types';
  import { WIFI_TOPICS } from './topics';

  let { data, form }: PageProps = $props();

  type ActionData = { success?: string; error?: ApiError; action?: string };
  let handledForm: ActionData | null = null;

  const snapshotSource = createSnapshotResource(() => data.snapshot);
  const dataError = $derived(snapshotSource.dataError);

  const snapshot = $derived(snapshotSource.snapshot);

  const wpsResource = createTopicResource<WpsInfo>(WIFI_TOPICS.wps, () =>
    data.extra.then((extra) => extra.wps),
  );
  const guestResource = createTopicResource<GuestAccessSettings>(WIFI_TOPICS.guestAccess, () =>
    data.extra.then((extra) => extra.guestAccess),
  );
  const radioResource = createTopicResource<RadioSettings>(WIFI_TOPICS.radio, () =>
    data.extra.then((extra) => extra.radio),
  );
  const advancedResource = createTopicResource<AdvancedRadioSettings>(
    WIFI_TOPICS.advanced,
    () => data.extra.then((extra) => extra.advanced),
  );
  const scheduleResource = createTopicResource<WirelessSchedule>(WIFI_TOPICS.schedule, () =>
    data.extra.then((extra) => extra.schedule),
  );

  const wps = $derived(wpsResource.value);
  const guestAccess = $derived(guestResource.value);
  const radio = $derived(radioResource.value);
  const advanced = $derived(advancedResource.value);
  const schedule = $derived(scheduleResource.value);
  const extraError = $derived(
    wpsResource.error ??
      guestResource.error ??
      radioResource.error ??
      advancedResource.error ??
      scheduleResource.error,
  );

  const bands = $derived(snapshot?.wifi ?? []);
  const bandClients = $derived.by(() => {
    const map = new Map<string, Device[]>();
    const devices = snapshot?.devices ?? [];
    for (const band of bands) {
      map.set(
        band.id,
        devices.filter((device) => device.connection === band.id),
      );
    }
    return map;
  });

  $effect(() => {
    const action = form as ActionData | null;
    if (!action || action === handledForm) return;
    handledForm = action;
    if (action.success) pushToast('success', action.success);
    if (action.error) pushToast('error', action.error.message, action.error.hint);
  });
</script>

<svelte:head>
  <title>Wi-Fi · Router Dashboard</title>
</svelte:head>

<PageHeader
  eyebrow="Wireless"
  title="Wi-Fi"
  description="Host and guest Wi-Fi radio controls, radio status and connected wireless clients."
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
  {#if snapshot.warnings.length}
    <Banner tone="warn">{snapshot.warnings.join(' ')}</Banner>
  {/if}

  <div class="grid gap-4 xl:grid-cols-2">
    {#each bands as band (band.id)}
      <GlassPanel padding="lg">
        <PanelHeader
          eyebrow={band.guest ? 'Guest network' : 'Host network'}
          title={band.ssid ?? (band.guest ? 'Guest Wi-Fi' : 'Host Wi-Fi')}
        >
          {#snippet icon()}
            <span
              class={band.enabled
                ? 'grid size-[42px] place-items-center rounded-xl border border-brand/25 bg-brand/10 text-brand'
                : 'grid size-[42px] place-items-center rounded-xl border border-border bg-surface-soft text-dim'}
            >
              {#if band.enabled}<Wifi size={20} />{:else}<WifiOff size={20} />{/if}
            </span>
          {/snippet}
        </PanelHeader>

        <DetailList>
          <DetailRow label="Band" value={band.band} />
          <DetailRow label="Radio" value={band.enabled ? 'Enabled' : 'Disabled'} />
          <DetailRow label="Channel" value={band.channel ?? 'Not reported'} />
          <DetailRow label="Security" value={band.encryption ?? 'Not reported'} />
          <DetailRow label="Clients" value={bandClients.get(band.id)?.length ?? 0} />
        </DetailList>

        <div class="mt-3 flex items-center justify-between gap-4 rounded-xl border border-border bg-surface-soft/65 p-3">
          <div class="grid gap-0.5">
            <strong class="text-[0.84rem]">Radio power</strong>
            <span class="text-[0.72rem] text-dim">Enable or disable this wireless interface</span>
          </div>
          <form method="POST" action="?/toggleWifi" {@attach enhanceAction}>
            <input type="hidden" name="id" value={band.id} />
            <input type="hidden" name="enabled" value={band.enabled ? '0' : '1'} />
            <Toggle
              checked={band.enabled}
              label={`${band.enabled ? 'Disable' : 'Enable'} ${band.guest ? 'guest' : 'host'} Wi-Fi ${band.band}`}
            />
          </form>
        </div>

        <div class="mt-4">
          <div class="mb-1.5 flex items-center gap-1.5 font-mono text-[0.66rem] uppercase tracking-[0.08em] text-dim">
            <Users size={14} />
            <span>Connected clients</span>
          </div>
          <DeviceList devices={bandClients.get(band.id) ?? []} compact emptyLabel="No clients on this radio." />
        </div>
      </GlassPanel>
    {/each}
  </div>

  {#if bands.length === 0}
    <GlassPanel padding="lg">
      <EmptyState title="No wireless interfaces were reported by the router." />
    </GlassPanel>
  {/if}

  <section class="mt-4 grid gap-4">
    {#if wps && guestAccess && radio && advanced && schedule}
      <WifiExtraPanels {wps} {guestAccess} {radio} {advanced} />
      <WirelessSchedulePanel {schedule} />
    {:else if extraError}
      <Banner tone="warn">
        Extended Wi-Fi settings could not be loaded.
        {extraError instanceof Error ? extraError.message : ''}
      </Banner>
    {:else}
      <div class="grid gap-4 lg:grid-cols-2" aria-busy="true">
        <div class="min-h-48 animate-pulse rounded-lg bg-white/10"></div>
        <div class="min-h-48 animate-pulse rounded-lg bg-white/10"></div>
      </div>
    {/if}
  </section>

  <PageFootnote>
    SSID, password, channel and hidden SSID editing are available in
    <a href="/settings">Settings</a>. Encryption, width and wireless mode remain read-only where
    reported. Full feature availability is on <a href="/capabilities">Capabilities</a>.
  </PageFootnote>
{:else}
  <PageLoading label="Loading Wi-Fi…" panels={2} />
{/if}
