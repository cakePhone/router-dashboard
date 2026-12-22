<script lang="ts">
  import { untrack } from 'svelte';
  import CircleAlert from 'lucide-svelte/icons/circle-alert';
  import Info from 'lucide-svelte/icons/info';
  import RouterIcon from 'lucide-svelte/icons/router';
  import Terminal from 'lucide-svelte/icons/terminal';
  import { enhanceAttachment } from '../../attachments';
  import Badge from '../Badge.svelte';
  import Button from '../Button.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import InlineError from '../ui/InlineError.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';
  import RelativeTime from '../RelativeTime.svelte';
  import { formatBytes } from '../../format';
  import { pushToast } from '../../toasts.svelte';
  import type {
    RouterPanelActionData,
    RouterTrafficStats,
  } from './types';
  import type { ApiError } from '../../types';

  let {
    mode,
    form,
    initialTraffic = null,
  }: {
    mode: string;
    form: RouterPanelActionData | null;
    initialTraffic?: RouterTrafficStats | null;
  } = $props();

  let traffic = $state<RouterTrafficStats | null>(untrack(() => initialTraffic));
  let actionError = $state<ApiError | null>(null);
  let loading = $state(false);
  let handledForm: RouterPanelActionData | null = null;

  const enhanceTraffic = enhanceAttachment(() => {
    loading = true;
    actionError = null;
    return async ({ update }) => {
      try {
        await update({ reset: false });
      } finally {
        loading = false;
      }
    };
  });

  $effect(() => {
    const action = form as RouterPanelActionData | null;
    if (!action || action === handledForm) return;
    handledForm = action;
    if (action.action !== 'routerTraffic') return;
    if (action.success) pushToast('success', action.success);
    if (action.error) {
      pushToast('error', action.error.message, action.error.hint);
      if (!action.traffic) actionError = action.error;
    }
    if (!action.error) actionError = null;
    if (action.traffic) traffic = action.traffic as RouterTrafficStats;
  });
</script>

