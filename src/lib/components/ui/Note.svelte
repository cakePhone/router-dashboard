<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '../../utils/cn';

  let {
    children,
    class: className = '',
  }: { children: Snippet; class?: string } = $props();
</script>

<p class={cn('text-[0.75rem] leading-relaxed text-dim [&_a]:text-brand [&_a]:underline [&_a]:underline-offset-2', className)}>
  {@render children()}
</p>
