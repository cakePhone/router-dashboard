<script lang="ts">
  import { invalidateAll } from '$app/navigation';
  import RefreshCw from 'lucide-svelte/icons/refresh-cw';
  import RouterIcon from 'lucide-svelte/icons/router';
  import type { RouterMode } from '../types';
  import Badge from './Badge.svelte';

  let { section, mode }: { section: string; mode: RouterMode } = $props();

  const modeLabel = $derived(mode === 'mock' ? 'Demo data' : mode === 'live' ? 'Live' : 'Setup needed');
  const modeTone = $derived(mode === 'mock' ? 'violet' : mode === 'live' ? 'success' : 'warn');

  let refreshing = $state(false);

  async function refresh() {
    refreshing = true;
    try {
      await invalidateAll();
    } finally {
      refreshing = false;
    }
  }
</script>

<header class="topbar glass glass-strong">
  <div class="topbar-inner">
    <div class="topbar-left">
      <a class="mobile-brand" href="/" aria-label="Router dashboard home">
        <RouterIcon size={18} />
      </a>
      <div class="crumbs">
        <span class="crumb-root">Router</span>
        <span class="crumb-sep" aria-hidden="true">/</span>
        <strong>{section}</strong>
      </div>
    </div>

    <div class="topbar-actions">
      <Badge tone={modeTone} dot>{modeLabel}</Badge>
      <button
        class="btn btn-ghost btn-sm"
        onclick={refresh}
        disabled={refreshing}
        aria-label="Refresh data"
      >
        <RefreshCw size={16} class={refreshing ? 'spin' : ''} />
        <span class="hide-sm">Refresh</span>
      </button>

    </div>
  </div>
</header>

<style>
  .topbar {
    position: sticky;
    top: 0.75rem;
    z-index: 20;
    margin: 0.75rem 1rem 0;
  }

  .topbar-inner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.55rem 0.7rem 0.55rem 1rem;
  }

  .topbar-left {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    min-width: 0;
  }

  .crumbs {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    color: var(--text-dim);
    font-family: var(--font-mono);
    font-size: 0.6875rem;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .crumb-root {
    font-size: inherit;
    letter-spacing: inherit;
  }

  .crumb-sep {
    opacity: 0.4;
  }

  .crumbs strong {
    color: var(--text);
    font-weight: 400;
  }

  .topbar-actions {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }

  .mobile-brand {
    display: none;
    width: 30px;
    height: 30px;
    place-items: center;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--text);
    color: #000;
  }

  :global(.spin) {
    animation: spin 0.8s linear infinite;
  }

  @media (max-width: 980px) {
    .topbar {
      top: 0.5rem;
      margin: 0.5rem 0.5rem 0;
    }

    .mobile-brand {
      display: inline-grid;
    }
  }

  @media (max-width: 640px) {
    .hide-sm {
      display: none;
    }
  }
</style>
