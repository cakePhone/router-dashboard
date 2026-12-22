<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '../../utils/cn';

  let {
    columns = 2,
    children,
    class: className = '',
  }: {
    columns?: 2 | 3 | 4;
    children: Snippet;
    class?: string;
  } = $props();
  const cols = {
    2: 'sm:grid-cols-2',
    3: 'sm:grid-cols-2 lg:grid-cols-3',
    4: 'sm:grid-cols-2 lg:grid-cols-4',
  };
</script>

<div class={cn('grid grid-cols-1 gap-3', cols[columns], className)}>{@render children()}</div>
