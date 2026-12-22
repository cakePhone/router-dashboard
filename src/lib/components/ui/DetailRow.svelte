<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '../../utils/cn';

  let {
    label,
    value,
    mono = false,
    class: className = '',
    children,
  }: {
    label: string;
    value?: string | number;
    mono?: boolean;
    class?: string;
    children?: Snippet;
  } = $props();
</script>

<div
  class="flex items-start justify-between gap-4 border-b border-border/60 py-2 last:border-b-0"
>
  <span class="shrink-0 text-[0.7rem] uppercase tracking-[0.06em] text-dim">{label}</span>
  <strong
    class={cn(
      'break-words text-right text-[0.8rem] font-semibold [&_span]:font-normal',
      mono && 'font-mono',
      className,
    )}
  >
    {#if children}{@render children()}{:else}{value ?? '-'}{/if}
  </strong>
</div>
