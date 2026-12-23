<script lang="ts">
  import ChevronLeft from 'lucide-svelte/icons/chevron-left';
  import ChevronRight from 'lucide-svelte/icons/chevron-right';
  import FileText from 'lucide-svelte/icons/file-text';
  import Inbox from 'lucide-svelte/icons/inbox';
  import Pencil from 'lucide-svelte/icons/pencil';
  import Phone from 'lucide-svelte/icons/phone';
  import Send from 'lucide-svelte/icons/send';
  import User from 'lucide-svelte/icons/user';
  import Banner from '../Banner.svelte';
  import Button from '../Button.svelte';
  import EmptyState from '../ui/EmptyState.svelte';
  import SearchInput from '../ui/SearchInput.svelte';
  import SegmentedControl from '../ui/SegmentedControl.svelte';
  import RelativeTime from '../RelativeTime.svelte';
  import { isPhoneAddress, type ConversationListItem } from './conversations';
  import type { SmsFilter, SmsFolder } from './types';
  import type { ApiError } from '../../types';
  import { cn } from '../../utils/cn';

  let {
    folder,
    query = $bindable(''),
    filter = $bindable<SmsFilter>('all'),
    conversations,
    selectedKey,
    unread = 0,
    sentTotal = 0,
    draftTotal = 0,
    hrefs,
    onselect,
    oncompose,
    loading = false,
    loadingLabel = 'Loading conversations…',
    error = null,
    summary,
    emptyDescription,
    page = 1,
    totalPages = 1,
    pageHref,
    pageLabel = 'Messages pages',
  }: {
    folder: SmsFolder;
    query?: string;
    filter?: SmsFilter;
    conversations: ConversationListItem[];
    selectedKey: string | null;
    unread?: number;
    sentTotal?: number;
    draftTotal?: number;
    hrefs: Record<SmsFolder, string>;
    onselect: (key: string) => void;
    oncompose: () => void;
    loading?: boolean;
    loadingLabel?: string;
    error?: ApiError | null;
    summary?: string;
    emptyDescription: string;
    page?: number;
    totalPages?: number;
    pageHref: (page: number) => string;
    pageLabel?: string;
  } = $props();

  const folderTitle = $derived(
    folder === 'inbox' ? 'Inbox' : folder === 'sent' ? 'Sent' : 'Drafts',
  );

  const searchPlaceholder = $derived(
    folder === 'inbox'
      ? 'Search sender or content'
      : folder === 'sent'
        ? 'Search sent messages'
        : 'Search drafts',
  );

  const pagerButton =
    'inline-flex items-center gap-1 rounded-[0.55rem] border border-border bg-surface-soft/55 px-2.5 py-1.5 text-[0.74rem] text-muted transition hover:border-brand/35 hover:text-fg';

  function tabClass(active: boolean): string {
    return cn(
      'inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-[0.5rem] px-2 py-1.5 text-[0.74rem] font-semibold text-dim transition hover:text-fg',
      active && 'bg-brand/12 text-fg',
    );
  }

  function previewText(value: string): string {
    return value.replace(/\s+/g, ' ').trim() || 'No content';
  }
</script>

<header class="flex flex-none items-center justify-between gap-2 px-3.5 pt-3.5 pb-2.5">
  <div class="grid min-w-0 gap-0.5">
    <span class="font-mono text-[0.66rem] font-bold uppercase tracking-[0.12em] text-brand">
      Mailbox
    </span>
    <h2 class="truncate text-[1.05rem] font-medium">{folderTitle}</h2>
  </div>
  <Button variant="soft" size="sm" onclick={oncompose} ariaLabel="New message">
    <Pencil size={14} /> New
  </Button>
</header>

