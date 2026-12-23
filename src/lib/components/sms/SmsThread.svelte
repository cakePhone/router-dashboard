<script lang="ts">
  import CheckCheck from 'lucide-svelte/icons/check-check';
  import ChevronLeft from 'lucide-svelte/icons/chevron-left';
  import FileText from 'lucide-svelte/icons/file-text';
  import MessageSquare from 'lucide-svelte/icons/message-square';
  import Pencil from 'lucide-svelte/icons/pencil';
  import Phone from 'lucide-svelte/icons/phone';
  import Send from 'lucide-svelte/icons/send';
  import Trash2 from 'lucide-svelte/icons/trash-2';
  import User from 'lucide-svelte/icons/user';
  import { enhanceAction } from '../../attachments';
  import Badge from '../Badge.svelte';
  import Button from '../Button.svelte';
  import ConfirmButton from '../ui/ConfirmButton.svelte';
  import EmptyState from '../ui/EmptyState.svelte';
  import RelativeTime from '../RelativeTime.svelte';
  import { formatDateTime } from '../../format';
  import { isPhoneAddress } from './conversations';
  import type { DraftSms, SentSms, SmsFolder } from './types';
  import type { SmsMessage } from '../../types';
  import { cn } from '../../utils/cn';

  let {
    folder,
    title,
    inboxMessages = [],
    sentItems = [],
    draftItems = [],
    unreadCount = 0,
    editingDraftId = null,
    onback,
    oncompose,
    oneditDraft,
    class: className = '',
  }: {
    folder: SmsFolder;
    title: string | null;
    inboxMessages?: SmsMessage[];
    sentItems?: SentSms[];
    draftItems?: DraftSms[];
    unreadCount?: number;
    editingDraftId?: number | null;
    onback: () => void;
    oncompose: () => void;
    oneditDraft: (item: DraftSms) => void;
    class?: string;
  } = $props();

  let scroller = $state<HTMLDivElement | null>(null);
  let previousKey: string | null | undefined = undefined;
  let previousCount = -1;

  const messageCount = $derived(
    folder === 'inbox' ? inboxMessages.length : folder === 'sent' ? sentItems.length : draftItems.length,
  );
  const heading = $derived(title ?? 'New message');
  const subtitle = $derived.by(() => {
    if (!title) return 'Compose a new SMS';
    const source = folder === 'inbox' ? 'Inbox' : folder === 'sent' ? 'Sent' : 'Drafts';
    const noun = folder === 'drafts' ? 'draft' : 'message';
    return `${source} · ${messageCount} ${noun}${messageCount === 1 ? '' : 's'}`;
  });

  $effect(() => {
    const currentKey = title;
    const currentCount = messageCount;
    if (!scroller) return;
    if (currentKey !== previousKey || currentCount > previousCount) {
      previousKey = currentKey;
      previousCount = currentCount;
      scroller.scrollTop = scroller.scrollHeight;
    }
  });
</script>

