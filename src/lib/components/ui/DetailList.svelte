<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '../../utils/cn';

  let { children, class: className = '' }: { children: Snippet; class?: string } = $props();
</script>

<div class={cn('grid', className)}>{@render children()}</div>