<GlassPanel padding="lg">
  <PanelHeader eyebrow="Router-side · per-client counters" title="Router traffic statistics">
    {#snippet actions()}
      {#if traffic?.simulated}
        <Badge tone="violet" dot>Simulated</Badge>
      {/if}
      {#if traffic}
        <Badge tone={traffic.enabled ? 'success' : 'warn'} dot>
          Monitor {traffic.enabled ? 'on' : 'off'}
        </Badge>
      {/if}
      <form method="POST" action="?/routerTraffic" {@attach enhanceTraffic}>
        <Button
          variant="soft"
          type="submit"
          loading={loading}
          disabled={mode === 'unconfigured'}
        >
          {#if !loading}<RouterIcon size={16} />{/if}
          Read router statistics
        </Button>
      </form>
    {/snippet}
  </PanelHeader>

  <p
    class="mb-3.5 text-[0.82rem] leading-normal text-muted [&_code]:rounded-md [&_code]:border [&_code]:border-border [&_code]:bg-black/55 [&_code]:px-1 [&_code]:py-px [&_code]:font-mono [&_code]:text-[0.82em]"
  >
    Per-client real-time rates and total usage reported by the router's traffic monitor
    (<code>STAT_CFG</code>, <code>RECORD_CFG</code> and <code>STAT_ENTRY</code>). This is separate
    from the dashboard telemetry history on the Traffic page.
  </p>

  {#if actionError && !traffic}
    <InlineError title="Router traffic statistics unavailable" message={actionError.message} />
  {/if}

  {#if traffic}
    <div class="grid gap-[0.65rem] border-t border-border pt-3.5" aria-live="polite">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div class="grid min-w-0 gap-0.5">
          <strong class="text-[0.88rem] font-semibold">Router traffic monitor</strong>
          <span class="text-[0.71rem] text-dim">Checked <RelativeTime iso={traffic.at} /></span>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          {#if traffic.allDevices !== undefined}
            <Badge tone="neutral">All devices: {traffic.allDevices ? 'yes' : 'no'}</Badge>
          {/if}
          {#if traffic.recordInterval}
            <Badge tone="neutral">Interval {traffic.recordInterval}</Badge>
          {/if}
        </div>
      </div>

      {#if !traffic.enabled}
        <div
          class="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-[0.55rem] rounded-[0.8rem] border border-warn/30 bg-warn/5 px-3 py-2.5 text-[0.78rem] leading-normal text-muted"
        >
          <Info size={15} class="mt-0.5 shrink-0 text-warn" />
          <p>
            The router traffic monitor is disabled. Enable it in the router web UI to collect
            per-client statistics.
          </p>
        </div>
      {:else if traffic.devices.length === 0}
        <div
          class="grid justify-items-center rounded-[0.8rem] border border-border px-3 py-2.5 text-center text-[0.77rem] leading-[1.45] text-dim"
        >
          <p>The router returned no traffic statistics entries.</p>
        </div>
      {:else}
        <div class="overflow-x-auto rounded-[0.8rem] border border-border bg-surface-soft/45">
          <table class="w-full min-w-[640px] border-collapse text-[0.78rem]">
            <thead>
              <tr>
                <th class="whitespace-nowrap border-b border-border px-2.5 py-2 text-left text-[0.64rem] font-bold uppercase tracking-[0.07em] text-dim">Connection</th>
                <th class="whitespace-nowrap border-b border-border px-2.5 py-2 text-left text-[0.64rem] font-bold uppercase tracking-[0.07em] text-dim">Device</th>
                <th class="whitespace-nowrap border-b border-border px-2.5 py-2 text-left text-[0.64rem] font-bold uppercase tracking-[0.07em] text-dim">MAC</th>
                <th class="whitespace-nowrap border-b border-border px-2.5 py-2 text-left text-[0.64rem] font-bold uppercase tracking-[0.07em] text-dim">Real-time</th>
                <th class="whitespace-nowrap border-b border-border px-2.5 py-2 text-left text-[0.64rem] font-bold uppercase tracking-[0.07em] text-dim">Total usage</th>
              </tr>
            </thead>
            <tbody>
              {#each traffic.devices as device, index (device.mac || `${device.hostName}-${index}`)}
                <tr class="[&:last-child>td]:border-b-0">
                  <td class="whitespace-nowrap border-b border-border/55 px-2.5 py-2 align-middle text-fg">
                    {device.connection}
                  </td>
                  <td class="break-anywhere border-b border-border/55 px-2.5 py-2 align-middle text-fg">
                    {device.hostName}
                  </td>
                  <td class="whitespace-nowrap border-b border-border/55 px-2.5 py-2 align-middle font-mono text-[0.72rem] text-dim">
                    {device.mac || '—'}
                  </td>
                  <td class="whitespace-nowrap border-b border-border/55 px-2.5 py-2 align-middle font-mono tabular-nums">
                    <span class="block">{formatBytes(device.txSpeedBps)}/s ↑</span>
                    <span class="block">{formatBytes(device.rxSpeedBps)}/s ↓</span>
                  </td>
                  <td class="whitespace-nowrap border-b border-border/55 px-2.5 py-2 align-middle font-mono tabular-nums text-fg">
                    {formatBytes(device.totalBytes)}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </div>
  {:else}
    <div
      class="mt-1.5 grid justify-items-center gap-[0.45rem] rounded-[0.8rem] border border-dashed border-border px-3.5 py-4 text-center text-[0.77rem] leading-[1.45] text-dim"
    >
      <Terminal size={18} class="opacity-70" />
      <p>No router traffic statistics loaded yet.</p>
    </div>
  {/if}

  <div
    class="mt-3.5 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-[0.55rem] rounded-[0.8rem] border border-brand/25 bg-brand/5 px-3 py-2.5 text-[0.78rem] leading-normal text-muted [&_code]:rounded-md [&_code]:border [&_code]:border-border [&_code]:bg-black/55 [&_code]:px-1 [&_code]:py-px [&_code]:font-mono [&_code]:text-[0.82em]"
  >
    <Info size={15} class="mt-0.5 shrink-0 text-brand" />
    <p>
      The router's traffic history chart (<code>RECORD_ENTRY</code> / <code>HOUR</code>) is not
      included here; long-term usage history is kept by the dashboard on the Traffic page. Demo
      mode shows synthetic router statistics labeled Simulated.
    </p>
  </div>
</GlassPanel>
