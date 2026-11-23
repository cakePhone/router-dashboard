<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    children,
    variant = 'ghost',
    size = 'md',
    type = 'button',
    disabled = false,
    loading = false,
    class: className = '',
    onclick,
    title,
    ariaLabel,
  }: {
    children: Snippet;
    variant?: 'primary' | 'ghost' | 'soft' | 'danger';
    size?: 'sm' | 'md' | 'lg' | 'icon';
    type?: 'button' | 'submit' | 'reset';
    disabled?: boolean;
    loading?: boolean;
    class?: string;
    onclick?: (event: MouseEvent) => void;
    title?: string;
    ariaLabel?: string;
  } = $props();
</script>

<button
  {type}
  class="btn btn-{variant} btn-{size} {className}"
  disabled={disabled || loading}
  aria-busy={loading}
  aria-label={ariaLabel}
  {title}
  {onclick}
>
  {#if loading}<span class="spinner" aria-hidden="true"></span>{/if}
  {@render children()}
</button>