<div class={cn('flex min-h-0 flex-1 flex-col', className)}>
  <header class="flex flex-none items-center gap-2.5 border-b border-border bg-black/15 px-3 py-2.5 sm:px-3.5">
    <Button
      variant="ghost"
      size="icon"
      class="hidden max-[900px]:inline-flex"
      onclick={onback}
      ariaLabel="Back to conversations"
    >
      <ChevronLeft size={18} />
    </Button>

    <span
      class="grid size-9 flex-none place-items-center rounded-full border border-border bg-surface text-muted"
      aria-hidden="true"
    >
      {#if isPhoneAddress(title)}
        <Phone size={15} />
      {:else if title}
        <User size={15} />
      {:else}
        <MessageSquare size={15} />
      {/if}
    </span>

    <div class="grid min-w-0 flex-1 gap-0.5">
      <div class="flex min-w-0 items-center gap-2">
        <h2 class="truncate text-[0.95rem] font-medium" title={title ?? undefined}>{heading}</h2>
        {#if unreadCount > 0}
          <Badge tone="accent" dot>{unreadCount} unread</Badge>
        {/if}
      </div>
      <span class="truncate text-[0.68rem] text-dim">{subtitle}</span>
    </div>

    <Button
      variant="soft"
      size="sm"
      class="hidden max-[900px]:inline-flex"
      onclick={oncompose}
      ariaLabel="New message"
    >
      <Pencil size={14} /> New
    </Button>
  </header>

  <div bind:this={scroller} class="min-h-0 flex-1 overflow-y-auto bg-black/10 px-3 py-4 sm:px-4">
    {#if !title}
      <EmptyState
        title="Start a new message"
        description="Enter a phone number and write a message below, or pick a conversation from the list."
      >
        {#snippet icon()}<MessageSquare size={28} />{/snippet}
      </EmptyState>
    {:else if folder === 'inbox'}
      {#if inboxMessages.length === 0}
        <EmptyState description="No messages in this conversation.">
          {#snippet icon()}<MessageSquare size={28} />{/snippet}
        </EmptyState>
      {:else}
        <div class="grid gap-2.5">
          {#each inboxMessages as message (message.id)}
            <div class="flex justify-start">
              <article
                class={cn(
                  'max-w-[88%] rounded-[1.05rem] rounded-bl-[0.35rem] border px-3 py-2.5',
                  message.unread
                    ? 'border-brand/35 bg-brand/8'
                    : 'border-border bg-surface-soft/70',
                )}
              >
                <p class="whitespace-pre-wrap text-[0.86rem] leading-relaxed text-fg/95">
                  {message.content}
                </p>
                <div class="mt-2 flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-1.5">
                  <span
                    class="mr-auto text-[0.65rem] text-dim"
                    title={formatDateTime(message.receivedAt)}
                  >
                    <RelativeTime iso={message.receivedAt} /> · {formatDateTime(message.receivedAt)}
                  </span>
                  {#if message.unread}
                    <Badge tone="accent" dot>Unread</Badge>
                    <form method="POST" action="?/markRead" {@attach enhanceAction}>
                      <input type="hidden" name="id" value={message.id} />
                      <input type="hidden" name="page" value={message.page ?? ''} />
                      <input type="hidden" name="stack" value={message.stack ?? ''} />
                      <Button
                        variant="ghost"
                        size="sm"
                        type="submit"
                        class="px-2 text-[0.7rem]"
                        ariaLabel="Mark as read"
                      >
                        <CheckCheck size={14} /> Read
                      </Button>
                    </form>
                  {/if}
                  <form method="POST" action="?/delete" {@attach enhanceAction}>
                    <input type="hidden" name="id" value={message.id} />
                    <input type="hidden" name="page" value={message.page ?? ''} />
                    <input type="hidden" name="stack" value={message.stack ?? ''} />
                    <Button
                      variant="ghost"
                      size="sm"
                      type="submit"
                      class="px-2 text-[0.7rem]"
                      ariaLabel="Delete message"
                    >
                      <Trash2 size={14} /> Delete
                    </Button>
                  </form>
                </div>
              </article>
            </div>
          {/each}
        </div>
      {/if}
    {:else if folder === 'sent'}
      {#if sentItems.length === 0}
        <EmptyState description="No sent messages in this conversation.">
          {#snippet icon()}<Send size={28} />{/snippet}
        </EmptyState>
      {:else}
        <div class="grid gap-2.5">
          {#each sentItems as item, index (`${item.page}-${item.stack ?? item.id}-${index}`)}
            <div class="flex justify-end">
              <article
                class="max-w-[88%] rounded-[1.05rem] rounded-br-[0.35rem] border border-brand/30 bg-brand/10 px-3 py-2.5"
              >
                <p class="whitespace-pre-wrap text-[0.86rem] leading-relaxed text-fg/95">
                  {item.content}
                </p>
                <div class="mt-2 flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-1.5">
                  <span
                    class="mr-auto text-[0.65rem] text-dim"
                    title={item.sentAt ? formatDateTime(item.sentAt) : undefined}
                  >
                    {#if item.sentAt}
                      <RelativeTime iso={item.sentAt} /> · {formatDateTime(item.sentAt)}
                    {:else}
                      Sent time unavailable
                    {/if}
                  </span>
                  <form method="POST" action="?/deleteSent" {@attach enhanceAction}>
                    <input type="hidden" name="id" value={item.id} />
                    <input type="hidden" name="page" value={item.page} />
                    <input type="hidden" name="stack" value={item.stack ?? ''} />
                    <Button
                      variant="ghost"
                      size="sm"
                      type="submit"
                      class="px-2 text-[0.7rem]"
                      ariaLabel="Delete sent message"
                    >
                      <Trash2 size={14} /> Delete
                    </Button>
                  </form>
                </div>
              </article>
            </div>
          {/each}
        </div>
      {/if}
    {:else}
      {#if draftItems.length === 0}
        <EmptyState description="No drafts in this conversation.">
          {#snippet icon()}<FileText size={28} />{/snippet}
        </EmptyState>
      {:else}
        <div class="grid gap-2.5">
          {#each draftItems as item, index (`${item.page}-${item.stack ?? item.id}-${index}`)}
            <div class="flex justify-end">
              <article
                class={cn(
                  'max-w-[88%] rounded-[1.05rem] rounded-br-[0.35rem] border px-3 py-2.5',
                  editingDraftId === item.id
                    ? 'border-brand/50 bg-brand/10'
                    : 'border-dashed border-accent/45 bg-accent/5',
                )}
              >
                <div class="mb-1.5 flex flex-wrap items-center gap-2">
                  <Badge tone={editingDraftId === item.id ? 'accent' : 'neutral'} dot>
                    {editingDraftId === item.id ? 'Editing draft' : 'Draft'}
                  </Badge>
                  <span class="text-[0.66rem] text-dim">
                    To {item.to} · page {item.page}
                  </span>
                </div>
                <p class="whitespace-pre-wrap text-[0.86rem] leading-relaxed text-fg/95">
                  {item.content}
                </p>
                <div class="mt-2 flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-1.5">
                  <Button
                    variant="soft"
                    size="sm"
                    class="px-2 text-[0.7rem]"
                    onclick={() => oneditDraft(item)}
                    ariaLabel="Edit draft"
                  >
                    <Pencil size={14} /> Edit
                  </Button>
                  <form method="POST" action="?/sendDraft" {@attach enhanceAction}>
                    <input type="hidden" name="id" value={item.id} />
                    <input type="hidden" name="page" value={item.page} />
                    <input type="hidden" name="stack" value={item.stack ?? ''} />
                    <input type="hidden" name="phone" value={item.to} />
                    <input type="hidden" name="message" value={item.content} />
                    <ConfirmButton
                      variant="soft"
                      size="sm"
                      title="Send draft?"
                      message={`Send this draft to ${item.to}?`}
                      confirmLabel="Send"
                      ariaLabel="Send draft"
                    >
                      <Send size={14} /> Send
                    </ConfirmButton>
                  </form>
                  <form method="POST" action="?/deleteDraft" {@attach enhanceAction}>
                    <input type="hidden" name="id" value={item.id} />
                    <input type="hidden" name="page" value={item.page} />
                    <input type="hidden" name="stack" value={item.stack ?? ''} />
                    <ConfirmButton
                      variant="ghost"
                      size="sm"
                      title="Delete draft?"
                      message={`Delete draft to ${item.to}?`}
                      confirmLabel="Delete"
                      ariaLabel="Delete draft"
                    >
                      <Trash2 size={14} /> Delete
                    </ConfirmButton>
                  </form>
                </div>
              </article>
            </div>
          {/each}
        </div>
      {/if}
    {/if}
  </div>
</div>
