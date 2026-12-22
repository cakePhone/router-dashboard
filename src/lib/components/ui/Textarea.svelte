<script lang="ts">
  import type { HTMLTextareaAttributes } from 'svelte/elements';
  import { cn } from '../../utils/cn';

  let {
    value = $bindable(),
    class: className = '',
    ...rest
  }: HTMLTextareaAttributes = $props();
</script>

<textarea
  class={cn(
    'min-h-28 w-full resize-y rounded-md border border-border bg-black/40 px-3 py-2.5 text-sm text-fg transition placeholder:text-dim focus:border-accent focus:bg-black/55 focus:outline-2 focus:outline-offset-1 focus:outline-accent disabled:opacity-55',
    className,
  )}
  bind:value
  {...rest}
></textarea>
