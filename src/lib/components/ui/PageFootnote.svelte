<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '../../utils/cn';

  let {
    children,
    class: className = '',
  }: { children: Snippet; class?: string } = $props();
</script>

<p
  class={cn(
    'mt-4 flex flex-wrap items-center gap-1.5 text-[0.74rem] leading-relaxed text-dim [&_a]:text-brand [&_a]:underline [&_a]:underline-offset-2',
    className,
  )}
>
  {@render children()}
</p>
