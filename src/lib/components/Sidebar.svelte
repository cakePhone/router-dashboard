<script lang="ts">
  import { page } from '$app/state';
  import House from 'lucide-svelte/icons/house';
  import MessageSquare from 'lucide-svelte/icons/message-square';
  import RouterIcon from 'lucide-svelte/icons/router';
  import Settings from 'lucide-svelte/icons/settings';
  import Sparkles from 'lucide-svelte/icons/sparkles';
  import Wifi from 'lucide-svelte/icons/wifi';
  import type { RouterMode } from '../types';

  let { mode, routerHost }: { mode: RouterMode; routerHost: string } = $props();

  const items = [
    { href: '/', label: 'Overview', icon: House },
    { href: '/network', label: 'Network', icon: Wifi },
    { href: '/sms', label: 'Messages', icon: MessageSquare },
    { href: '/settings', label: 'Settings', icon: Settings },
  ];

  const modeLabel = $derived(mode === 'mock' ? 'Demo' : mode === 'live' ? 'Live' : 'Setup');
  const modeTone = $derived(mode === 'mock' ? 'violet' : mode === 'live' ? 'success' : 'warn');

  function isActive(href: string): boolean {
    return href === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(href);
  }
</script>

<aside class="sidebar glass glass-strong">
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
    gap: 1rem;
    height: 100%;
    padding: 0.75rem;
    overflow-y: auto;
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.25rem;
    border-radius: var(--radius);
  }

  .brand-mark {
    position: relative;
    display: grid;
    width: 40px;
    height: 40px;
    place-items: center;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--text);
    color: #000;
  }

  .brand-mark::after {
    content: '';
    position: absolute;
    top: 4px;
    right: 4px;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--accent);
  }

  .brand-copy {
    display: grid;
    line-height: 1.15;
  }

  .brand-copy strong {
    font-size: 0.875rem;
    font-weight: 500;
  }

  .brand-copy span {
    color: var(--text-dim);
    font-family: var(--font-mono);
    font-size: 0.625rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .nav {
    display: grid;
    gap: 0.125rem;
  }

  .nav-item {
    position: relative;
    display: flex;
    align-items: center;
    gap: 0.55rem;
    padding: 0.5rem 0.6rem;
    border: 1px solid transparent;
    border-radius: var(--radius);
    color: var(--text-dim);
    font-family: var(--font-mono);
    font-size: 0.75rem;
    font-weight: 400;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    transition:
      background 0.18s var(--ease),
      border-color 0.18s var(--ease),
      color 0.18s var(--ease);
  }

  .nav-item:hover {
    background: rgb(255 255 255 / 0.04);
    color: var(--text);
  }

  .nav-item.active {
    border-color: var(--border);
    background: rgb(255 255 255 / 0.06);
    color: var(--text);
  }

  .nav-item.active :global(svg) {
    color: var(--text);
  }

  .nav-item.active::after {
    content: '';
    width: 4px;
    height: 4px;
    margin-left: auto;
    border-radius: 50%;
    background: var(--accent);
  }

  .sidebar-footer {
    display: grid;
    gap: 0.5rem;
    margin-top: auto;
  }

  .host-card {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.5rem;
    padding: 0.55rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: rgb(255 255 255 / 0.05);
  }

  .host-icon {
    display: grid;
    width: 26px;
    height: 26px;
    place-items: center;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--accent);
  }

  .host-copy {
    min-width: 0;
  }

  .host-label {
    display: block;
    color: var(--text-dim);
    font-family: var(--font-mono);
    font-size: 0.5625rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .host-copy strong {
    display: block;
    overflow: hidden;
    font-family: var(--font-mono);
    font-size: 0.6875rem;
    font-weight: 400;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  @media (max-width: 980px) {
    .sidebar {
      display: none;
    }
  }
</style>
