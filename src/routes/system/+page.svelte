<script lang="ts">
  import { refreshAll } from '$app/navigation';
  import { enhanceAction } from '../../lib/attachments';
  import Activity from 'lucide-svelte/icons/activity';
  import Power from 'lucide-svelte/icons/power';
  import RouterIcon from 'lucide-svelte/icons/router';
  import ShieldCheck from 'lucide-svelte/icons/shield-check';
  import Badge from '../../lib/components/Badge.svelte';
  import Banner from '../../lib/components/Banner.svelte';
  import ErrorState from '../../lib/components/ErrorState.svelte';
  import GlassPanel from '../../lib/components/GlassPanel.svelte';
  import PageHeader from '../../lib/components/PageHeader.svelte';
  import PageLoading from '../../lib/components/PageLoading.svelte';
  import RelativeTime from '../../lib/components/RelativeTime.svelte';
  import DetailList from '../../lib/components/ui/DetailList.svelte';
  import DetailRow from '../../lib/components/ui/DetailRow.svelte';
  import EmptyState from '../../lib/components/ui/EmptyState.svelte';
  import LoadingBlock from '../../lib/components/ui/LoadingBlock.svelte';
  import Note from '../../lib/components/ui/Note.svelte';
  import PageFootnote from '../../lib/components/ui/PageFootnote.svelte';
  import PanelHeader from '../../lib/components/ui/PanelHeader.svelte';
  import ConfirmButton from '../../lib/components/ui/ConfirmButton.svelte';
  import SystemLedPanel from '../../lib/components/system/SystemLedPanel.svelte';
  import SystemLogPanel from '../../lib/components/system/SystemLogPanel.svelte';
  import SystemManagementPanel from '../../lib/components/system/SystemManagementPanel.svelte';
  import type {
    SystemLedState,
    SystemLogState,
    SystemManagementState,
  } from '../../lib/components/system/types';
  import { formatDateTime } from '../../lib/format';
  import { liveStore } from '../../lib/live.svelte';
  import { createTopicResource } from '../../lib/realtime.svelte';
  import { REALTIME_TOPICS } from '../../lib/realtime/protocol';
  import { createSnapshotResource } from '../../lib/snapshot-resource.svelte';
  import type { ApiError, RouterEvent } from '../../lib/types';
  import type { PageProps } from './$types';
  import { SYSTEM_TOPICS } from './topics';
  import { useActionToast } from '../../lib/action-feedback.svelte';

  let { data, form }: PageProps = $props();

  type ActionData = { success?: string; error?: ApiError; action?: string };

  const MAX_EVENTS = 80;

  function mergeEvents(incoming: RouterEvent[], existing: RouterEvent[]): RouterEvent[] {
    const merged = new Map<string, RouterEvent>();
    for (const event of incoming) merged.set(event.id, event);
    for (const event of existing) {
      if (!merged.has(event.id)) merged.set(event.id, event);
    }
    return [...merged.values()].sort((a, b) => b.at - a.at).slice(0, MAX_EVENTS);
  }

  const snapshotSource = createSnapshotResource(() => data.snapshot);
  const dataError = $derived(snapshotSource.dataError);

  const snapshot = $derived(snapshotSource.snapshot);

  const ledSource = createTopicResource<SystemLedState>(
    SYSTEM_TOPICS.led,
    () => data.systemExtra.then((extra) => extra.led),
  );
  const managementSource = createTopicResource<SystemManagementState>(
    SYSTEM_TOPICS.management,
    () => data.systemExtra.then((extra) => extra.management),
  );
  const logSource = createTopicResource<SystemLogState>(
    SYSTEM_TOPICS.logs,
    () => data.systemExtra.then((extra) => extra.logs),
  );
  const led = $derived(ledSource.value);
  const management = $derived(managementSource.value);
  const logs = $derived(logSource.value);
  const extraError = $derived(ledSource.error ?? managementSource.error ?? logSource.error);

  let events = $state.raw<RouterEvent[] | null>(null);
  let eventsError = $state<unknown>(null);
  let eventsRequest = 0;

  $effect(() => {
    const initial = data.events;
    const request = ++eventsRequest;
    eventsError = null;
    Promise.resolve(initial).then(
      (loaded) => {
        if (request !== eventsRequest) return;
        events = mergeEvents(loaded, events ?? []);
        eventsError = null;
      },
      (error) => {
        if (request !== eventsRequest) return;
        eventsError = error;
      },
    );
  });

  $effect(() =>
    liveStore.onTopic<RouterEvent>(REALTIME_TOPICS.telemetryEvent, (event) => {
      if (!event || typeof event.id !== 'string') return;
      events = mergeEvents([event], events ?? []);
    }),
  );

  $effect(() =>
    liveStore.onReconnect(() => {
      void refreshAll();
    }),
  );

  function severityTone(severity: 'info' | 'warn' | 'danger'): 'neutral' | 'warn' | 'danger' {
    if (severity === 'danger') return 'danger';
    if (severity === 'warn') return 'warn';
    return 'neutral';
  }

  function isoFromMs(at: number): string {
    return new Date(at).toISOString();
  }

  useActionToast(() => form as ActionData | null);
