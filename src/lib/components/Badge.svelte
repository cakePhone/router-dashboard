<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    children,
    tone = 'neutral',
    dot = false,
    class: className = '',
  }: {
    children: Snippet;
    tone?: 'neutral' | 'success' | 'warn' | 'danger' | 'accent' | 'violet';
    dot?: boolean;
    class?: string;
  } = $props();
</script>

<span class="badge badge-{tone} {className}">
  {#if dot}<span class="dot" aria-hidden="true"></span>{/if}
  {@render children()}
</span>
