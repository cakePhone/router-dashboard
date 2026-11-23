<script lang="ts">
  import type { Snippet } from 'svelte';
  import CircleAlert from 'lucide-svelte/icons/circle-alert';
  import Info from 'lucide-svelte/icons/info';

  let {
    tone = 'danger',
    children,
  }: { tone?: 'danger' | 'warn' | 'info'; children: Snippet } = $props();

  const Icon = $derived(tone === 'info' ? Info : CircleAlert);
</script>

<div class="banner banner-{tone}" role="status">
  <Icon size={16} />
  <div class="banner-copy">{@render children()}</div>
</div>

<style>
  .banner {
    display: flex;
    align-items: flex-start;
    gap: 0.55rem;
    margin-bottom: 1rem;
    padding: 0.65rem 0.8rem;
    border: 1px solid var(--banner-border);
    border-radius: 0.8rem;
    background: var(--banner-bg);
    color: var(--text-muted);
    font-size: 0.84rem;
  }

  .banner > :global(svg) {
    flex: none;
    margin-top: 0.1rem;
    color: var(--banner-color);
  }

  .banner-danger {
    --banner-color: var(--danger);
    --banner-border: color-mix(in oklch, var(--danger) 28%, transparent);
    --banner-bg: color-mix(in oklch, var(--danger) 8%, transparent);
  }

  .banner-warn {
    --banner-color: var(--warn);
    --banner-border: color-mix(in oklch, var(--warn) 28%, transparent);
    --banner-bg: color-mix(in oklch, var(--warn) 8%, transparent);
  }

  .banner-info {
    --banner-color: var(--accent);
    --banner-border: color-mix(in oklch, var(--accent) 28%, transparent);
    --banner-bg: color-mix(in oklch, var(--accent) 8%, transparent);
  }

  .banner-copy {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
  }

  .banner-copy :global(strong) {
    color: var(--text);
    font-weight: 600;
  }
</style>
