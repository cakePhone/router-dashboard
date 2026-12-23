<script lang="ts">
  import { onNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import '../app.css';
  import favicon from '../lib/assets/favicon.svg';
  import Background from '../lib/components/Background.svelte';
  import BackgroundCredit from '../lib/components/BackgroundCredit.svelte';
  import MobileNav from '../lib/components/MobileNav.svelte';
  import Sidebar from '../lib/components/Sidebar.svelte';
  import Toasts from '../lib/components/Toasts.svelte';
  import Topbar from '../lib/components/Topbar.svelte';
  import { sectionTitleForPath } from '../lib/navigation';
  import { liveStore } from '../lib/live.svelte';
  import type { LayoutProps } from './$types';

  let { children, data }: LayoutProps = $props();

  $effect(() => liveStore.subscribe());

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

  const section = $derived(sectionTitleForPath(page.url.pathname));
</script>

<svelte:head>
  <link rel="icon" href={favicon} />
  <meta name="theme-color" content="#181818" />
</svelte:head>

<div
  class="relative isolate grid min-h-dvh grid-cols-[272px_minmax(0,1fr)] max-[980px]:grid-cols-1 max-[980px]:pb-[88px]"
  data-mode={data.app.mode}
  style:--wallpaper-color={data.background?.color ?? '#000000'}
>
  <Background image={data.background} />
  <Sidebar mode={data.app.mode} routerHost={data.app.routerHost} />
  <div class="relative z-[1] flex min-w-0 flex-col">
    <Topbar {section} mode={data.app.mode} />
    <main id="main" class="mx-auto w-full max-w-[1480px] flex-1 p-[clamp(1rem,2.4vw,2.25rem)]">
      {@render children()}
      {#if data.background}
        <p
          class="mt-5 flex justify-center font-mono text-[0.62rem] tracking-[0.02em] text-dim min-[981px]:hidden"
        >
          <span class="rounded-md border border-border bg-black/35 px-2.5 py-1 backdrop-blur-sm">
            <BackgroundCredit image={data.background} />
          </span>
        </p>
      {/if}
    </main>
  </div>
  <MobileNav />
  <Toasts />
</div>
