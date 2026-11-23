<script lang="ts">
  import { onNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { onMount } from 'svelte';
  import '../app.css';
  import favicon from '../lib/assets/favicon.svg';
  import Background from '../lib/components/Background.svelte';
  import LiquidGlass from '../lib/components/LiquidGlass.svelte';
  import MobileNav from '../lib/components/MobileNav.svelte';
  import Sidebar from '../lib/components/Sidebar.svelte';
  import Toasts from '../lib/components/Toasts.svelte';
  import Topbar from '../lib/components/Topbar.svelte';
  import type { LayoutProps } from './$types';

  let { children, data }: LayoutProps = $props();

  let glassEnabled = $state(false);

  function applyGlass(enabled: boolean) {
    document.documentElement.dataset.glass = enabled ? 'on' : 'off';
  }

  onMount(() => {
    const stored = localStorage.getItem('router-dashboard:glass');
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const narrow = window.matchMedia('(max-width: 900px)').matches;
    glassEnabled = stored ? stored === 'on' : !reduceMotion && !narrow;
    applyGlass(glassEnabled);
  });

  function toggleGlass() {
    glassEnabled = !glassEnabled;
    localStorage.setItem('router-dashboard:glass', glassEnabled ? 'on' : 'off');
    applyGlass(glassEnabled);
  }

  onNavigate((navigation) => {
    if (
      !document.startViewTransition ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    return new Promise<void>((resolve) => {
      document.startViewTransition(async () => {
        resolve();
        await navigation.complete;
      });
    });
  });

  const section = $derived.by(() => {
    const path = page.url.pathname;
    if (path === '/') return 'Overview';
    if (path.startsWith('/network')) return 'Network';
    if (path.startsWith('/sms')) return 'Messages';
    if (path.startsWith('/settings')) return 'Settings';
    return 'Dashboard';
  });
</script>

<svelte:head>
  <link rel="icon" href={favicon} />
  <meta name="theme-color" content="#0b0f16" />
</svelte:head>

<div class="app-shell" data-mode={data.app.mode}>
  <Background image={data.background} />
  <Sidebar mode={data.app.mode} routerHost={data.app.routerHost} />
  <div class="app-main">
    <Topbar {section} mode={data.app.mode} {glassEnabled} onToggleGlass={toggleGlass} />
    <main id="main" class="app-content">
      {@render children()}
    </main>
  </div>
  <MobileNav />
  <Toasts />
  <LiquidGlass enabled={glassEnabled} />
</div>
