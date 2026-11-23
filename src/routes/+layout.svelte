<script lang="ts">
  import { onNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import '../app.css';
  import favicon from '../lib/assets/favicon.svg';
  import Background from '../lib/components/Background.svelte';
  import MobileNav from '../lib/components/MobileNav.svelte';
  import Sidebar from '../lib/components/Sidebar.svelte';
  import Toasts from '../lib/components/Toasts.svelte';
  import Topbar from '../lib/components/Topbar.svelte';
  import type { LayoutProps } from './$types';

  let { children, data }: LayoutProps = $props();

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
  <meta name="theme-color" content="#181818" />
</svelte:head>

<div
  class="app-shell"
  data-mode={data.app.mode}
  style:--wallpaper-color={data.background?.color ?? '#000000'}
>
  <Background image={data.background} />
  <Sidebar mode={data.app.mode} routerHost={data.app.routerHost} />
  <div class="app-main">
    <Topbar {section} mode={data.app.mode} />
    <main id="main" class="app-content">
      {@render children()}
    </main>
  </div>
  <MobileNav />
  <Toasts />
</div>
