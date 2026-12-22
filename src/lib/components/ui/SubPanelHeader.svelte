<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    eyebrow,
    title,
    actions,
  }: {
    eyebrow: string;
    title: string;
    actions?: Snippet;
  } = $props();
</script>

<header class="flex flex-wrap items-end justify-between gap-3">
  <div class="grid gap-0.5">
    <span class="font-mono text-[0.68rem] font-bold uppercase tracking-[0.12em] text-brand">
      {eyebrow}
    </span>
    <h3 class="text-base font-medium">{title}</h3>
  </div>
  {#if actions}
    <div class="flex flex-wrap items-center gap-2">{@render actions()}</div>
  {/if}
</header>
