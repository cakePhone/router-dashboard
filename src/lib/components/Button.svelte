<script lang="ts">
  import type { Snippet } from 'svelte';
  import { buttonVariants } from './ui/button-variants';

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
  class={buttonVariants(variant, size, className)}
  disabled={disabled || loading}
  aria-busy={loading}
  aria-label={ariaLabel}
  {title}
  {onclick}
>
  {#if loading}<span class="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden="true"></span>{/if}
  {@render children()}
</button>