<div class="flex-none px-3 pb-2.5">
  <nav
    class="flex gap-[0.2rem] rounded-[0.7rem] border border-border bg-surface-soft/70 p-[0.2rem]"
    aria-label="SMS folders"
  >
    <a
      class={tabClass(folder === 'inbox')}
      href={hrefs.inbox}
      aria-current={folder === 'inbox' ? 'page' : undefined}
    >
      <Inbox size={14} /> Inbox
      {#if unread > 0}
        <span class="rounded-full bg-brand px-1.5 py-0.5 font-mono text-[0.6rem] leading-none text-white">
          {unread}
        </span>
      {/if}
    </a>
    <a
      class={tabClass(folder === 'sent')}
      href={hrefs.sent}
      aria-current={folder === 'sent' ? 'page' : undefined}
    >
      <Send size={14} /> Sent
      {#if sentTotal > 0}
        <span class="font-mono text-[0.62rem] leading-none text-dim">{sentTotal}</span>
      {/if}
    </a>
    <a
      class={tabClass(folder === 'drafts')}
      href={hrefs.drafts}
      aria-current={folder === 'drafts' ? 'page' : undefined}
    >
      <FileText size={14} /> Drafts
      {#if draftTotal > 0}
        <span class="font-mono text-[0.62rem] leading-none text-dim">{draftTotal}</span>
      {/if}
    </a>
  </nav>
</div>

<div class="grid flex-none gap-2 border-t border-border px-3 py-2.5">
  <SearchInput
    bind:value={query}
    placeholder={searchPlaceholder}
    ariaLabel="Search messages"
    class="min-w-0"
  />
  {#if folder === 'inbox'}
    <SegmentedControl
      value={filter}
      onchange={(value) => (filter = value as SmsFilter)}
      ariaLabel="Filter messages"
      class="grid w-full grid-cols-2"
      items={[
        { value: 'all', label: 'All' },
        { value: 'unread', label: 'Unread' },
      ]}
    />
  {/if}
</div>

{#if summary || error}
  <div class="grid flex-none gap-2 border-t border-border px-3 py-2">
    {#if summary}
      <span class="text-[0.7rem] text-dim">{summary}</span>
    {/if}
    {#if error}
      <Banner tone="danger" class="mb-0">
        <strong>{error.message}</strong>
        {#if error.hint}<span class="text-dim">{error.hint}</span>{/if}
      </Banner>
    {/if}
  </div>
{/if}

<div class="min-h-0 flex-1 overflow-y-auto p-2">
  {#if loading}
    <EmptyState description={loadingLabel}>
      {#snippet icon()}
        {#if folder === 'sent'}
          <Send size={28} />
        {:else}
          <FileText size={28} />
        {/if}
      {/snippet}
    </EmptyState>
  {:else if conversations.length === 0}
    <EmptyState description={emptyDescription}>
      {#snippet icon()}
        {#if folder === 'inbox'}
          <Inbox size={28} />
        {:else if folder === 'sent'}
          <Send size={28} />
        {:else}
          <FileText size={28} />
        {/if}
      {/snippet}
    </EmptyState>
  {:else}
    <div class="grid gap-1">
      {#each conversations as item (item.key)}
        <button
          type="button"
          class={cn(
            'grid w-full grid-cols-[auto_minmax(0,1fr)] items-start gap-2.5 rounded-[0.85rem] border px-2.5 py-2.5 text-left transition',
            selectedKey === item.key
              ? 'border-brand/40 bg-brand/10'
              : item.unreadCount > 0
                ? 'border-transparent bg-white/[0.04] hover:border-border hover:bg-white/6'
                : 'border-transparent hover:border-border hover:bg-white/5',
          )}
          onclick={() => onselect(item.key)}
          aria-current={selectedKey === item.key ? 'true' : undefined}
        >
          <span
            class="grid size-9 flex-none place-items-center rounded-full border border-border bg-surface text-muted"
            aria-hidden="true"
          >
            {#if isPhoneAddress(item.key)}
              <Phone size={15} />
            {:else}
              <User size={15} />
            {/if}
          </span>

          <span class="grid min-w-0 gap-0.5">
            <span class="flex min-w-0 items-center gap-2">
              <strong
                class={cn(
                  'truncate text-[0.84rem]',
                  item.unreadCount > 0 ? 'font-semibold text-fg' : 'font-medium text-fg/90',
                )}
                title={item.key}
              >
                {item.key}
              </strong>
              <span class="ml-auto flex-none text-[0.66rem] text-dim">
                {#if item.timeIso}
                  <RelativeTime iso={item.timeIso} />
                {:else if item.meta}
                  {item.meta}
                {/if}
              </span>
            </span>
            <span class="flex min-w-0 items-center gap-2">
              <span
                class={cn(
                  'truncate text-[0.75rem]',
                  item.unreadCount > 0 ? 'text-muted' : 'text-dim',
                )}
                title={item.preview}
              >
                {previewText(item.preview)}
              </span>
              {#if item.unreadCount > 0}
                <span
                  class="ml-auto inline-flex min-w-[1.25rem] flex-none items-center justify-center rounded-full bg-brand px-1.5 py-0.5 font-mono text-[0.6rem] font-semibold leading-none text-white"
                  aria-label={`${item.unreadCount} unread`}
                >
                  {item.unreadCount}
                </span>
              {/if}
            </span>
          </span>
        </button>
      {/each}
    </div>
  {/if}
</div>

{#if totalPages > 1}
  <nav
    class="flex flex-none items-center justify-between gap-2 border-t border-border bg-black/15 px-2.5 py-2.5"
    aria-label={pageLabel}
  >
    {#if page > 1}
      <a class={pagerButton} href={pageHref(page - 1)} rel="prev">
        <ChevronLeft size={14} /> Previous
      </a>
    {:else}
      <span class={cn(pagerButton, 'pointer-events-none opacity-40')}>
        <ChevronLeft size={14} /> Previous
      </span>
    {/if}
    <span class="text-center text-[0.72rem] text-dim">Page {page} of {totalPages}</span>
    {#if page < totalPages}
      <a class={pagerButton} href={pageHref(page + 1)} rel="next">
        Next <ChevronRight size={14} />
      </a>
    {:else}
      <span class={cn(pagerButton, 'pointer-events-none opacity-40')}>
        Next <ChevronRight size={14} />
      </span>
    {/if}
  </nav>
{/if}
