<script lang="ts">
  import { page } from '$app/state';
  import CircleAlert from 'lucide-svelte/icons/circle-alert';
  import House from 'lucide-svelte/icons/house';
  import RefreshCw from 'lucide-svelte/icons/refresh-cw';
  import Button from '../lib/components/Button.svelte';
  import Badge from '../lib/components/Badge.svelte';
  import { buttonVariants } from '../lib/components/ui/button-variants';
  import GlassPanel from '../lib/components/GlassPanel.svelte';

  const status = $derived(page.status);

  const title = $derived.by(() => {
    switch (status) {
      case 400:
        return 'Bad request';
      case 401:
        return 'Sign-in required';
      case 403:
        return 'Access denied';
      case 404:
        return 'Not found';
      case 408:
        return 'Request timed out';
      case 500:
        return 'Internal error';
      case 502:
        return 'Bad gateway';
      case 503:
        return 'Service unavailable';
      case 504:
        return 'Gateway timeout';
      default:
        return status >= 500 ? 'Something went wrong' : 'Request failed';
    }
  });

  const detail = $derived.by(() => {
    const message = page.error?.message?.trim();
    if (!message) return '';
    return message.toLowerCase() === title.toLowerCase() ? '' : message;
  });

  const hint = $derived.by(() => {
    if (status === 404) return 'The page may have moved, or the link is out of date.';
    if (status === 401 || status === 403) {
      return 'Reconnect to the router network and reload the dashboard.';
    }
    if (status >= 500) {
      return 'The dashboard may be reconnecting to the router. Check the network connection and try again.';
    }
    return 'Check the address and try again.';
  });

  function retry() {
    window.location.reload();
  }
</script>

<svelte:head>
  <title>{status} · {title}</title>
</svelte:head>

<div class="mx-auto max-w-[860px]">
  <GlassPanel padding="lg" class="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-5">
    <div
      class="grid size-[54px] place-items-center rounded-2xl border border-danger/30 bg-danger/15 text-danger"
      aria-hidden="true"
    >
      <CircleAlert size={28} />
    </div>
    <div class="grid gap-3">
      <div class="flex flex-wrap items-center gap-2">
        <Badge tone="danger">Error</Badge>
        <span class="font-mono text-[0.75rem] tracking-[0.06em] text-dim">{status}</span>
      </div>
      <h1 class="text-2xl font-medium">{title}</h1>
      {#if detail}<p class="max-w-[68ch] text-[0.9rem] text-muted">{detail}</p>{/if}
      <p class="max-w-[68ch] text-[0.84rem] text-muted">{hint}</p>
      <div class="flex flex-wrap items-center gap-2">
        <Button variant="primary" onclick={retry}>
          <RefreshCw size={16} />
          Retry
        </Button>
        <a class={buttonVariants('ghost')} href="/">
          <House size={16} />
          Back to Overview
        </a>
      </div>
    </div>
  </GlassPanel>
</div>
