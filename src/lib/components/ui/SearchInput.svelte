<script lang="ts">
  import Search from 'lucide-svelte/icons/search';
  import { cn } from '../../utils/cn';
  import Input from './Input.svelte';

  let {
    value = $bindable(''),
    placeholder = 'Search…',
    ariaLabel,
    class: className = '',
  }: {
    value?: string;
    placeholder?: string;
    ariaLabel?: string;
    class?: string;
  } = $props();
</script>

<label class={cn('relative min-w-[220px] flex-1', className)}>
  <Search
    size={16}
    class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-dim"
    aria-hidden="true"
  />
  <Input
    type="search"
    class="pl-9"
    {placeholder}
    aria-label={ariaLabel ?? placeholder}
    bind:value
  />
</label>
