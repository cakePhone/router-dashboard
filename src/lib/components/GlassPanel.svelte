<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    children,
    class: className = '',
    padding = 'md',
    tone = 'default',
    as = 'section',
  }: {
    children: Snippet;
    class?: string;
    padding?: 'none' | 'sm' | 'md' | 'lg';
    tone?: 'default' | 'soft' | 'strong';
    as?: string;
  } = $props();
</script>

<svelte:element
  this={as}
  class="glass panel liquid-target panel-{padding} glass-{tone} {className}"
>
  {@render children()}
</svelte:element>

<style>
  .panel {
    overflow: clip;
  }

  .panel-none {
    padding: 0;
  }

  .panel-sm {
    padding: 0.9rem;
  }

  .panel-md {
    padding: 1.2rem;
  }

  .panel-lg {
    padding: clamp(1.2rem, 2vw, 1.8rem);
  }
</style>
