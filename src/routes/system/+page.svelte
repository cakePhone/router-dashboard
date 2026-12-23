<script lang="ts">
  import { enhanceAction } from '../../lib/attachments';
  import Activity from 'lucide-svelte/icons/activity';
  import Power from 'lucide-svelte/icons/power';
  import RefreshCw from 'lucide-svelte/icons/refresh-cw';
  import RouterIcon from 'lucide-svelte/icons/router';
  import ShieldCheck from 'lucide-svelte/icons/shield-check';
  import Badge from '../../lib/components/Badge.svelte';
  import Banner from '../../lib/components/Banner.svelte';
  import Button from '../../lib/components/Button.svelte';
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
  import { formatDateTime } from '../../lib/format';
  import { PromiseResource } from '../../lib/promise-resource.svelte';
  import type { ApiError, Result, RouterSnapshot } from '../../lib/types';
  import type { PageProps } from './$types';
  import { createRefresher } from '../../lib/refresh.svelte';
  import { useActionToast } from '../../lib/action-feedback.svelte';
  import { createSnapshotResource } from '../../lib/snapshot-resource.svelte';

  let { data, form }: PageProps = $props();

  type ActionData = { success?: string; error?: ApiError; action?: string };


  const refresher = createRefresher();
  const refreshing = $derived(refresher.refreshing);

  const snapshotSource = createSnapshotResource(() => data.snapshot);
  const dataError = $derived(snapshotSource.dataError);

  const snapshot = $derived(snapshotSource.snapshot);

  function severityTone(severity: 'info' | 'warn' | 'danger'): 'neutral' | 'warn' | 'danger' {
    if (severity === 'danger') return 'danger';
    if (severity === 'warn') return 'warn';
    return 'neutral';
  }

  function isoFromMs(at: number): string {
    return new Date(at).toISOString();
  }

  useActionToast(() => form as ActionData | null);

  const refresh = refresher.refresh;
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
  {#snippet actions()}
    <Button variant="ghost" onclick={refresh} loading={refreshing} class="max-sm:hidden">
      {#if !refreshing}<RefreshCw size={16} />{/if}
      Refresh
    </Button>
  {/snippet}
</PageHeader>

{#if dataError && !snapshot}
  <ErrorState error={dataError} onRetry={refresh} />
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

    {#await data.systemExtra}
      <GlassPanel padding="lg">
        <PanelHeader eyebrow="System" title="Router administration">
          {#snippet icon()}<Activity size={18} />{/snippet}
        </PanelHeader>
        <LoadingBlock class="min-h-40" />
      </GlassPanel>
    {:then extra}
      <SystemLedPanel led={extra.led} />
      <SystemManagementPanel management={extra.management} />
      <SystemLogPanel logs={extra.logs} />
    {:catch error}
      <GlassPanel padding="lg">
        <Note>
          Could not load router administration settings.
          {error instanceof Error ? error.message : ''}
        </Note>
      </GlassPanel>
    {/await}

    <GlassPanel padding="lg">
      <PanelHeader eyebrow="Activity" title="Event history">
        {#snippet actions()}
          {#await data.events}
            <span class="h-3 w-16 animate-pulse rounded bg-white/10" aria-hidden="true"></span>
          {:then events}
            <Badge tone="neutral">{events.length} events</Badge>
          {:catch}
            <Badge tone="danger">Unavailable</Badge>
          {/await}
        {/snippet}
        {#snippet icon()}<Activity size={18} />{/snippet}
      </PanelHeader>

      <Note class="mb-3">Recent connection, action, alert and diagnostic events.</Note>

      {#await data.events}
        <div class="grid max-h-[480px] gap-1.5 overflow-y-auto pr-1" aria-busy="true">
          {#each [0, 1, 2] as item (item)}
            <LoadingBlock class="min-h-16" />
          {/each}
        </div>
      {:then events}
        {#if events.length === 0}
          <EmptyState title="No events recorded yet." />
        {:else}
          <div class="grid max-h-[480px] gap-1.5 overflow-y-auto pr-1">
            {#each events as event (event.id)}
              {#if true}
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
              {/if}
            {/each}
          </div>
        {/if}
      {:catch}
        <Note>Could not load event history.</Note>
      {/await}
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
