<script lang="ts">
  import { Switch } from 'bits-ui';
  import { cn } from '../utils/cn';

  let {
    checked = $bindable(false),
    label,
    disabled = false,
    type = 'submit',
    onclick,
    class: className = '',
  }: {
    checked?: boolean;
    label: string;
    disabled?: boolean;
    type?: 'button' | 'submit';
    onclick?: (event: MouseEvent) => void;
    class?: string;
  } = $props();
</script>

<Switch.Root
  bind:checked
  {disabled}
  {type}
  {onclick}
  aria-label={label}
  class={cn(
    'relative inline-flex h-[26px] w-[46px] shrink-0 items-center rounded-full border border-border-strong bg-black/40 p-0 transition-colors before:absolute before:-inset-x-2 before:-inset-y-2.5 before:content-[""] data-[state=checked]:border-brand data-[state=checked]:bg-brand disabled:opacity-50',
    className,
  )}
>
  <Switch.Thumb
    class="pointer-events-none block size-[18px] translate-x-[3px] rounded-full bg-muted transition-transform data-[state=checked]:translate-x-[23px] data-[state=checked]:bg-white"
  />
</Switch.Root>
