<script lang="ts">
  import type { Snippet } from 'svelte';
  import { Tabs as BitsTabs } from 'bits-ui';
  import { cn } from '../../utils/cn';

  let {
    value = $bindable(''),
    items,
    content,
    class: className = '',
  }: {
    value?: string;
    items: Array<{ value: string; label: string; count?: number }>;
    content: Snippet<[string]>;
    class?: string;
  } = $props();
</script>

<BitsTabs.Root bind:value class={cn('grid gap-4', className)}>
  <BitsTabs.List
    class="inline-flex w-fit flex-wrap items-center gap-1 rounded-lg border border-border bg-black/25 p-1"
  >
    {#each items as item (item.value)}
      <BitsTabs.Trigger
        value={item.value}
        class="inline-flex items-center gap-1.5 rounded-md border border-transparent px-3 py-1.5 font-mono text-[0.72rem] uppercase tracking-[0.05em] text-dim transition hover:text-fg data-[state=active]:border-border data-[state=active]:bg-white/10 data-[state=active]:text-fg"
      >
        {item.label}
        {#if item.count !== undefined}
          <span class="rounded-full bg-white/10 px-1.5 py-0.5 text-[0.62rem] tabular-nums text-dim">
            {item.count}
          </span>
        {/if}
      </BitsTabs.Trigger>
    {/each}
  </BitsTabs.List>
  {#each items as item (item.value)}
    <BitsTabs.Content value={item.value} class="outline-none">
      {@render content(item.value)}
    </BitsTabs.Content>
  {/each}
</BitsTabs.Root>
