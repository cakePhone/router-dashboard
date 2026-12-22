<script lang="ts">
  import type { Snippet } from 'svelte';

  let { children, actions }: { children: Snippet; actions?: Snippet } = $props();
</script>

<div
  class="flex items-center justify-between gap-3 rounded-[0.7rem] border border-border bg-surface-soft/55 px-3 py-2.5 max-[680px]:flex-col max-[680px]:items-start"
>
  <div class="grid min-w-0 gap-1">{@render children()}</div>
  {#if actions}
    <div class="flex flex-none flex-wrap items-center justify-end gap-1.5 max-[680px]:justify-start">
      {@render actions()}
    </div>
  {/if}
</div>
