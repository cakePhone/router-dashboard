<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLSelectAttributes } from 'svelte/elements';
  import { cn } from '../../utils/cn';

  let {
    value = $bindable(),
    class: className = '',
    children,
    ...rest
  }: HTMLSelectAttributes & { children?: Snippet } = $props();
</script>

<select
  class={cn(
    'w-full rounded-md border border-border bg-black/40 px-3 py-2.5 text-sm text-fg transition focus:border-accent focus:bg-black/55 focus:outline-2 focus:outline-offset-1 focus:outline-accent disabled:opacity-55',
    className,
  )}
  bind:value
  {...rest}
>
  {@render children?.()}
</select>
