<script lang="ts">
  import { page } from '$app/state';
  import RouterIcon from 'lucide-svelte/icons/router';
  import Sparkles from 'lucide-svelte/icons/sparkles';
  import { NAV_SECTIONS, isActivePath } from '../navigation';
  import type { RouterMode } from '../types';
  import { cn } from '../utils/cn';

  let { mode, routerHost }: { mode: RouterMode; routerHost: string } = $props();
  const modeLabel = $derived(mode === 'mock' ? 'Demo' : 'Setup');
  const modeTone = $derived(mode === 'mock' ? 'violet' : 'warn');
</script>

<aside
  class="glass glass-strong sticky top-3 mr-0 my-3 ml-3 hidden h-[calc(100dvh-1.5rem)] rounded-lg md:block max-[980px]:hidden"
>
  <div class="flex h-full flex-col gap-4 overflow-y-auto p-3">
    <a class="flex items-center gap-2.5 rounded-md p-1" href="/" aria-label="Router dashboard home">
      <span
        class="relative grid size-10 place-items-center rounded-md border border-border bg-fg text-black after:absolute after:right-1 after:top-1 after:size-1.5 after:rounded-full after:bg-brand"
      >
        <RouterIcon size={22} />
      </span>
      <span class="grid leading-tight">
        <strong class="text-sm font-medium">Dashboard</strong>
        <span class="font-mono text-[0.625rem] uppercase tracking-[0.06em] text-dim">MB115-4G</span>
      </span>
    </a>

    <nav class="grid gap-3.5" aria-label="Main">
      {#each NAV_SECTIONS as section (section.label)}
        <div class="grid gap-0.5">
          <span class="px-2.5 pb-1 font-mono text-[0.5625rem] uppercase tracking-[0.1em] text-dim">
            {section.label}
          </span>
          {#each section.items as item (item.href)}
            <a
              class={cn(
                'relative flex items-center gap-2.5 rounded-md border border-transparent px-2.5 py-1.5 font-mono text-xs uppercase tracking-[0.04em] text-dim transition duration-150 hover:bg-white/4 hover:text-fg',
                isActivePath(page.url.pathname, item.href) &&
                  'border-border bg-white/6 text-fg after:ml-auto after:size-1 after:rounded-full after:bg-brand [&_svg]:text-fg',
              )}
              href={item.href}
              aria-current={isActivePath(page.url.pathname, item.href) ? 'page' : undefined}
            >
              <item.icon size={18} />
              <span>{item.label}</span>
            </a>
          {/each}
        </div>
      {/each}
    </nav>

    <div class="mt-auto grid gap-2">
      <div
        class="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-md border border-border bg-white/5 p-2.5"
      >
        <span class="grid size-7 place-items-center rounded text-brand">
          <Sparkles size={16} />
        </span>
        <span class="grid min-w-0 gap-0.5">
          <span class="font-mono text-[0.5625rem] uppercase tracking-[0.06em] text-dim">Router</span>
          <strong class="truncate font-mono text-xs">{routerHost}</strong>
        </span>
        {#if mode !== 'live'}
          <span
            class={cn(
              'inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-[0.6875rem] uppercase tracking-[0.06em]',
              modeTone === 'violet' ? 'text-dim' : 'text-warn',
            )}
          >
            <span class="size-1 rounded-full bg-current"></span>{modeLabel}
          </span>
        {/if}
      </div>
    </div>
  </div>
</aside>
