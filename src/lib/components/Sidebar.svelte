<script lang="ts">
  import { page } from '$app/state';
  import LayoutDashboard from 'lucide-svelte/icons/layout-dashboard';
  import MessageSquare from 'lucide-svelte/icons/message-square';
  import RadioTower from 'lucide-svelte/icons/radio-tower';
  import RouterIcon from 'lucide-svelte/icons/router';
  import Settings from 'lucide-svelte/icons/settings';
  import Sparkles from 'lucide-svelte/icons/sparkles';
  import type { RouterMode } from '../types';

  let { mode, routerHost }: { mode: RouterMode; routerHost: string } = $props();

  const items = [
    { href: '/', label: 'Overview', icon: LayoutDashboard },
    { href: '/network', label: 'Network', icon: RadioTower },
    { href: '/sms', label: 'Messages', icon: MessageSquare },
    { href: '/settings', label: 'Settings', icon: Settings },
  ];

  const modeLabel = $derived(mode === 'mock' ? 'Demo' : mode === 'live' ? 'Live' : 'Setup');
  const modeTone = $derived(mode === 'mock' ? 'violet' : mode === 'live' ? 'success' : 'warn');

  function isActive(href: string): boolean {
    return href === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(href);
  }
</script>

<aside class="sidebar glass liquid-target">
  <div class="sidebar-inner">
    <a class="brand" href="/" aria-label="Router dashboard home">
      <span class="brand-mark"><RouterIcon size={22} /></span>
      <span class="brand-copy">
        <strong>Dashboard</strong>
        <span>MB115-4G</span>
      </span>
    </a>

    <nav class="nav" aria-label="Main">
      {#each items as item}
        {@const Icon = item.icon}
        <a
          class="nav-item"
          class:active={isActive(item.href)}
          href={item.href}
          aria-current={isActive(item.href) ? 'page' : undefined}
        >
          <Icon size={18} />
          <span>{item.label}</span>
          {#if isActive(item.href)}<span class="nav-glow" aria-hidden="true"></span>{/if}
        </a>
      {/each}
    </nav>

    <div class="sidebar-footer">
      <div class="host-card">
        <span class="host-icon"><Sparkles size={16} /></span>
        <div class="host-copy">
          <span class="host-label">Router</span>
          <strong class="mono">{routerHost}</strong>
        </div>
        <span class="badge badge-{modeTone}"><span class="dot"></span>{modeLabel}</span>
      </div>
      <p class="sidebar-note">
        All router traffic is proxied by this server. The router UI never loads in your browser.
      </p>
    </div>
  </div>
</aside>

<style>
  .sidebar {
    position: sticky;
    top: 0.75rem;
    height: calc(100dvh - 1.5rem);
    margin: 0.75rem 0 0.75rem 0.75rem;
  }

  .sidebar-inner {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
    height: 100%;
    padding: 1rem;
    overflow-y: auto;
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    padding: 0.35rem;
    border-radius: 0.9rem;
  }

  .brand-mark {
    display: grid;
    width: 42px;
    height: 42px;
    place-items: center;
    border: 1px solid color-mix(in oklch, var(--accent) 25%, transparent);
    border-radius: 0.9rem;
    background: linear-gradient(
      135deg,
      color-mix(in oklch, var(--accent) 22%, transparent),
      color-mix(in oklch, var(--accent-2) 22%, transparent)
    );
    color: var(--accent);
  }

  .brand-copy {
    display: grid;
    line-height: 1.15;
  }

  .brand-copy strong {
    font-size: 0.95rem;
    letter-spacing: -0.01em;
  }

  .brand-copy span {
    color: var(--text-dim);
    font-size: 0.68rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .nav {
    display: grid;
    gap: 0.25rem;
  }

  .nav-item {
    position: relative;
    display: flex;
    align-items: center;
    gap: 0.7rem;
    padding: 0.62rem 0.7rem;
    border: 1px solid transparent;
    border-radius: 0.8rem;
    color: var(--text-muted);
    font-size: 0.9rem;
    font-weight: 550;
    transition:
      background 0.18s var(--ease),
      border-color 0.18s var(--ease),
      color 0.18s var(--ease);
  }

  .nav-item:hover {
    background: color-mix(in oklch, var(--surface-soft) 80%, transparent);
    color: var(--text);
  }

  .nav-item.active {
    border-color: color-mix(in oklch, var(--accent) 20%, transparent);
    background: color-mix(in oklch, var(--accent) 10%, transparent);
    color: var(--text);
  }

  .nav-item.active :global(svg) {
    color: var(--accent);
  }

  .nav-glow {
    position: absolute;
    top: 22%;
    bottom: 22%;
    left: -1px;
    width: 2px;
    border-radius: 2px;
    background: var(--accent);
    box-shadow: 0 0 12px var(--accent);
  }

  .sidebar-footer {
    display: grid;
    gap: 0.75rem;
    margin-top: auto;
  }

  .host-card {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.55rem;
    padding: 0.65rem;
    border: 1px solid var(--border);
    border-radius: 0.9rem;
    background: color-mix(in oklch, var(--surface-soft) 75%, transparent);
  }

  .host-icon {
    display: grid;
    width: 30px;
    height: 30px;
    place-items: center;
    border-radius: 0.6rem;
    background: color-mix(in oklch, var(--accent-2) 14%, transparent);
    color: var(--accent-2);
  }

  .host-copy {
    min-width: 0;
  }

  .host-label {
    display: block;
    color: var(--text-dim);
    font-size: 0.62rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .host-copy strong {
    display: block;
    overflow: hidden;
    font-size: 0.74rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sidebar-note {
    color: var(--text-dim);
    font-size: 0.7rem;
    line-height: 1.45;
  }

  @media (max-width: 980px) {
    .sidebar {
      display: none;
    }
  }
</style>
