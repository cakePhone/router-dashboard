<script lang="ts">
  import { onDestroy } from 'svelte';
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
  import { pushToast } from '../../toasts.svelte';
  import type {
    RouterDiagnosticResult,
    RouterDiagnosticStep,
    RouterPanelActionData,
  } from './types';
  import type { ApiError } from '../../types';

  let {
    mode,
    form,
  }: {
    mode: string;
    form: RouterPanelActionData | null;
  } = $props();

  const MAX_POLLS = 60;
  const POLL_INTERVAL_MS = 1500;

  let result = $state<RouterDiagnosticResult | null>(null);
  let actionError = $state<ApiError | null>(null);
  let startLoading = $state(false);
  let pollLoading = $state(false);
  let autoPoll = $state(true);
  let pollCount = $state(0);
  let pollForm = $state<HTMLFormElement | undefined>(undefined);
  let handledForm: RouterPanelActionData | null = null;
  let pollTimer: ReturnType<typeof setTimeout> | undefined;

  function clearPollTimer() {
    if (pollTimer !== undefined) {
      clearTimeout(pollTimer);
      pollTimer = undefined;
    }
  }

  function schedulePoll() {
    clearPollTimer();
    if (!autoPoll || pollCount >= MAX_POLLS) return;
    pollTimer = setTimeout(() => {
      pollTimer = undefined;
      if (!autoPoll || pollLoading || result?.status !== 'running') return;
      pollForm?.requestSubmit();
    }, POLL_INTERVAL_MS);
  }

  function mergeSteps(
    previous: RouterDiagnosticResult,
    incoming: RouterDiagnosticResult,
  ): RouterDiagnosticResult {
    const steps: RouterDiagnosticStep[] = previous.steps.map(
      (step) => incoming.steps.find((item) => item.id === step.id) ?? step,
    );
    for (const step of incoming.steps) {
      if (!steps.some((item) => item.id === step.id)) steps.push(step);
    }
    return { ...incoming, steps };
  }

  const enhanceStart = enhanceAttachment(() => {
    clearPollTimer();
    startLoading = true;
    actionError = null;
    return async ({ update }) => {
      try {
        await update({ reset: false });
      } finally {
        startLoading = false;
      }
    };
  });

  const enhancePoll = enhanceAttachment(() => {
    pollLoading = true;
    return async ({ update }) => {
      try {
        await update({ reset: false });
      } finally {
        pollLoading = false;
      }
    };
  });

  $effect(() => {
    const action = form as RouterPanelActionData | null;
    if (!action || action === handledForm) return;
    handledForm = action;
    if (action.action !== 'routerDiagnostic' && action.action !== 'routerDiagnosticPoll') return;

    if (action.success) pushToast('success', action.success);
    if (action.error) {
      pushToast('error', action.error.message, action.error.hint);
      if (!action.result) actionError = action.error;
    }
    if (!action.error) actionError = null;

    if (!action.result) return;
    if (action.action === 'routerDiagnostic') {
      clearPollTimer();
      pollCount = 0;
      autoPoll = true;
      result = action.result as RouterDiagnosticResult;
      if (result.status === 'running') schedulePoll();
      return;
    }

    pollCount += 1;
    const incoming = action.result as RouterDiagnosticResult;
    result = result ? mergeSteps(result, incoming) : incoming;
    if (result.status === 'running') {
      if (pollCount >= MAX_POLLS) autoPoll = false;
      if (autoPoll) schedulePoll();
    } else {
      clearPollTimer();
    }
  });

  onDestroy(clearPollTimer);

  function pausePolling() {
    autoPoll = false;
    clearPollTimer();
  }

  function resumePolling() {
    if (result?.status !== 'running') return;
    if (pollCount >= MAX_POLLS) pollCount = 0;
    autoPoll = true;
    schedulePoll();
  }

  function statusTone(
    status: RouterDiagnosticResult['status'],
  ): 'success' | 'danger' | 'warn' | 'neutral' {
    if (status === 'pass') return 'success';
    if (status === 'fail' || status === 'error') return 'danger';
    if (status === 'running') return 'warn';
    return 'neutral';
  }

  function statusLabel(status: RouterDiagnosticResult['status']): string {
    if (status === 'pass') return 'Passed';
    if (status === 'fail') return 'Failed';
    if (status === 'running') return 'Running';
    if (status === 'error') return 'Error';
    return 'Not run';
  }

  function stepTone(
    status: RouterDiagnosticStep['status'],
  ): 'success' | 'danger' | 'warn' | 'neutral' {
    if (status === 'pass') return 'success';
    if (status === 'fail') return 'danger';
    if (status === 'running') return 'warn';
    return 'neutral';
  }

  function stepLabel(status: RouterDiagnosticStep['status']): string {
    if (status === 'pass') return 'Pass';
    if (status === 'fail') return 'Fail';
    if (status === 'running') return 'Running';
    return 'Skipped';
  }
