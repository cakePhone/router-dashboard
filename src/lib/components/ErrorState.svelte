<script lang="ts">
  import CircleAlert from 'lucide-svelte/icons/circle-alert';
  import RefreshCw from 'lucide-svelte/icons/refresh-cw';
  import Terminal from 'lucide-svelte/icons/terminal';
  import { buttonVariants } from './ui/button-variants';
  import type { ApiError } from '../types';
  import Badge from './Badge.svelte';
  import Button from './Button.svelte';
  import GlassPanel from './GlassPanel.svelte';

  let { error, onRetry }: { error: ApiError; onRetry?: () => void } = $props();

  const setupError = $derived(error.code === 'auth' || error.code === 'config');
  const steps = [
    ['1', 'Set', 'ROUTER_PASSWORD', "in .env to the router's local admin password."],
    ['2', 'Or set', 'ROUTER_MOCK=1', 'in .env.local to explore the dashboard with demo data.'],
    ['3', 'Run', 'bun run probe', 'to test the router login without printing the password.'],
  ];
</script>

<GlassPanel padding="lg" class="grid max-w-[860px] grid-cols-[auto_minmax(0,1fr)] items-start gap-5">
  <div
    class="grid size-[54px] place-items-center rounded-2xl border border-danger/30 bg-danger/15 text-danger"
  >
    <CircleAlert size={28} />
  </div>
  <div class="grid gap-3">
    <div class="flex flex-wrap items-center gap-2">
      <Badge tone="danger">Router unavailable</Badge>
      <span class="font-mono text-[0.72rem] text-dim">
        {error.code}{error.ret ? ` / ${error.ret}` : ''}
      </span>
    </div>
    <h2 class="text-xl font-medium">{error.message}</h2>
    {#if error.hint}<p class="max-w-[68ch] text-muted">{error.hint}</p>{/if}

    {#if setupError}
      <div class="grid gap-2">
        {#each steps as [number, lead, code, tail] (number)}
          <div
            class="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2.5 rounded-xl border border-border bg-white/3 px-3 py-2.5"
          >
            <span
              class="grid size-[22px] place-items-center rounded-full bg-brand/15 text-[0.7rem] font-bold text-brand"
            >
              {number}
            </span>
            <p class="text-[0.86rem] text-muted">
              {lead} <code class="rounded bg-white/8 px-1.5 py-0.5 font-mono text-[0.78rem]">{code}</code>
              {tail}
            </p>
          </div>
        {/each}
      </div>
    {/if}

    <div class="flex flex-wrap items-center gap-2">
      {#if onRetry}
        <Button variant="primary" onclick={onRetry}>
          <RefreshCw size={16} />
          Try again
        </Button>
      {/if}
      <a class={buttonVariants('ghost')} href="/settings">
        <Terminal size={16} />
        Diagnostics
      </a>
    </div>
  </div>
</GlassPanel>
