<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '../../utils/cn';

  let {
    children,
    class: className = '',
  }: { children: Snippet; class?: string } = $props();
</script>

<div class={cn('flex flex-wrap items-center justify-between gap-3', className)}>
  {@render children()}
</div>
