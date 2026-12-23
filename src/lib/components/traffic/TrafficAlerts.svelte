<script lang="ts">
  import Bell from 'lucide-svelte/icons/bell';
  import Check from 'lucide-svelte/icons/check';
  import { enhanceAction } from '../../attachments';
  import Badge from '../Badge.svelte';
  import Button from '../Button.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import RelativeTime from '../RelativeTime.svelte';
  import EmptyState from '../ui/EmptyState.svelte';
  import LoadError from '../ui/LoadError.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';
  import { cn } from '../../utils/cn';
  import type { PromiseResource } from '../../promise-resource.svelte';
  import type { TelemetryAlert } from '../../types';

  let { alerts }: { alerts: PromiseResource<TelemetryAlert[]> } = $props();

  const list = $derived(alerts.value);
  const loading = $derived(alerts.loading && alerts.value === null);
  const error = $derived(alerts.error);

  function unacknowledged(list: TelemetryAlert[]): number {
    return list.filter((alert) => !alert.acknowledged).length;
  }

  function alertTone(severity: TelemetryAlert['severity']): 'danger' | 'warn' | 'neutral' {
    if (severity === 'danger') return 'danger';
    if (severity === 'warn') return 'warn';
    return 'neutral';
  }

  function alertKindLabel(kind: TelemetryAlert['kind']): string {
    return kind === 'data-limit' ? 'Data limit' : 'Connection';
  }

  function alertIso(at: number): string {
    return new Date(at).toISOString();
  }
</script>

<GlassPanel padding="lg">
  <PanelHeader eyebrow="Alerts" title="Threshold alerts">
    {#snippet actions()}
      {#if loading}
        <span class="inline-block h-[0.9rem] w-20 animate-pulse rounded bg-white/10" aria-hidden="true"></span>
      {:else if error || !list}
        <Badge tone="danger">Unavailable</Badge>
      {:else if unacknowledged(list) > 0}
        <Badge tone="warn" dot>{unacknowledged(list)} unacknowledged</Badge>
      {:else}
        <Badge tone="neutral">{list.length} total</Badge>
      {/if}
    {/snippet}
  </PanelHeader>

  {#if loading}
    <div class="grid gap-[0.65rem]" aria-busy="true">
      {#each [0, 1] as item (item)}
        <div class="h-[5.5rem] animate-pulse rounded-md bg-white/10"></div>
      {/each}
    </div>
  {:else if error || !list}
    <LoadError message="Could not load alerts." {error} />
  {:else if list.length === 0}
    <EmptyState description="No alerts yet. Data-limit and connection alerts will appear here.">
      {#snippet icon()}<Bell size={28} />{/snippet}
    </EmptyState>
  {:else}
    <ul class="m-0 grid max-h-[30rem] list-none gap-[0.65rem] overflow-y-auto p-0">
      {#each list as alert (alert.id)}
        <li
          class={cn(
            'grid gap-[0.35rem] rounded-md border border-border bg-surface-soft/65 px-3 py-2.5',
            alert.acknowledged && 'opacity-65',
          )}
        >
          <div class="flex flex-wrap items-center gap-2">
            <Badge tone={alertTone(alert.severity)} dot>{alert.severity}</Badge>
            <span class="font-mono text-[0.68rem] uppercase tracking-[0.05em] text-dim">
              {alertKindLabel(alert.kind)}
            </span>
            <span class="ml-auto text-[0.72rem] text-dim max-[760px]:ml-0">
              <RelativeTime iso={alertIso(alert.at)} />
            </span>
          </div>
          <p class="text-[0.84rem] text-muted">{alert.message}</p>
          <div class="flex justify-end">
            {#if alert.acknowledged}
              <Badge tone="neutral">Acknowledged</Badge>
            {:else}
              <form method="POST" action="?/acknowledge" {@attach enhanceAction}>
                <input type="hidden" name="id" value={alert.id} />
                <Button variant="soft" size="sm" type="submit">
                  <Check size={14} />
                  Acknowledge
                </Button>
              </form>
            {/if}
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</GlassPanel>
