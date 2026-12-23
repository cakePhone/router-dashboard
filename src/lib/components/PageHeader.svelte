<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    eyebrow,
    title,
    description,
    actions,
    meta,
  }: {
    eyebrow?: string;
    title: string;
    description?: string;
    actions?: Snippet;
    meta?: Snippet;
  } = $props();
</script>

<header class="mb-5 flex flex-wrap items-end justify-between gap-3 sm:mb-7 sm:gap-6">
  <div class="grid max-w-[760px] gap-1.5">
    {#if eyebrow}
      <span class="font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-brand [text-shadow:0_1px_12px_rgb(0_0_0/0.5)]">
        {eyebrow}
      </span>
    {/if}
    <h1 class="font-medium [text-shadow:0_1px_12px_rgb(0_0_0/0.5)]" style="view-transition-name: page-title">
      {title}
    </h1>
    {#if description}
      <p class="max-w-[68ch] text-[0.84rem] text-muted [text-shadow:0_1px_12px_rgb(0_0_0/0.5)] sm:text-sm">
        {description}
      </p>
    {/if}
    {#if meta}
      <div class="mt-1 flex flex-wrap items-center gap-2 [text-shadow:0_1px_12px_rgb(0_0_0/0.5)]">
        {@render meta()}
      </div>
    {/if}
  </div>
  {#if actions}
    <div class="page-actions flex flex-wrap items-center gap-2 max-sm:w-full">{@render actions()}</div>
  {/if}
</header>
