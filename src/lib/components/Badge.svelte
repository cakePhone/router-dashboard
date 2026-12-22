<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '../utils/cn';

  export type BadgeTone = 'neutral' | 'success' | 'warn' | 'danger' | 'accent' | 'violet';

  let {
    children,
    tone = 'neutral',
    dot = false,
    class: className = '',
  }: {
    children: Snippet;
    tone?: BadgeTone;
    dot?: boolean;
    class?: string;
  } = $props();

  const tones: Record<BadgeTone, string> = {
    neutral: 'text-muted',
    success: 'text-fg',
    warn: 'text-warn',
    danger: 'text-danger',
    accent: 'text-brand',
    violet: 'text-dim',
  };
</script>

<span
  class={cn(
    'inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-[0.6875rem] uppercase leading-tight tracking-[0.06em]',
    tones[tone],
    className,
  )}
>
  {#if dot}<span class="size-[5px] rounded-full bg-current" aria-hidden="true"></span>{/if}
  {@render children()}
</span>
