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

<nav class="mobile-nav glass glass-strong" aria-label="Main">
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
      padding: 0.3rem;
      border-radius: var(--radius-lg);
    }

    a {
      position: relative;
      display: grid;
      justify-items: center;
      gap: 0.15rem;
      padding: 0.4rem 0.15rem;
      border-radius: var(--radius);
      color: var(--text-dim);
      font-family: var(--font-mono);
      font-size: 0.625rem;
      font-weight: 400;
      letter-spacing: 0.03em;
      text-transform: uppercase;
      transition:
        background 0.15s ease,
        color 0.15s ease;
    }

    a.active {
      background: rgb(255 255 255 / 0.06);
      color: var(--text);
    }

    a.active::before {
      content: '';
      position: absolute;
      top: 0.15rem;
      left: 50%;
      width: 3px;
      height: 3px;
      border-radius: 50%;
      background: var(--accent);
      transform: translateX(-50%);
    }
  }
</style>
