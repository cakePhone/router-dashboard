<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '../../utils/cn';

  let {
    icon,
    title,
    description,
    compact = false,
    dashed = false,
    class: className = '',
    children,
  }: {
    icon?: Snippet;
    title?: string;
    description?: string;
    compact?: boolean;
    dashed?: boolean;
    class?: string;
    children?: Snippet;
  } = $props();
</script>

<div
  class={cn(
    'grid place-items-center gap-2 px-4 py-10 text-center text-[0.8rem] text-dim',
    compact && 'py-6',
    dashed && 'rounded-xl border border-dashed border-border',
    className,
  )}
>
  {#if icon}<span class="grid place-items-center opacity-70 [&_svg]:size-7">{@render icon()}</span>{/if}
  {#if title}<p class="text-fg">{title}</p>{/if}
  {#if description}<p class="max-w-md leading-relaxed">{description}</p>{/if}
  {@render children?.()}
</div>
