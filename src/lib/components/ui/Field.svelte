<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '../../utils/cn';

  let {
    label,
    hint,
    error,
    for: forId,
    class: className = '',
    children,
  }: {
    label?: string;
    hint?: string;
    error?: string;
    for?: string;
    class?: string;
    children: Snippet;
  } = $props();
</script>

<label class={cn('grid content-start gap-1.5', className)} for={forId}>
  {#if label}
    <span class="font-mono text-[0.6875rem] uppercase tracking-[0.06em] text-dim">{label}</span>
  {/if}
  {@render children()}
  {#if error}
    <span class="text-[0.78rem] text-danger">{error}</span>
  {:else if hint}
    <span class="text-[0.78rem] leading-snug text-dim">{hint}</span>
  {/if}
</label>
