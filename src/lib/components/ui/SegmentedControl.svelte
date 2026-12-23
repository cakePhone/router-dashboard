<script lang="ts">
  import { ToggleGroup } from 'bits-ui';
  import { cn } from '../../utils/cn';

  let {
    value = $bindable(''),
    items,
    ariaLabel,
    onchange,
    class: className = '',
  }: {
    value?: string;
    items: Array<{ value: string; label: string }>;
    ariaLabel: string;
    onchange?: (value: string) => void;
    class?: string;
  } = $props();
</script>

<ToggleGroup.Root
  type="single"
  {value}
  onValueChange={(next) => {
    if (!next) return;
    value = next;
    onchange?.(next);
  }}
  aria-label={ariaLabel}
  class={cn('inline-flex flex-wrap items-center gap-1', className)}
>
  {#each items as item (item.value)}
    <ToggleGroup.Item
      value={item.value}
      class="inline-flex min-h-[38px] items-center justify-center rounded-md border border-transparent px-2.5 py-1 font-mono text-[0.68rem] uppercase tracking-[0.05em] text-dim transition hover:text-fg data-[state=on]:border-border data-[state=on]:bg-white/10 data-[state=on]:text-fg sm:min-h-[34px]"
    >
      {item.label}
    </ToggleGroup.Item>
  {/each}
</ToggleGroup.Root>
