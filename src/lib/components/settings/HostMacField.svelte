<script lang="ts">
  import { untrack } from 'svelte';
  import type { Device } from '../../types';
  import { cn } from '../../utils/cn';
  import Field from '../ui/Field.svelte';

  let {
    hosts,
    value = '',
    name = 'mac',
    id,
    fillIpId,
    label = 'MAC address',
    placeholder = 'AA:BB:CC:DD:EE:FF',
    required = true,
    onValueChange,
  }: {
    hosts: Device[];
    value?: string;
    name?: string;
    id: string;
    fillIpId?: string;
    label?: string;
    placeholder?: string;
    required?: boolean;
    onValueChange?: (value: string) => void;
  } = $props();

  let wrapper: HTMLDivElement | undefined = $state();
  let inputEl: HTMLInputElement | undefined = $state();
  let query = $state(untrack(() => value));
  let open = $state(false);
  let activeIndex = $state(-1);

  const listId = $derived(`${id}-suggestions`);

  $effect(() => {
    query = value;
  });

  const connectedHosts = $derived.by(() => {
    const byMac = new Map<string, Device>();
    for (const host of hosts) {
      const mac = (host.mac ?? '').trim().toUpperCase();
      if (!mac) continue;
      if (host.active === false) continue;
      if (!byMac.has(mac)) byMac.set(mac, host);
    }
    return [...byMac.values()].sort((a, b) => {
      const aName = (a.hostname || a.mac).toLowerCase();
      const bName = (b.hostname || b.mac).toLowerCase();
      return aName.localeCompare(bName);
    });
  });

  const matches = $derived.by(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return connectedHosts.slice(0, 10);
    const compact = trimmed.replace(/[^a-z0-9]/g, '');
    return connectedHosts
      .filter((host) => {
        const mac = (host.mac ?? '').toLowerCase();
        const compactMac = mac.replace(/[^a-z0-9]/g, '');
        const hostname = (host.hostname ?? '').toLowerCase();
        const ip = (host.ip ?? '').toLowerCase();
        const macMatch =
          mac.includes(trimmed) || (compact.length > 0 && compactMac.includes(compact));
        return macMatch || hostname.includes(trimmed) || ip.includes(trimmed);
      })
      .slice(0, 10);
  });

  const showPopdown = $derived(open && (matches.length > 0 || query.trim().length > 0));

  function choose(host: Device) {
    query = host.mac.toUpperCase();
    onValueChange?.(query);
    open = false;
    activeIndex = -1;
    if (fillIpId && host.ip && host.ip !== '0.0.0.0') {
      const ipInput = document.getElementById(fillIpId) as HTMLInputElement | null;
      if (ipInput && !ipInput.disabled && !ipInput.readOnly) {
        ipInput.value = host.ip;
        ipInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
    inputEl?.focus();
  }

  function onInput(event: Event) {
    query = (event.currentTarget as HTMLInputElement).value;
    onValueChange?.(query);
    open = true;
    activeIndex = -1;
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      open = true;
      if (matches.length > 0) {
        activeIndex = activeIndex < matches.length - 1 ? activeIndex + 1 : 0;
      }
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      open = true;
      if (matches.length > 0) {
        activeIndex = activeIndex > 0 ? activeIndex - 1 : matches.length - 1;
      }
      return;
    }
    if (event.key === 'Enter') {
      if (open && activeIndex >= 0 && matches[activeIndex]) {
        event.preventDefault();
        choose(matches[activeIndex]);
      }
      return;
    }
    if (event.key === 'Escape') {
      open = false;
      activeIndex = -1;
    }
  }

  function onFocusOut(event: FocusEvent) {
    const next = event.relatedTarget as Node | null;
    if (next && wrapper?.contains(next)) return;
    if (!next) {
      // Pointer clicks on options use mousedown prevention; keep the popdown open
      // for the click while closing when focus leaves the field some other way.
      return;
    }
    open = false;
    activeIndex = -1;
  }

  function closeLater() {
    open = false;
    activeIndex = -1;
  }
</script>

<div class="relative min-w-0" bind:this={wrapper}>
  <Field {label}>
    <input
      bind:this={inputEl}
      class="w-full rounded-md border border-border bg-black/40 px-3 py-2.5 font-mono text-sm text-fg transition placeholder:text-dim focus:border-accent focus:bg-black/55 focus:outline-2 focus:outline-offset-1 focus:outline-accent"
      type="text"
      {name}
      {id}
      {placeholder}
      {required}
      value={query}
      role="combobox"
      aria-autocomplete="list"
      aria-expanded={showPopdown}
      aria-controls={listId}
      aria-activedescendant={activeIndex >= 0 && showPopdown ? `${listId}-${activeIndex}` : undefined}
      autocomplete="off"
      spellcheck="false"
      oninput={onInput}
      onfocus={() => (open = true)}
      onkeydown={onKeyDown}
      onfocusout={onFocusOut}
      onblur={() => {
        // If focus stays on the input after an option mousedown, the click still
        // fires; blur outside closes the list after a short grace period.
        queueMicrotask(() => {
          if (document.activeElement !== inputEl) closeLater();
        });
      }}
    />
  </Field>

  {#if showPopdown}
    <div
      class="absolute inset-x-0 top-[calc(100%+0.35rem)] z-40 grid max-h-[17rem] overflow-y-auto rounded-[0.7rem] border border-border bg-surface p-1.5 shadow-[0_16px_32px_rgb(0_0_0/0.38)] backdrop-blur-[45px]"
      id={listId}
      role="listbox"
      aria-label="Connected hosts"
    >
      {#if matches.length > 0}
        {#each matches as host, index (host.mac)}
          <button
            type="button"
            class={cn(
              'flex w-full items-center justify-between gap-3 rounded-[0.5rem] border border-transparent px-2 py-2 text-left text-fg transition max-[520px]:flex-col max-[520px]:items-start max-[520px]:gap-0.5',
              index === activeIndex && 'border-brand/30 bg-brand/10',
            )}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === activeIndex}
            onmousedown={(event) => event.preventDefault()}
            onclick={() => choose(host)}
            onmouseenter={() => (activeIndex = index)}
          >
            <span class="grid min-w-0 gap-[0.1rem]">
              <strong class="truncate text-[0.8rem] font-semibold">{host.hostname || 'Unnamed host'}</strong>
              <span class="font-mono text-[0.68rem] text-dim">{host.mac}</span>
            </span>
            <span class="flex-none font-mono text-[0.68rem] text-muted">{host.ip}</span>
          </button>
        {/each}
      {:else}
        <div class="px-2.5 py-2 text-[0.74rem] leading-[1.45] text-dim">
          No connected host matches “{query.trim()}”. A custom MAC address is still allowed.
        </div>
      {/if}
    </div>
  {/if}
</div>
