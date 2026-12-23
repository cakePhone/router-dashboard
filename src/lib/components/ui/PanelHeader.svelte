<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '../../utils/cn';

  let {
    eyebrow,
    title,
    description,
    icon,
    actions,
    meta,
    class: className = '',
  }: {
    eyebrow?: string;
    title: string;
    description?: string;
    icon?: Snippet;
    actions?: Snippet;
    meta?: Snippet;
    class?: string;
  } = $props();
</script>

<header class={cn('mb-4 flex flex-wrap items-end justify-between gap-4', className)}>
  <div class="grid min-w-0 gap-1">
    {#if eyebrow}
      <span class="font-mono text-[0.68rem] font-bold uppercase tracking-[0.12em] text-brand">
        {eyebrow}
      </span>
    {/if}
    <h2 class="text-xl font-medium leading-tight">{title}</h2>
    {#if meta}<div class="flex flex-wrap items-center gap-2">{@render meta()}</div>{/if}
    {#if description}<p class="max-w-2xl text-sm leading-relaxed text-muted">{description}</p>{/if}
  </div>
  {#if actions || icon}
    <div class="flex min-w-0 max-w-full flex-wrap items-center gap-2">
      {@render actions?.()}
      {#if icon}
        <span class="grid place-items-center text-dim [&_svg]:size-[18px]">{@render icon()}</span>
      {/if}
    </div>
  {/if}
</header>