</script>

<GlassPanel padding="lg">
  <PanelHeader eyebrow="Router-side · runs on router" title="Router internet diagnostic">
    {#snippet actions()}
      {#if result?.simulated}
        <Badge tone="violet" dot>Simulated</Badge>
      {/if}
      {#if result}
        <Badge tone={statusTone(result.status)} dot>{statusLabel(result.status)}</Badge>
      {/if}
      <form method="POST" action="?/routerDiagnostic" {@attach enhanceStart}>
        <Button
          variant="primary"
          type="submit"
          loading={startLoading}
          disabled={mode === 'unconfigured'}
        >
          {#if !startLoading}<RouterIcon size={16} />{/if}
          Run router diagnostic
        </Button>
      </form>
    {/snippet}
  </PanelHeader>

  <p
    class="mb-3.5 text-[0.82rem] leading-normal text-muted [&_code]:rounded-md [&_code]:border [&_code]:border-border [&_code]:bg-black/55 [&_code]:px-1 [&_code]:py-px [&_code]:font-mono [&_code]:text-[0.82em]"
  >
    Runs the router's own Internet connection test on the router itself: SIM/link check, WAN
    connection check, then the NCSI check driven by <code>DIAG_TOOL</code> and
    <code>ACT_DIAG_STARTDIAG</code>. The host-side connectivity and ping/traceroute/DNS tools below
    execute on the dashboard server instead.
  </p>

  {#if actionError && !result}
    <InlineError title="Router diagnostic unavailable" message={actionError.message} />
  {/if}

  {#if result}
    <div class="grid gap-[0.65rem] border-t border-border pt-3.5" aria-live="polite">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div class="grid min-w-0 gap-0.5">
          <strong class="text-[0.88rem] font-semibold">Router-reported result</strong>
          <span class="text-[0.71rem] text-dim">Checked <RelativeTime iso={result.at} /></span>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          {#if result.simulated}<Badge tone="violet" dot>Simulated</Badge>{/if}
          <Badge tone={statusTone(result.status)} dot>{statusLabel(result.status)}</Badge>
        </div>
      </div>

      {#if !result.available && result.error}
        <InlineError title="Router diagnostic unavailable" message={result.error} />
      {:else}
        <p class="break-anywhere text-[0.8rem] leading-normal text-muted">{result.message}</p>
      {/if}

      {#if result.status === 'running'}
        <div
          class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-[0.8rem] border border-warn/30 bg-warn/5 px-3 py-2.5"
        >
          <span class="text-[0.76rem] leading-[1.45] text-muted">
            {#if pollCount >= MAX_POLLS}
              Polling paused after {MAX_POLLS} checks. Check the status manually or resume.
            {:else if autoPoll}
              Polling the router every {POLL_INTERVAL_MS / 1000}s ({pollCount}/{MAX_POLLS})…
            {:else}
              Polling paused at check {pollCount}/{MAX_POLLS}.
            {/if}
          </span>
          <div class="flex flex-wrap items-center gap-[0.4rem]">
            <form
              bind:this={pollForm}
              method="POST"
              action="?/routerDiagnosticPoll"
              {@attach enhancePoll}
            >
              <input
                type="hidden"
                name="lte"
                value={result.steps.some((step) => step.id === 'lte-sim') ? '1' : '0'}
              />
              <Button variant="soft" size="sm" type="submit" loading={pollLoading}>
                Check status now
              </Button>
            </form>
            {#if autoPoll}
              <Button variant="ghost" size="sm" onclick={pausePolling}>Pause polling</Button>
            {:else}
              <Button variant="ghost" size="sm" onclick={resumePolling}>Resume polling</Button>
            {/if}
          </div>
        </div>
      {/if}

      {#if result.steps.length > 0}
        <ol class="m-0 grid list-none gap-2 p-0">
          {#each result.steps as step (step.id)}
            <li
              class={[
                'grid grid-cols-[auto_minmax(0,1fr)] gap-[0.7rem] rounded-[0.8rem] border px-3 py-2.5',
                step.status === 'pass' && 'border-success/25 bg-surface-soft/55',
                step.status === 'fail' && 'border-danger/30 bg-danger/5',
                step.status === 'running' && 'border-warn/30 bg-warn/5',
                step.status === 'skipped' && 'border-border bg-surface-soft/55',
              ].join(' ')}
            >
              <span
                class={[
                  'mt-1 size-[9px] rounded-full',
                  step.status === 'pass' &&
                    'bg-success shadow-[0_0_0_3px_color-mix(in_oklch,var(--success)_16%,transparent)]',
                  step.status === 'fail' &&
                    'bg-danger shadow-[0_0_0_3px_color-mix(in_oklch,var(--danger)_18%,transparent)]',
                  step.status === 'running' &&
                    'bg-warn shadow-[0_0_0_3px_color-mix(in_oklch,var(--warn)_18%,transparent)]',
                  step.status === 'skipped' &&
                    'bg-dim shadow-[0_0_0_3px_color-mix(in_oklch,var(--text-dim)_16%,transparent)]',
                ].join(' ')}
                aria-hidden="true"
              ></span>
              <div class="grid min-w-0 gap-[0.15rem]">
                <div class="flex flex-wrap items-center gap-x-[0.55rem] gap-y-[0.3rem]">
                  <strong class="text-[0.86rem]">{step.label}</strong>
                  {#if step.code}
                    <span class="font-mono text-[0.7rem] text-dim">code {step.code}</span>
                  {/if}
                  <Badge tone={stepTone(step.status)} dot>{stepLabel(step.status)}</Badge>
                </div>
                <p class="break-anywhere text-[0.79rem] leading-[1.45] text-muted">{step.detail}</p>
              </div>
            </li>
          {/each}
        </ol>
      {/if}
    </div>
  {:else}
    <div
      class="mt-1.5 grid justify-items-center gap-[0.45rem] rounded-[0.8rem] border border-dashed border-border px-3.5 py-4 text-center text-[0.77rem] leading-[1.45] text-dim"
    >
      <Terminal size={18} class="opacity-70" />
      <p>No router-side diagnostic run yet.</p>
    </div>
  {/if}

  <div
    class="mt-3.5 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-[0.55rem] rounded-[0.8rem] border border-brand/25 bg-brand/5 px-3 py-2.5 text-[0.78rem] leading-normal text-muted"
  >
    <Info size={15} class="mt-0.5 shrink-0 text-brand" />
    <p>
      The router web UI exposes this fixed Internet status test only. It does not expose
      target-based ping, traceroute or DNS lookup inputs; those remain host-side tools below. Demo
      mode returns synthetic router results labeled Simulated.
    </p>
  </div>
</GlassPanel>
