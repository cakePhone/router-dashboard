<script lang="ts">
  import RefreshCw from 'lucide-svelte/icons/refresh-cw';
  import RouterIcon from 'lucide-svelte/icons/router';
  import type { RouterMode } from '../types';
  import Badge from './Badge.svelte';
  import Button from './Button.svelte';
  import { createRefresher } from '../refresh.svelte';

  let { section, mode }: { section: string; mode: RouterMode } = $props();
  const modeLabel = $derived(mode === 'mock' ? 'Demo data' : 'Setup needed');
  const modeTone = $derived(mode === 'mock' ? 'violet' : 'warn');
  const refresher = createRefresher();
  const refreshing = $derived(refresher.refreshing);

  const refresh = refresher.refresh;
</script>

<header class="glass glass-strong sticky top-3 z-20 mx-4 mt-3 rounded-lg max-[980px]:top-2 max-[980px]:mx-2 max-[980px]:mt-2">
  <div class="flex items-center justify-between gap-2 py-2 pr-2.5 pl-4 max-[980px]:gap-2 max-[980px]:py-1 max-[980px]:pl-3 max-[980px]:pr-1.5">
    <div class="flex min-w-0 flex-1 items-center gap-2.5">
      <a
        class="hidden size-[30px] place-items-center rounded border border-border bg-fg text-black max-[980px]:grid"
        href="/"
        aria-label="Router dashboard home"
      >
        <RouterIcon size={18} />
      </a>
      <div class="flex min-w-0 items-center gap-1.5 font-mono text-[0.6875rem] uppercase tracking-[0.04em] text-dim">
        <span class="hidden shrink-0 sm:inline">Router</span>
        <span class="hidden shrink-0 opacity-40 sm:inline" aria-hidden="true">/</span>
        <strong class="truncate font-normal text-fg">{section}</strong>
      </div>
    </div>

    <div class="flex shrink-0 items-center gap-1.5">
      {#if mode !== 'live'}
        <Badge tone={modeTone} dot>{modeLabel}</Badge>
      {/if}
      <Button variant="ghost" size="sm" class="max-sm:size-11 max-sm:px-0" onclick={refresh} loading={refreshing} ariaLabel="Refresh data">
        {#if !refreshing}<RefreshCw size={16} />{/if}
        <span class="max-[640px]:hidden">Refresh</span>
      </Button>
    </div>
  </div>
</header>
