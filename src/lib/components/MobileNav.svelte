<script lang="ts">
  import { page } from '$app/state';
  import House from 'lucide-svelte/icons/house';
  import MessageSquare from 'lucide-svelte/icons/message-square';
  import Settings from 'lucide-svelte/icons/settings';
  import Wifi from 'lucide-svelte/icons/wifi';

  const items = [
    { href: '/', label: 'Overview', icon: House },
    { href: '/network', label: 'Network', icon: Wifi },
    { href: '/sms', label: 'Messages', icon: MessageSquare },
    { href: '/settings', label: 'Settings', icon: Settings },
  ];

  function isActive(href: string): boolean {
    return href === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(href);
  }
</script>

<nav class="mobile-nav glass glass-strong liquid-target" aria-label="Main">
  {#each items as item}
    {@const Icon = item.icon}
    <a
      href={item.href}
      class:active={isActive(item.href)}
      aria-current={isActive(item.href) ? 'page' : undefined}
    >
      <Icon size={20} />
      <span>{item.label}</span>
    </a>
  {/each}
</nav>

<style>
  .mobile-nav {
    display: none;
  }

  @media (max-width: 980px) {
    .mobile-nav {
      position: fixed;
      right: 0.75rem;
      bottom: 0.75rem;
      left: 0.75rem;
      z-index: 30;
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      padding: 0.4rem;
      border-radius: 1.25rem;
    }

    a {
      display: grid;
      justify-items: center;
      gap: 0.2rem;
      padding: 0.45rem 0.2rem;
      border-radius: 0.8rem;
      color: var(--text-dim);
      font-size: 0.66rem;
      font-weight: 600;
      transition:
        background 0.15s ease,
        color 0.15s ease;
    }

    a.active {
      background: color-mix(in oklch, var(--accent) 16%, transparent);
      color: var(--accent);
      box-shadow: inset 0 1px 0 oklch(1 0 0 / 0.08);
    }
  }
</style>
