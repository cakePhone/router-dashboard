<script lang="ts">
  import { page } from '$app/state';
  import { MOBILE_NAV_ITEMS, isActivePath } from '../navigation';
  import { cn } from '../utils/cn';

  let nav: HTMLElement | undefined = $state();
  const activeHref = $derived(
    MOBILE_NAV_ITEMS.find((item) => isActivePath(page.url.pathname, item.href))?.href ?? null,
  );

  $effect(() => {
    if (typeof window === 'undefined' || !nav || !activeHref) return;
    const active = nav.querySelector<HTMLElement>('a[aria-current="page"]');
    if (!active) return;
    const target = active.offsetLeft + active.offsetWidth / 2 - nav.clientWidth / 2;
    nav.scrollTo({ left: Math.max(0, target), behavior: 'auto' });
  });
</script>

<nav
  class="glass glass-strong fixed inset-x-3 bottom-3 z-30 hidden snap-x snap-proximity gap-0.5 overflow-x-auto overscroll-x-contain scroll-px-4 rounded-lg px-4 py-1 max-[980px]:flex [mask-image:linear-gradient(to_right,transparent,#000_1rem,#000_calc(100%-1rem),transparent)] [-webkit-mask-image:linear-gradient(to_right,transparent,#000_1rem,#000_calc(100%-1rem),transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
  aria-label="Main"
  bind:this={nav}
>
  {#each MOBILE_NAV_ITEMS as item (item.href)}
    <a
      href={item.href}
      class={cn(
        'relative grid min-w-12 flex-none snap-center justify-items-center gap-0.5 rounded-md px-2 py-1.5 text-center font-mono text-[0.5625rem] uppercase tracking-[0.03em] text-dim transition',
        isActivePath(page.url.pathname, item.href) &&
          'bg-white/6 text-fg before:absolute before:top-0.5 before:left-1/2 before:size-[3px] before:-translate-x-1/2 before:rounded-full before:bg-brand',
      )}
      aria-current={isActivePath(page.url.pathname, item.href) ? 'page' : undefined}
    >
      <item.icon size={18} />
      <span>{item.label}</span>
    </a>
  {/each}
</nav>