</script>

<svelte:head>
  <title>System · Router Dashboard</title>
</svelte:head>

<PageHeader
  eyebrow="System"
  title="System"
  description="Router hardware, firmware, LED schedule, administration, logging, event history and reboot."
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

  <div class="grid gap-4">
    <GlassPanel padding="lg">
      <PanelHeader eyebrow="Platform" title="Hardware &amp; firmware">
        {#snippet icon()}<RouterIcon size={18} />{/snippet}
      </PanelHeader>

      <DetailList>
        <DetailRow label="Model" value={snapshot.firmware.model} />
        <DetailRow label="Hardware version" value={snapshot.firmware.hardwareVersion || '-'} />
        <DetailRow label="Firmware version" mono value={snapshot.firmware.softwareVersion || '-'} />
        <DetailRow label="Description" value={snapshot.firmware.description || '-'} />
        {#if snapshot.firmware.ethernetPorts !== undefined}
          <DetailRow label="Ethernet ports" value={snapshot.firmware.ethernetPorts} />
        {/if}
        {#if snapshot.firmware.isFactoryDefault !== undefined}
          <DetailRow label="Factory default" value={snapshot.firmware.isFactoryDefault ? 'Yes' : 'No'} />
        {/if}
        <DetailRow label="Router host" mono value={snapshot.routerHost} />
        <DetailRow label="Last updated"><RelativeTime iso={snapshot.fetchedAt} /></DetailRow>
      </DetailList>
    </GlassPanel>

    {#if led === null && management === null && logs === null}
      {#if extraError}
        <GlassPanel padding="lg">
          <Note>
            Could not load router administration settings.
            {extraError instanceof Error ? extraError.message : ''}
          </Note>
        </GlassPanel>
      {:else}
        <GlassPanel padding="lg">
          <PanelHeader eyebrow="System" title="Router administration">
            {#snippet icon()}<Activity size={18} />{/snippet}
          </PanelHeader>
          <LoadingBlock class="min-h-40" />
        </GlassPanel>
      {/if}
    {:else}
      {#if led}
        <SystemLedPanel {led} />
      {:else if ledSource.error}
        <GlassPanel padding="lg">
          <Note>
            Could not load LED settings.
            {ledSource.error instanceof Error ? ledSource.error.message : ''}
          </Note>
        </GlassPanel>
      {:else}
        <GlassPanel padding="lg">
          <LoadingBlock class="min-h-40" />
        </GlassPanel>
      {/if}

      {#if management}
        <SystemManagementPanel {management} />
      {:else if managementSource.error}
        <GlassPanel padding="lg">
          <Note>
            Could not load management settings.
            {managementSource.error instanceof Error ? managementSource.error.message : ''}
          </Note>
        </GlassPanel>
      {:else}
        <GlassPanel padding="lg">
          <LoadingBlock class="min-h-40" />
        </GlassPanel>
      {/if}

      {#if logs}
        <SystemLogPanel {logs} />
      {:else if logSource.error}
        <GlassPanel padding="lg">
          <Note>
            Could not load system log settings.
            {logSource.error instanceof Error ? logSource.error.message : ''}
          </Note>
        </GlassPanel>
      {:else}
        <GlassPanel padding="lg">
          <LoadingBlock class="min-h-40" />
        </GlassPanel>
      {/if}
    {/if}

    <GlassPanel padding="lg">
      <PanelHeader eyebrow="Activity" title="Event history">
        {#snippet actions()}
          {#if events !== null}
            <Badge tone="neutral">{events.length} events</Badge>
          {:else if eventsError}
            <Badge tone="danger">Unavailable</Badge>
          {:else}
            <span class="h-3 w-16 animate-pulse rounded bg-white/10" aria-hidden="true"></span>
          {/if}
        {/snippet}
        {#snippet icon()}<Activity size={18} />{/snippet}
      </PanelHeader>

      <Note class="mb-3">Recent connection, action, alert and diagnostic events.</Note>

      {#if events !== null}
        {#if events.length === 0}
          <EmptyState title="No events recorded yet." />
        {:else}
          <div class="grid max-h-[480px] gap-1.5 overflow-y-auto pr-1">
            {#each events as event (event.id)}
              <div class="grid gap-1 border-b border-border/60 py-2.5 last:border-b-0">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex flex-wrap items-center gap-2">
                    <Badge tone={severityTone(event.severity)} dot>{event.severity}</Badge>
                    <span class="font-mono text-[0.68rem] text-dim">{event.type}</span>
                  </div>
                  <span class="text-[0.68rem] text-dim">
                    <RelativeTime iso={isoFromMs(event.at)} />
                    <span class="hidden sm:inline"> · <time datetime={isoFromMs(event.at)}>{formatDateTime(isoFromMs(event.at))}</time></span>
                  </span>
                </div>
                <strong class="text-[0.82rem] font-semibold">{event.title}</strong>
                {#if event.detail}
                  <p class="text-[0.74rem] leading-relaxed text-dim">{event.detail}</p>
                {/if}
              </div>
            {/each}
          </div>
        {/if}
      {:else if eventsError}
        <Note>Could not load event history.</Note>
      {:else}
        <div class="grid max-h-[480px] gap-1.5 overflow-y-auto pr-1" aria-busy="true">
          {#each [0, 1, 2] as item (item)}
            <LoadingBlock class="min-h-16" />
          {/each}
        </div>
      {/if}
    </GlassPanel>

    <GlassPanel padding="lg" class="border-danger/30 bg-danger/5">
      <div class="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 max-sm:grid-cols-[auto_minmax(0,1fr)]">
        <span class="grid size-11 place-items-center rounded-xl border border-danger/30 bg-danger/15 text-danger">
          <Power size={20} />
        </span>
        <div class="grid gap-1">
          <span class="font-mono text-[0.68rem] font-bold uppercase tracking-[0.12em] text-brand">Danger zone</span>
          <h2 class="text-lg font-medium">Reboot the router</h2>
          <Note>
            All clients disconnect for about a minute. The dashboard reconnects automatically when
            the router is back. The request is recorded in the event history.
          </Note>
        </div>
        <form method="POST" action="?/reboot" {@attach enhanceAction} class="flex justify-end max-sm:col-span-2 max-sm:justify-start">
          <ConfirmButton
            variant="danger"
            size="md"
            title="Reboot the router?"
            message="Reboot the router? The connection will drop for about a minute."
            confirmLabel="Reboot router"
          >
            <Power size={16} /> Reboot router
          </ConfirmButton>
        </form>
      </div>
    </GlassPanel>
  </div>

  <PageFootnote>
    <ShieldCheck size={14} />
    Router credentials stay private.
  </PageFootnote>
{:else}
  <PageLoading label="Loading system details…" panels={4} />
{/if}
