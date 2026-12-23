<script lang="ts">
  import { enhanceAttachment } from '../../lib/attachments';
  import Activity from 'lucide-svelte/icons/activity';
  import CircleAlert from 'lucide-svelte/icons/circle-alert';
  import Info from 'lucide-svelte/icons/info';
  import Network from 'lucide-svelte/icons/network';
  import RefreshCw from 'lucide-svelte/icons/refresh-cw';
  import Route from 'lucide-svelte/icons/route';
  import Server from 'lucide-svelte/icons/server';
  import ShieldCheck from 'lucide-svelte/icons/shield-check';
  import Terminal from 'lucide-svelte/icons/terminal';
  import Badge from '../../lib/components/Badge.svelte';
  import Banner from '../../lib/components/Banner.svelte';
  import Button from '../../lib/components/Button.svelte';
  import GlassPanel from '../../lib/components/GlassPanel.svelte';
  import PageHeader from '../../lib/components/PageHeader.svelte';
  import Field from '../../lib/components/ui/Field.svelte';
  import Input from '../../lib/components/ui/Input.svelte';
  import Note from '../../lib/components/ui/Note.svelte';
  import PageFootnote from '../../lib/components/ui/PageFootnote.svelte';
  import PanelHeader from '../../lib/components/ui/PanelHeader.svelte';
  import Select from '../../lib/components/ui/Select.svelte';
  import RelativeTime from '../../lib/components/RelativeTime.svelte';
  import RouterDiagnosticPanel from '../../lib/components/diagnostics/RouterDiagnosticPanel.svelte';
  import RouterTrafficPanel from '../../lib/components/diagnostics/RouterTrafficPanel.svelte';
  import type {
    RouterDiagnosticResult,
    RouterPanelActionData,
    RouterTrafficStats,
  } from '../../lib/components/diagnostics/types';
  import { pushToast } from '../../lib/toasts.svelte';
  import type {
    ApiError,
    ConnectivityReport,
    DiagnosticStep,
    DnsLookupResult,
    PingResult,
    TracerouteHop,
    TracerouteResult,
  } from '../../lib/types';
  import type { PageProps } from './$types';
  import { createRefresher } from '../../lib/refresh.svelte';

  let { data, form }: PageProps = $props();

  type ActionData = {
    success?: string;
    error?: ApiError;
    action?: string;
    result?:
      | ConnectivityReport
      | PingResult
      | TracerouteResult
      | DnsLookupResult
      | RouterDiagnosticResult
      | RouterTrafficStats;
    traffic?: RouterTrafficStats;
  };
  type LayerStatus = 'ok' | 'fail' | 'unavailable' | 'idle';

  const recordTypes = ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'SRV'];

  const refresher = createRefresher();
  const refreshing = $derived(refresher.refreshing);
  let connectivityLoading = $state(false);
  let pingLoading = $state(false);
  let traceLoading = $state(false);
  let dnsLoading = $state(false);
  let handledForm: ActionData | null = null;

  let connectivity = $state<ConnectivityReport | null>(null);
  let pingResult = $state<PingResult | null>(null);
  let traceResult = $state<TracerouteResult | null>(null);
  let dnsResult = $state<DnsLookupResult | null>(null);

  const enhanceConnectivity = enhanceAttachment(() => {
    connectivityLoading = true;
    return async ({ update }) => {
      try {
        await update({ reset: false });
      } finally {
        connectivityLoading = false;
      }
    };
  });

  const enhancePing = enhanceAttachment(() => {
    pingLoading = true;
    return async ({ update }) => {
      try {
        await update({ reset: false });
      } finally {
        pingLoading = false;
      }
    };
  });

  const enhanceTraceroute = enhanceAttachment(() => {
    traceLoading = true;
    return async ({ update }) => {
      try {
        await update({ reset: false });
      } finally {
        traceLoading = false;
      }
    };
  });

  const enhanceDns = enhanceAttachment(() => {
    dnsLoading = true;
    return async ({ update }) => {
      try {
        await update({ reset: false });
      } finally {
        dnsLoading = false;
      }
    };
  });

  const mode = $derived(data.mode);
  const simulated = $derived(mode === 'mock');
  const routerForm = $derived(form as RouterPanelActionData | null);

  const report = $derived(connectivity);

  const layerDefs: ReadonlyArray<{
    id: DiagnosticStep['id'];
    name: string;
    scope: string;
    fallback: string;
  }> = [
    {
      id: 'router',
      name: 'Router',
      scope: 'Router reachability · TCP to management address',
      fallback:
        'TCP reachability of the router management address. No login is attempted.',
    },
    {
      id: 'gateway',
      name: 'Gateway',
      scope: 'Gateway reachability · ICMP to WAN gateway',
      fallback: 'ICMP reachability of the carrier gateway reported by the router.',
    },
    {
      id: 'dns',
      name: 'DNS',
      scope: 'DNS resolution · router resolvers',
      fallback: 'Resolves example.com through the DNS resolvers reported by the router.',
    },
    {
      id: 'internet',
      name: 'Internet',
      scope: 'Internet egress · outbound connectivity',
      fallback:
        'Checks outbound internet connectivity independently of inbound WAN reachability.',
    },
  ];

  const layerSteps = $derived.by(() =>
    layerDefs.map((def) => {
      const step = report?.steps.find((item) => item.id === def.id) ?? null;
      const status: LayerStatus = step?.status ?? 'idle';
      return {
        id: def.id,
        name: def.name,
        scope: def.scope,
        status,
        latencyMs: step?.latencyMs,
        detail: step?.detail ?? def.fallback,
      };
    }),
  );

  const reportState = $derived.by(
    (): { label: string; tone: 'success' | 'warn' | 'danger' | 'neutral' } => {
      if (!report) return { label: 'Not run', tone: 'neutral' };
      const failed = report.steps.filter((step) => step.status === 'fail').length;
      const unavailable = report.steps.filter((step) => step.status === 'unavailable').length;
      if (failed > 0) return { label: `${failed} failed`, tone: 'danger' };
      if (unavailable > 0) return { label: `${unavailable} unavailable`, tone: 'warn' };
      if (report.internetReachable) return { label: 'All layers OK', tone: 'success' };
      return { label: 'Degraded', tone: 'warn' };
    },
  );

  const reportSummary = $derived.by(() => {
    if (!report) {
      return 'No connectivity check has run yet. Run all four layers to see where connectivity stops.';
    }
    const ok = report.steps.filter((step) => step.status === 'ok').length;
    const failed = report.steps.filter((step) => step.status === 'fail').length;
    const unavailable = report.steps.filter((step) => step.status === 'unavailable').length;
    if (failed === 0 && unavailable === 0) {
      return `All four layers responded (${ok}/4 OK).`;
    }
    const parts = [`${ok}/4 layers OK`];
    if (failed > 0) parts.push(`${failed} failed`);
    if (unavailable > 0) parts.push(`${unavailable} unavailable`);
    return `Connectivity check finished: ${parts.join(', ')}.`;
  });

  function formatMs(value: number | null | undefined): string {
    return value !== null && value !== undefined && Number.isFinite(value)
      ? `${value.toFixed(1)} ms`
      : '—';
  }

  function statusLabel(status: LayerStatus): string {
    if (status === 'ok') return 'OK';
    if (status === 'fail') return 'Failed';
    if (status === 'unavailable') return 'Unavailable';
    return 'Not run';
  }

  function statusTone(status: LayerStatus): 'success' | 'danger' | 'warn' | 'neutral' {
    if (status === 'ok') return 'success';
    if (status === 'fail') return 'danger';
    if (status === 'unavailable') return 'warn';
    return 'neutral';
  }

  function orderedHops(hops: TracerouteHop[]): TracerouteHop[] {
    return [...hops].sort((a, b) => a.hop - b.hop);
  }

  $effect(() => {
    const action = form as ActionData | null;
    if (!action || action === handledForm) return;
    handledForm = action;
    if (
      action.action === 'routerDiagnostic' ||
      action.action === 'routerDiagnosticPoll' ||
      action.action === 'routerTraffic'
    ) {
      return;
    }
    if (action.success) pushToast('success', action.success);
    if (action.error) pushToast('error', action.error.message, action.error.hint);
    if (action.action === 'connectivity' && action.result) {
      connectivity = action.result as ConnectivityReport;
    } else if (action.action === 'ping' && action.result) {
      pingResult = action.result as PingResult;
    } else if (action.action === 'traceroute' && action.result) {
      traceResult = action.result as TracerouteResult;
    } else if (action.action === 'dns' && action.result) {
      dnsResult = action.result as DnsLookupResult;
    }
  });

  const refresh = refresher.refresh;
