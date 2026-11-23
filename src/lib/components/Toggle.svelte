<script lang="ts">
  let {
    checked,
    label,
    disabled = false,
    type = 'submit',
    onclick,
  }: {
    checked: boolean;
    label: string;
    disabled?: boolean;
    type?: 'button' | 'submit';
    onclick?: (event: MouseEvent) => void;
  } = $props();
</script>

<button
  {type}
  class="switch"
  role="switch"
  aria-checked={checked}
  aria-label={label}
  {disabled}
  {onclick}
></button>
