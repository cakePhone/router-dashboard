<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '../utils/cn';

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

  const tones = { default: '', soft: 'glass-soft', strong: 'glass-strong' };
  const paddings = { none: '', sm: 'p-[0.9rem]', md: 'p-5', lg: 'p-[clamp(1.2rem,2vw,1.8rem)]' };
</script>

<svelte:element
  this={as}
  class={cn('glass min-w-0 overflow-clip', tones[tone], paddings[padding], className)}
>
  {@render children()}
</svelte:element>