</script>

<svelte:head>
  <title>Diagnostics · Router Dashboard</title>
</svelte:head>

<PageHeader
  eyebrow="Diagnostics"
  title="Diagnostics"
  description="Layered connectivity checks, host-side ping/traceroute/DNS tools and router-side diagnostics and traffic statistics."
>
  {#snippet meta()}
    {#if mode === 'mock'}
      <Badge tone="violet" dot>Demo data</Badge>
    {:else if mode !== 'live'}
      <Badge tone="warn" dot>Not configured</Badge>
    {/if}
  {/snippet}

  {#snippet actions()}
    <Button variant="ghost" onclick={refresh} loading={refreshing} class="max-sm:hidden">
      {#if !refreshing}<RefreshCw size={16} />{/if}
      Refresh
    </Button>
  {/snippet}
</PageHeader>

{#if simulated}
  <Banner tone="info">
    <strong>Demo mode.</strong>
    <span>
      Connectivity, ping, traceroute, DNS, router-side diagnostic and router traffic statistics are
      simulated and labeled Simulated in demo mode.
    </span>
  </Banner>
{:else if mode === 'unconfigured'}
  <Banner tone="warn">
    <strong>Router not configured.</strong>
    <span>
      Router-dependent connectivity layers are unavailable until the router is configured.
    </span>
  </Banner>
{/if}

<div class="grid gap-4">
  <GlassPanel padding="lg">
    <PanelHeader eyebrow="Connectivity" title="Layered connectivity check">
      {#snippet actions()}
        <div class="flex flex-wrap items-center gap-2">
          {#if report?.simulated}<Badge tone="violet" dot>Simulated</Badge>{/if}
          <Badge tone={reportState.tone} dot>{reportState.label}</Badge>
          <form method="POST" action="?/connectivity" {@attach enhanceConnectivity}>
            <Button variant="primary" type="submit" loading={connectivityLoading}>
              {#if !connectivityLoading}<Network size={16} />{/if}
              Run connectivity checks
            </Button>
          </form>
        </div>
      {/snippet}
    </PanelHeader>

    <p class="mb-3.5 text-[0.82rem] text-muted">
      Each layer is tested independently: router management reachability, carrier gateway, DNS
      resolution and internet egress.
    </p>

    <ol class="m-0 grid list-none gap-2 p-0">
      {#each layerSteps as layer (layer.id)}
        <li
          class={[
            'grid grid-cols-[auto_minmax(0,1fr)] gap-[0.7rem] rounded-[0.8rem] border px-3.5 py-3',
            layer.status === 'ok' && 'border-success/25 bg-surface-soft/55',
            layer.status === 'fail' && 'border-danger/30 bg-danger/5',
            layer.status === 'unavailable' && 'border-warn/30 bg-warn/5',
            layer.status === 'idle' && 'border-border bg-surface-soft/55',
          ].join(' ')}
        >
          <span
            class={[
              'mt-1 size-[9px] rounded-full',
              layer.status === 'ok' &&
                'bg-success shadow-[0_0_0_3px_color-mix(in_oklch,var(--success)_16%,transparent)]',
              layer.status === 'fail' &&
                'bg-danger shadow-[0_0_0_3px_color-mix(in_oklch,var(--danger)_18%,transparent)]',
              layer.status === 'unavailable' &&
                'bg-warn shadow-[0_0_0_3px_color-mix(in_oklch,var(--warn)_18%,transparent)]',
              layer.status === 'idle' &&
                'bg-dim shadow-[0_0_0_3px_color-mix(in_oklch,var(--text-dim)_16%,transparent)]',
            ].join(' ')}
            aria-hidden="true"
          ></span>
          <div class="grid min-w-0 gap-[0.15rem]">
            <div class="flex flex-wrap items-center gap-x-[0.55rem] gap-y-[0.3rem]">
              <strong class="text-[0.9rem]">{layer.name}</strong>
              <span class="text-[0.7rem] text-dim">{layer.scope}</span>
              <span class="ml-auto whitespace-nowrap font-mono text-[0.74rem] tabular-nums text-muted">
                {formatMs(layer.latencyMs)}
              </span>
              <Badge tone={statusTone(layer.status)} dot>{statusLabel(layer.status)}</Badge>
            </div>
            <p class="break-anywhere text-[0.79rem] leading-[1.45] text-muted">{layer.detail}</p>
          </div>
        </li>
      {/each}
    </ol>

    <div class="mt-3.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[0.82rem] text-muted">
      <p>{reportSummary}</p>
      {#if report}
        <div class="flex flex-wrap items-center gap-x-2.5 gap-y-[0.45rem] text-[0.74rem]">
          <span class="text-dim">Checked <RelativeTime iso={report.at} /></span>
          {#if report.wanAddress}
            <span class="text-dim">WAN <span class="font-mono">{report.wanAddress}</span></span>
          {/if}
          {#if report.cgnat}
            <Badge tone="warn" dot>CGNAT WAN</Badge>
          {:else if report.privateWan}
            <Badge tone="warn" dot>Private WAN</Badge>
          {:else if report.wanAddress}
            <Badge tone="success" dot>Public WAN</Badge>
          {/if}
        </div>
      {/if}
    </div>

    <div
      class="mt-3.5 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-[0.55rem] rounded-[0.8rem] border border-brand/25 bg-brand/5 px-3 py-2.5 text-[0.78rem] leading-normal text-muted"
    >
      <Info size={15} class="mt-0.5 shrink-0 text-brand" />
      <p>
        {#if report}
          {report.note}
        {:else}
          Router reachability tests the router management port, gateway tests the carrier's first
          hop, DNS queries the router-reported resolvers, and internet tests outbound connectivity.
          Behind CGNAT or a private WAN address, inbound reachability is not expected — each layer
          can still succeed independently.
        {/if}
      </p>
    </div>

    {#if report}
      <Note class="mt-3 border-t border-border pt-2.5">
        Layers are independent: router and gateway checks use router-reported status, DNS uses the
        router's reported resolvers, and internet egress is tested separately. Behind CGNAT or a
        private WAN address the internet step can pass even though no inbound path exists.
      </Note>
    {/if}
  </GlassPanel>

  <RouterDiagnosticPanel mode={mode} form={routerForm} />

  <RouterTrafficPanel mode={mode} form={routerForm} initialTraffic={data.mockRouterTraffic ?? null} />

  <div class="grid gap-3.5">
    <div class="grid gap-1">
      <span class="font-mono text-[0.68rem] font-bold uppercase tracking-[0.12em] text-brand">Host-side · runs on dashboard server</span>
      <h2 class="text-[1.1rem]">Host diagnostic tools</h2>
      <p class="max-w-[70ch] text-[0.82rem] leading-normal text-muted">
        Ping, traceroute and DNS lookups execute on the server hosting this dashboard, not on the
        router and not in the browser.
      </p>
    </div>
    <div class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,310px),1fr))] items-stretch gap-4">
      <GlassPanel padding="lg">
        <PanelHeader eyebrow="Diagnostic tool" title="Ping">
          {#snippet icon()}<Activity size={18} />{/snippet}
        </PanelHeader>

        <form method="POST" action="?/ping" class="grid gap-3" {@attach enhancePing}>
          <div class="grid grid-cols-[minmax(0,1fr)_5.5rem] items-end gap-2.5 max-[520px]:grid-cols-1">
            <Field label="Target">
              <Input
                class="font-mono"
                name="target"
                type="text"
                value="1.1.1.1"
                placeholder="example.com or IP"
                autocomplete="off"
                autocapitalize="off"
                spellcheck="false"
                required
              />
            </Field>
            <Field label="Count">
              <Input
                class="font-mono"
                name="count"
                type="number"
                min="1"
                max="10"
                step="1"
                value="4"
              />
            </Field>
          </div>
          <Button variant="soft" type="submit" loading={pingLoading} class="w-full">
            {#if !pingLoading}<Activity size={16} />{/if}
            Run ping
          </Button>
        </form>

        {#if pingResult}
          <div class="mt-4 grid gap-[0.65rem] border-t border-border pt-3.5" aria-live="polite">
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div class="grid min-w-0 gap-0.5">
                <strong class="break-anywhere font-mono text-[0.86rem] font-medium">{pingResult.target}</strong>
                <span class="text-[0.71rem] text-dim">Checked <RelativeTime iso={pingResult.at} /></span>
              </div>
              <div class="flex flex-wrap items-center justify-end gap-2">
                {#if pingResult.simulated}<Badge tone="violet" dot>Simulated</Badge>{/if}
                {#if !pingResult.available}
                  <Badge tone="danger" dot>Unavailable</Badge>
                {:else if (pingResult.packetLossPercent ?? 0) > 0}
                  <Badge tone="warn" dot>Packet loss</Badge>
                {:else}
                  <Badge tone="success" dot>Replied</Badge>
                {/if}
              </div>
            </div>

            {#if !pingResult.available}
              <div
                class="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2.5 rounded-[0.8rem] border border-danger/30 bg-danger/[0.07] px-3.5 py-2.5 text-[0.79rem] leading-[1.45] text-muted"
              >
                <CircleAlert size={16} class="mt-0.5 shrink-0 text-danger" />
                <div>
                  <strong class="mb-0.5 block font-semibold text-fg">Ping unavailable</strong>
                  <p class="break-anywhere">{pingResult.error ?? 'The ping check could not run.'}</p>
                </div>
              </div>
            {:else}
              <dl class="m-0 grid grid-cols-2 gap-x-[0.7rem] gap-y-[0.55rem]">
                <div class="grid min-w-0 gap-0.5 rounded-[0.7rem] border border-border bg-surface-soft/55 px-2.5 py-2.5">
                  <dt class="text-[0.63rem] uppercase tracking-[0.07em] text-dim">Packet loss</dt>
                  <dd class="m-0 break-anywhere font-mono text-[0.84rem] tabular-nums">
                    {pingResult.packetLossPercent !== undefined
                      ? `${pingResult.packetLossPercent}%`
                      : '—'}
                  </dd>
                </div>
                <div class="grid min-w-0 gap-0.5 rounded-[0.7rem] border border-border bg-surface-soft/55 px-2.5 py-2.5">
                  <dt class="text-[0.63rem] uppercase tracking-[0.07em] text-dim">Avg latency</dt>
                  <dd class="m-0 break-anywhere font-mono text-[0.84rem] tabular-nums">
                    {formatMs(pingResult.avgMs)}
                  </dd>
                </div>
                <div class="grid min-w-0 gap-0.5 rounded-[0.7rem] border border-border bg-surface-soft/55 px-2.5 py-2.5">
                  <dt class="text-[0.63rem] uppercase tracking-[0.07em] text-dim">Min / Max</dt>
                  <dd class="m-0 break-anywhere font-mono text-[0.84rem] tabular-nums">
                    {pingResult.minMs !== undefined || pingResult.maxMs !== undefined
                      ? `${pingResult.minMs !== undefined ? pingResult.minMs.toFixed(1) : '—'} / ${pingResult.maxMs !== undefined ? pingResult.maxMs.toFixed(1) : '—'} ms`
                      : '—'}
                  </dd>
                </div>
                <div class="grid min-w-0 gap-0.5 rounded-[0.7rem] border border-border bg-surface-soft/55 px-2.5 py-2.5">
                  <dt class="text-[0.63rem] uppercase tracking-[0.07em] text-dim">Received</dt>
                  <dd class="m-0 break-anywhere font-mono text-[0.84rem] tabular-nums">
                    {pingResult.received ?? 0} / {pingResult.transmitted ?? 0}
                  </dd>
                </div>
              </dl>
            {/if}
          </div>
        {:else}
          <div
            class="mt-4 grid justify-items-center gap-[0.45rem] rounded-[0.8rem] border border-dashed border-border px-3.5 py-4 text-center text-[0.77rem] leading-[1.45] text-dim"
          >
            <Terminal size={18} class="opacity-70" />
            <p>No ping run yet.</p>
          </div>
        {/if}
      </GlassPanel>

      <GlassPanel padding="lg">
        <PanelHeader eyebrow="Diagnostic tool" title="Traceroute">
          {#snippet icon()}<Route size={18} />{/snippet}
        </PanelHeader>

        <form method="POST" action="?/traceroute" class="grid gap-3" {@attach enhanceTraceroute}>
          <div class="grid grid-cols-[minmax(0,1fr)_5.5rem] items-end gap-2.5 max-[520px]:grid-cols-1">
            <Field label="Target">
              <Input
                class="font-mono"
                name="target"
                type="text"
                value="1.1.1.1"
                placeholder="example.com or IP"
                autocomplete="off"
                autocapitalize="off"
                spellcheck="false"
                required
              />
            </Field>
            <Field label="Max hops">
              <Input
                class="font-mono"
                name="maxHops"
                type="number"
                min="1"
                max="30"
                step="1"
                value="20"
              />
            </Field>
          </div>
          <Button variant="soft" type="submit" loading={traceLoading} class="w-full">
            {#if !traceLoading}<Route size={16} />{/if}
            Run traceroute
          </Button>
        </form>

        {#if traceResult}
          <div class="mt-4 grid gap-[0.65rem] border-t border-border pt-3.5" aria-live="polite">
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div class="grid min-w-0 gap-0.5">
                <strong class="break-anywhere font-mono text-[0.86rem] font-medium">{traceResult.target}</strong>
                <span class="text-[0.71rem] text-dim">Checked <RelativeTime iso={traceResult.at} /></span>
              </div>
              <div class="flex flex-wrap items-center justify-end gap-2">
                {#if traceResult.simulated}<Badge tone="violet" dot>Simulated</Badge>{/if}
                {#if !traceResult.available}
                  <Badge tone="danger" dot>Unavailable</Badge>
                {:else}
                  <Badge tone="success" dot>
                    {traceResult.hops.length} hop{traceResult.hops.length === 1 ? '' : 's'}
                  </Badge>
                {/if}
              </div>
            </div>

            {#if !traceResult.available}
              <div
                class="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2.5 rounded-[0.8rem] border border-danger/30 bg-danger/[0.07] px-3.5 py-2.5 text-[0.79rem] leading-[1.45] text-muted"
              >
                <CircleAlert size={16} class="mt-0.5 shrink-0 text-danger" />
                <div>
                  <strong class="mb-0.5 block font-semibold text-fg">Traceroute unavailable</strong>
                  <p class="break-anywhere">{traceResult.error ?? 'The traceroute check could not run.'}</p>
                </div>
              </div>
            {:else if traceResult.hops.length === 0}
              <div
                class="mt-1.5 grid justify-items-center rounded-[0.8rem] border border-border px-3 py-2.5 text-center text-[0.77rem] leading-[1.45] text-dim"
              >
                <p>No hops were returned for this target.</p>
              </div>
            {:else}
              <ol class="m-0 grid max-h-[280px] list-none overflow-y-auto rounded-[0.8rem] border border-border bg-surface-soft/45 p-0">
                {#each orderedHops(traceResult.hops) as hop (hop.hop)}
                  <li class="grid grid-cols-[1.8rem_minmax(0,1fr)_auto] items-center gap-2.5 border-b border-border/50 px-2.5 py-2 text-[0.78rem] last:border-b-0">
                    <span class="text-right font-mono text-[0.72rem] text-dim">{hop.hop}</span>
                    <span class="truncate font-mono">{hop.host}</span>
                    <span class="whitespace-nowrap font-mono text-[0.74rem] text-dim">{formatMs(hop.latencyMs)}</span>
                  </li>
                {/each}
              </ol>
            {/if}
          </div>
        {:else}
          <div
            class="mt-4 grid justify-items-center gap-[0.45rem] rounded-[0.8rem] border border-dashed border-border px-3.5 py-4 text-center text-[0.77rem] leading-[1.45] text-dim"
          >
            <Terminal size={18} class="opacity-70" />
            <p>No traceroute run yet.</p>
          </div>
        {/if}
      </GlassPanel>

      <GlassPanel padding="lg">
        <PanelHeader eyebrow="Diagnostic tool" title="DNS lookup">
          {#snippet icon()}<Server size={18} />{/snippet}
        </PanelHeader>

        <form method="POST" action="?/dns" class="grid gap-3" {@attach enhanceDns}>
          <div class="grid grid-cols-[minmax(0,1fr)_5.5rem] items-end gap-2.5 max-[520px]:grid-cols-1">
            <Field label="Hostname">
              <Input
                class="font-mono"
                name="hostname"
                type="text"
                value="example.com"
                placeholder="example.com"
                autocomplete="off"
                autocapitalize="off"
                spellcheck="false"
                required
              />
            </Field>
            <Field label="Type">
              <Select class="font-mono" name="type">
                {#each recordTypes as recordType}
                  <option value={recordType}>{recordType}</option>
                {/each}
              </Select>
            </Field>
          </div>
          <Button variant="soft" type="submit" loading={dnsLoading} class="w-full">
            {#if !dnsLoading}<Server size={16} />{/if}
            Run DNS lookup
          </Button>
        </form>

        {#if dnsResult}
          <div class="mt-4 grid gap-[0.65rem] border-t border-border pt-3.5" aria-live="polite">
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div class="grid min-w-0 gap-0.5">
                <strong class="break-anywhere font-mono text-[0.86rem] font-medium">{dnsResult.hostname}</strong>
                <span class="text-[0.71rem] text-dim">
                  {dnsResult.type} · Checked <RelativeTime iso={dnsResult.at} />{#if dnsResult.available && dnsResult.durationMs !== undefined} · {dnsResult.durationMs} ms{/if}
                </span>
              </div>
              <div class="flex flex-wrap items-center justify-end gap-2">
                {#if dnsResult.simulated}<Badge tone="violet" dot>Simulated</Badge>{/if}
                {#if !dnsResult.available}
                  <Badge tone="danger" dot>Unavailable</Badge>
                {:else}
                  <Badge tone={dnsResult.records.length === 0 ? 'warn' : 'success'} dot>
                    {dnsResult.records.length} record{dnsResult.records.length === 1 ? '' : 's'}
                  </Badge>
                {/if}
              </div>
            </div>

            {#if !dnsResult.available}
              <div
                class="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2.5 rounded-[0.8rem] border border-danger/30 bg-danger/[0.07] px-3.5 py-2.5 text-[0.79rem] leading-[1.45] text-muted"
              >
                <CircleAlert size={16} class="mt-0.5 shrink-0 text-danger" />
                <div>
                  <strong class="mb-0.5 block font-semibold text-fg">DNS lookup failed</strong>
                  <p class="break-anywhere">{dnsResult.error ?? 'The DNS lookup could not complete.'}</p>
                </div>
              </div>
            {:else if dnsResult.records.length === 0}
              <div
                class="mt-1.5 grid justify-items-center rounded-[0.8rem] border border-border px-3 py-2.5 text-center text-[0.77rem] leading-[1.45] text-dim"
              >
                <p>No {dnsResult.type} records returned for {dnsResult.hostname}.</p>
              </div>
            {:else}
              <ul class="m-0 grid max-h-[280px] list-none gap-1.5 overflow-y-auto p-0">
                {#each dnsResult.records as record, index (index)}
                  <li class="break-anywhere rounded-[0.6rem] border border-border bg-surface-soft/55 px-2.5 py-2 font-mono text-[0.78rem]">
                    {record}
                  </li>
                {/each}
              </ul>
            {/if}
          </div>
        {:else}
          <div
            class="mt-4 grid justify-items-center gap-[0.45rem] rounded-[0.8rem] border border-dashed border-border px-3.5 py-4 text-center text-[0.77rem] leading-[1.45] text-dim"
          >
            <Terminal size={18} class="opacity-70" />
            <p>No DNS lookup yet.</p>
          </div>
        {/if}
      </GlassPanel>
    </div>

    <p class="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2 text-[0.76rem] leading-[1.55] text-dim [&_code]:rounded-md [&_code]:border [&_code]:border-border [&_code]:bg-black/55 [&_code]:px-1 [&_code]:py-px [&_code]:font-mono [&_code]:text-[0.82em]">
      <Info size={14} class="mt-0.5 shrink-0" />
      <span>
        Ping and traceroute require the <code>ping</code> and <code>traceroute</code> tools. If a
        tool is missing, the result is reported as unavailable — it is never simulated. Demo mode
        results are synthetic and always labeled Simulated.
      </span>
    </p>
    <Note>
      Interface details are on <a class="text-brand underline underline-offset-2" href="/network">Network</a>, and cellular signal
      history is on <a class="text-brand underline underline-offset-2" href="/cellular">Cellular</a>.
    </Note>
  </div>

  <PageFootnote>
    <ShieldCheck size={14} />
    Router credentials stay private. Simulated demo results are always labeled.
  </PageFootnote>
</div>
