<script lang="ts">
  import { refreshAll } from '$app/navigation';
  import { untrack } from 'svelte';
  import { enhanceAction, enhanceAttachment } from '../../lib/attachments';
  import CheckCheck from 'lucide-svelte/icons/check-check';
  import ChevronLeft from 'lucide-svelte/icons/chevron-left';
  import ChevronRight from 'lucide-svelte/icons/chevron-right';
  import FileText from 'lucide-svelte/icons/file-text';
  import Inbox from 'lucide-svelte/icons/inbox';
  import Pencil from 'lucide-svelte/icons/pencil';
  import Phone from 'lucide-svelte/icons/phone';
  import Send from 'lucide-svelte/icons/send';
  import Signal from 'lucide-svelte/icons/signal';
  import Trash2 from 'lucide-svelte/icons/trash-2';
  import User from 'lucide-svelte/icons/user';
  import Badge from '../../lib/components/Badge.svelte';
  import Banner from '../../lib/components/Banner.svelte';
  import Button from '../../lib/components/Button.svelte';
  import ErrorState from '../../lib/components/ErrorState.svelte';
  import GlassPanel from '../../lib/components/GlassPanel.svelte';
  import PageHeader from '../../lib/components/PageHeader.svelte';
  import EmptyState from '../../lib/components/ui/EmptyState.svelte';
  import Field from '../../lib/components/ui/Field.svelte';
  import Input from '../../lib/components/ui/Input.svelte';
  import Note from '../../lib/components/ui/Note.svelte';
  import PanelHeader from '../../lib/components/ui/PanelHeader.svelte';
  import SearchInput from '../../lib/components/ui/SearchInput.svelte';
  import SegmentedControl from '../../lib/components/ui/SegmentedControl.svelte';
  import Textarea from '../../lib/components/ui/Textarea.svelte';
  import { buttonVariants } from '../../lib/components/ui/button-variants';
  import ConfirmButton from '../../lib/components/ui/ConfirmButton.svelte';
  import { cn } from '../../lib/utils/cn';
  import PageLoading from '../../lib/components/PageLoading.svelte';
  import RelativeTime from '../../lib/components/RelativeTime.svelte';
  import SmsSettingsPanel from '../../lib/components/sms/SmsSettingsPanel.svelte';
  import type {
    DraftSms,
    SentSms,
    SmsConfig,
    SmsPageData,
  } from '../../lib/components/sms/types';
  import { useActionToast } from '../../lib/action-feedback.svelte';
  import { formatDateTime } from '../../lib/format';
  import { liveStore } from '../../lib/live.svelte';
  import { PromiseResource } from '../../lib/promise-resource.svelte';
  import { createTopicResource } from '../../lib/realtime.svelte';
  import { REALTIME_TOPICS } from '../../lib/realtime/protocol';
  import type { ApiError, Result, RouterSnapshot, SmsMessage } from '../../lib/types';
  import type { PageProps } from './$types';

  let { data, form }: PageProps = $props();

  type ActionData = {
    success?: string;
    error?: ApiError;
    action?: string;
    ussd?: string;
    draftId?: number | null;
  };
  type Filter = 'all' | 'unread';
  type Folder = 'inbox' | 'sent' | 'drafts';
  type SentLoad = SmsPageData<SentSms> & { error: ApiError | null };
  type DraftLoad = SmsPageData<DraftSms> & { error: ApiError | null };
  type SettingsLoad = { settings: SmsConfig | null; error: ApiError | null };

  let query = $state('');
  let filter = $state<Filter>('all');
  let phone = $state('');
  let draft = $state('');
  let editingDraft = $state<DraftSms | null>(null);
  let command = $state('*#100#');
  let sending = $state(false);
  let ussdPending = $state(false);
  let ussdResponse = $state<string | null>(null);
  let handledForm: ActionData | null = null;

  const enhanceSend = enhanceAttachment(() => {
    sending = true;
    return async ({ update }) => {
      await update();
      sending = false;
    };
  });

  const enhanceUssd = enhanceAttachment(() => {
    ussdPending = true;
    return async ({ update }) => {
      await update();
      ussdPending = false;
    };
  });

  function messageKey(message: SmsMessage): string {
    return `${message.from}\u0000${message.receivedAt}\u0000${message.content}`;
  }

  function dedupeMessages(items: SmsMessage[]): SmsMessage[] {
    const seen = new Set<string>();
    const unique: SmsMessage[] = [];
    for (const message of items) {
      const key = messageKey(message);
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(message);
    }
    return unique.length === items.length ? items : unique;
  }

  function mergeMessages(base: SmsMessage[], incoming: SmsMessage[]): SmsMessage[] {
    const seen = new Set(base.map(messageKey));
    const additions: SmsMessage[] = [];
    for (const message of incoming) {
      const key = messageKey(message);
      if (seen.has(key)) continue;
      seen.add(key);
      additions.push(message);
    }
    if (additions.length === 0) return base;
    return [...additions, ...base];
  }

  const messagesResource = createTopicResource<SmsMessage[]>(
    REALTIME_TOPICS.smsMessages,
    () => data.messages.then((result) => result.messages),
  );
  const messagesLoad = new PromiseResource<Awaited<PageProps['data']['messages']>>();
  $effect(() => messagesLoad.track(data.messages));
  const messagesLoadResult = $derived(messagesLoad.value);
  const messagesResult = $derived(messagesResource.value);

  const serverSnapshot = new PromiseResource<Result<RouterSnapshot>>();
  $effect(() => serverSnapshot.track(data.snapshot));
  const snapshotResult = $derived(serverSnapshot.value);
  const snapshot = $derived(
    liveStore.snapshot ?? (snapshotResult?.ok ? snapshotResult.data : null),
  );

  let inboxMessages = $state<SmsMessage[] | null>(null);
  $effect(() => {
    if (messagesResult !== null) inboxMessages = dedupeMessages(messagesResult);
  });
  const inboxReady = $derived(inboxMessages !== null);
  let lastSnapshotMessages: SmsMessage[] | null = null;
  $effect(() => {
    const latest = snapshot?.sms?.latest;
    if (!latest || latest.length === 0 || !inboxReady) return;
    if (latest === lastSnapshotMessages) return;
    const current = untrack(() => inboxMessages);
    if (current === null) return;
    lastSnapshotMessages = latest;
    const merged = mergeMessages(current, latest);
    if (merged !== current) inboxMessages = merged;
  });
  const messages = $derived(inboxMessages ?? []);
  const messagesError = $derived.by((): ApiError | null => {
    if (messagesResource.error) {
      return {
        code: 'network',
        message:
          messagesResource.error instanceof Error
            ? messagesResource.error.message
            : 'Could not load messages.',
      };
    }
    if (messages.length > 0) return null;
    if (messagesLoadResult?.error) return messagesLoadResult.error;
    return null;
  });
  const unread = $derived(messages.filter((message) => message.unread).length);

  const folder = $derived.by((): Folder =>
    data.folder === 'sent' || data.folder === 'drafts' ? data.folder : 'inbox',
  );

  const sentResource = createTopicResource<SentLoad>(
    REALTIME_TOPICS.smsSent,
    () => data.sent as Promise<SentLoad>,
  );
  const sentResult = $derived(sentResource.value);
  const sentItems = $derived(sentResult?.items ?? []);
  const sentTotal = $derived(sentResult?.total ?? 0);
  const sentPage = $derived(sentResult?.page ?? 1);
  const sentTotalPages = $derived(sentResult?.totalPages ?? 1);
  const sentError = $derived.by((): ApiError | null => {
    if (sentResult?.error) return sentResult.error;
    if (sentResource.error) {
      return {
        code: 'network',
        message:
          sentResource.error instanceof Error
            ? sentResource.error.message
            : 'Could not load sent messages.',
      };
    }
    return null;
  });
  const sentLoading = $derived(sentResource.loading && sentResult === null);

  const draftsResource = createTopicResource<DraftLoad>(
    REALTIME_TOPICS.smsDrafts,
    () => data.drafts as Promise<DraftLoad>,
  );
  const draftsResult = $derived(draftsResource.value);
  const draftItems = $derived(draftsResult?.items ?? []);
  const draftTotal = $derived(draftsResult?.total ?? 0);
  const draftPage = $derived(draftsResult?.page ?? 1);
  const draftTotalPages = $derived(draftsResult?.totalPages ?? 1);
  const draftsError = $derived.by((): ApiError | null => {
    if (draftsResult?.error) return draftsResult.error;
    if (draftsResource.error) {
      return {
        code: 'network',
        message:
          draftsResource.error instanceof Error
            ? draftsResource.error.message
            : 'Could not load drafts.',
      };
    }
    return null;
  });
  const draftsLoading = $derived(draftsResource.loading && draftsResult === null);

  const settingsResource = createTopicResource<SmsConfig | null>(
    REALTIME_TOPICS.smsSettings,
    () => data.settings.then((result) => result.settings),
  );
  const settingsLoad = new PromiseResource<SettingsLoad>();
  $effect(() => settingsLoad.track(data.settings));
  const settingsLoadResult = $derived(settingsLoad.value);
  const smsSettings = $derived(settingsResource.value);
  const settingsError = $derived.by((): ApiError | null => {
    if (settingsResource.error) {
      return {
        code: 'network',
        message:
          settingsResource.error instanceof Error
            ? settingsResource.error.message
            : 'Could not load SMS settings.',
      };
    }
    if (smsSettings !== null) return null;
    if (settingsLoadResult?.error) return settingsLoadResult.error;
    return null;
  });
  const settingsLoading = $derived(settingsResource.loading && smsSettings === null);

  const charCount = $derived(draft.length);
  const gsm7 =
    /^[@£$¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./:;<=>?¡ÄÖÑÜ§¿äöñüà^{}[~\]|\\\n\r A-Za-z0-9]*$/;
  const unicodeDraft = $derived(draft.length > 0 && !gsm7.test(draft));
  const segments = $derived(
    draft.length === 0
      ? 0
      : draft.length <= (unicodeDraft ? 70 : 160)
        ? 1
        : Math.ceil(draft.length / (unicodeDraft ? 67 : 153)),
  );
  const encodingLabel = $derived(unicodeDraft ? 'UCS-2' : 'GSM-7');

  const filtered = $derived.by(() => {
    const q = query.trim().toLowerCase();
    return messages.filter((message) => {
      const matchesFilter = filter === 'all' || message.unread;
      const matchesQuery =
        !q || `${message.from} ${message.content}`.toLowerCase().includes(q);
      return matchesFilter && matchesQuery;
    });
  });

  useActionToast(() => form as ActionData | null);

  $effect(() => {
    const action = form as ActionData | null;
    if (!action || action === handledForm) return;
    handledForm = action;
    if (action.ussd) ussdResponse = action.ussd;
    if (
      action.success &&
      (action.action === 'send' || action.action === 'saveDraft')
    ) {
      draft = '';
      phone = '';
      editingDraft = null;
    }
    if (
      action.success &&
      (action.action === 'sendDraft' || action.action === 'deleteDraft') &&
      typeof action.draftId === 'number' &&
      editingDraft?.id === action.draftId
    ) {
      draft = '';
      phone = '';
      editingDraft = null;
    }
  });

  function folderHref(
    nextFolder: Folder,
    pages: { sentPage?: number; draftPage?: number } = {},
  ): string {
    const params = new URLSearchParams();
    if (nextFolder !== 'inbox') params.set('folder', nextFolder);
    if (pages.sentPage && pages.sentPage > 1) params.set('sentPage', String(pages.sentPage));
    if (pages.draftPage && pages.draftPage > 1) {
      params.set('draftPage', String(pages.draftPage));
    }
    const queryString = params.toString();
    return queryString ? `/sms?${queryString}` : '/sms';
  }

  function editDraft(item: DraftSms) {
    editingDraft = item;
    phone = item.to;
    draft = item.content;
    if (typeof document !== 'undefined') {
      document.getElementById('sms-composer-message')?.focus();
    }
  }

  function cancelDraftEdit() {
    editingDraft = null;
    phone = '';
    draft = '';
  }

  const pagerButton =
    'inline-flex items-center gap-1 rounded-[0.55rem] border border-border bg-surface-soft/55 px-2.5 py-1.5 text-[0.74rem] text-muted transition hover:border-brand/35 hover:text-fg';
  const chipClass =
    'rounded-full border border-border bg-surface-soft/70 px-2.5 py-1.5 text-[0.72rem] text-muted transition hover:border-brand/35 hover:text-brand';
  const templates = ['On my way', 'Call me when you can', 'Thank you!'];
</script>

<svelte:head>
  <title>Messages · Router Dashboard</title>
</svelte:head>

<PageHeader
  eyebrow="LTE"
  title="Messages"
  description="Read, send and manage SMS over the router's LTE modem, plus a USSD console for carrier services."
>
  {#snippet meta()}
    <Badge tone={unread > 0 ? 'warn' : 'neutral'} dot>{unread} unread</Badge>
    {#if snapshot?.mode === 'mock'}
      <Badge tone="violet">Demo data</Badge>
    {/if}
  {/snippet}
</PageHeader>

{#if messagesResource.loading && !messagesResult}
  <PageLoading label="Loading messages…" panels={3} />
{:else if messagesError && messages.length === 0}
  <ErrorState error={messagesError} onRetry={() => { void refreshAll(); }} />
{:else}
  {#if messagesError}
    <Banner tone="danger">
      <strong>{messagesError.message}</strong>
      {#if messagesError.hint}<span class="text-dim">{messagesError.hint}</span>{/if}
    </Banner>
  {/if}

  <div class="grid grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] items-start gap-4 max-[1000px]:grid-cols-1">
    <GlassPanel padding="lg">
      <PanelHeader
        eyebrow="Mailbox"
        title={folder === 'inbox' ? 'Received messages' : folder === 'sent' ? 'Sent messages' : 'Drafts'}
      >
        {#snippet actions()}
          {#if folder === 'inbox'}
            <Badge tone={unread > 0 ? 'warn' : 'neutral'} dot>{unread} unread</Badge>
          {:else if folder === 'sent'}
            <Badge tone="neutral">{sentTotal} sent</Badge>
          {:else}
            <Badge tone="neutral">{draftTotal} drafts</Badge>
          {/if}
        {/snippet}
      </PanelHeader>

      <nav
        class="mb-3.5 flex gap-[0.2rem] rounded-[0.7rem] border border-border bg-surface-soft/70 p-[0.2rem]"
        aria-label="SMS folders"
      >
        <a
          class={cn(
            'inline-flex flex-1 items-center justify-center gap-[0.35rem] rounded-[0.5rem] px-2.5 py-1.5 text-[0.78rem] font-semibold text-dim transition hover:text-fg',
            folder === 'inbox' && 'bg-brand/12 text-fg',
          )}
          href={folderHref('inbox')}
          aria-current={folder === 'inbox' ? 'page' : undefined}
        >
          <Inbox size={14} /> Inbox
        </a>
        <a
          class={cn(
            'inline-flex flex-1 items-center justify-center gap-[0.35rem] rounded-[0.5rem] px-2.5 py-1.5 text-[0.78rem] font-semibold text-dim transition hover:text-fg',
            folder === 'sent' && 'bg-brand/12 text-fg',
          )}
          href={folderHref('sent')}
          aria-current={folder === 'sent' ? 'page' : undefined}
        >
          <Send size={14} /> Sent
        </a>
        <a
          class={cn(
            'inline-flex flex-1 items-center justify-center gap-[0.35rem] rounded-[0.5rem] px-2.5 py-1.5 text-[0.78rem] font-semibold text-dim transition hover:text-fg',
            folder === 'drafts' && 'bg-brand/12 text-fg',
          )}
          href={folderHref('drafts')}
          aria-current={folder === 'drafts' ? 'page' : undefined}
        >
          <FileText size={14} /> Drafts
        </a>
      </nav>

      {#if folder === 'inbox'}
        <div class="mb-3.5 flex flex-wrap items-center justify-between gap-3 max-[640px]:flex-col max-[640px]:items-stretch">
          <SearchInput bind:value={query} placeholder="Search sender or content" ariaLabel="Search messages" />

          <SegmentedControl
            value={filter}
            onchange={(value) => (filter = value as Filter)}
            ariaLabel="Filter messages"
            class="max-sm:grid max-sm:w-full max-sm:grid-cols-2"
            items={[
              { value: 'all', label: 'All' },
              { value: 'unread', label: 'Unread' },
            ]}
          />
        </div>

        {#if filtered.length === 0}
          <EmptyState
            description={query
              ? 'No messages match this search.'
              : filter === 'unread'
                ? 'No unread messages.'
                : 'The SIM inbox is empty.'}
          >
            {#snippet icon()}<Inbox size={28} />{/snippet}
          </EmptyState>
        {:else}
          <div class="grid gap-[0.6rem]">
            {#each filtered as message (message.id)}
              <article
                class={cn(
                  'rounded-[0.9rem] border border-l-[3px] border-border bg-surface-soft/55 p-3.5',
                  message.unread && 'border-l-brand bg-brand/5',
                )}
              >
                <div class="flex items-start justify-between gap-3">
                  <div class="flex min-w-0 items-center gap-[0.55rem]">
                    <span
                      class="grid size-[30px] flex-none place-items-center rounded-[0.6rem] border border-border bg-surface text-muted"
                    >
                      {#if /^\+?\d/.test(message.from)}
                        <Phone size={15} />
                      {:else}
                        <User size={15} />
                      {/if}
                    </span>
                    <div class="grid min-w-0">
                      <strong class="truncate text-[0.88rem]" title={message.from}>{message.from}</strong>
                      <span class="text-[0.7rem] text-dim" title={formatDateTime(message.receivedAt)}>
                        <RelativeTime iso={message.receivedAt} /> · {formatDateTime(message.receivedAt)}
                      </span>
                    </div>
                  </div>
                  {#if message.unread}<Badge tone="accent" dot>Unread</Badge>{/if}
                </div>

                <p class="mt-[0.55rem] mb-[0.65rem] whitespace-pre-wrap text-[0.88rem] text-muted">
                  {message.content}
                </p>

                <div class="flex flex-wrap gap-[0.4rem]">
                  {#if message.unread}
                    <form method="POST" action="?/markRead" {@attach enhanceAction}>
                      <input type="hidden" name="id" value={message.id} />
                      <input type="hidden" name="page" value={message.page ?? ''} />
                      <input type="hidden" name="stack" value={message.stack ?? ''} />
                      <Button variant="ghost" size="sm" type="submit" ariaLabel="Mark as read">
                        <CheckCheck size={14} /> Read
                      </Button>
                    </form>
                  {/if}
                  <form method="POST" action="?/delete" {@attach enhanceAction}>
                    <input type="hidden" name="id" value={message.id} />
                    <input type="hidden" name="page" value={message.page ?? ''} />
                    <input type="hidden" name="stack" value={message.stack ?? ''} />
                    <Button variant="ghost" size="sm" type="submit" ariaLabel="Delete message">
                      <Trash2 size={14} /> Delete
                    </Button>
                  </form>
                </div>
              </article>
            {/each}
          </div>
        {/if}
      {:else if folder === 'sent'}
        <div class="mb-3.5 flex flex-wrap items-center justify-between gap-3">
          <span class="text-[0.76rem] text-dim">
            Page {sentPage} of {sentTotalPages} · {sentTotal} total
          </span>
        </div>

        {#if sentError}
          <Banner tone="danger">
            <strong>{sentError.message}</strong>
            {#if sentError.hint}<span class="text-dim">{sentError.hint}</span>{/if}
          </Banner>
        {/if}

        {#if sentLoading}
          <EmptyState description="Loading sent messages…">
            {#snippet icon()}<Send size={28} />{/snippet}
          </EmptyState>
        {:else if sentItems.length === 0}
          <EmptyState
            description={sentError ? 'Sent messages could not be loaded.' : 'The router outbox is empty.'}
          >
            {#snippet icon()}<Send size={28} />{/snippet}
          </EmptyState>
        {:else}
          <div class="grid gap-[0.6rem]">
            {#each sentItems as item, index (`${item.page}-${item.stack ?? item.id}-${index}`)}
              <article class="rounded-[0.9rem] border border-l-[3px] border-border border-l-brand/55 bg-surface-soft/55 p-3.5">
                <div class="flex items-start justify-between gap-3">
                  <div class="flex min-w-0 items-center gap-[0.55rem]">
                    <span
                      class="grid size-[30px] flex-none place-items-center rounded-[0.6rem] border border-border bg-surface text-muted"
                    >
                      <Send size={15} />
                    </span>
                    <div class="grid min-w-0">
                      <strong class="truncate text-[0.88rem]" title={item.to}>To {item.to}</strong>
                      <span class="text-[0.7rem] text-dim" title={item.sentAt ? formatDateTime(item.sentAt) : undefined}>
                        {#if item.sentAt}
                          <RelativeTime iso={item.sentAt} /> · {formatDateTime(item.sentAt)}
                        {:else}
                          Sent time unavailable
                        {/if}
                      </span>
                    </div>
                  </div>
                </div>

                <p class="mt-[0.55rem] mb-[0.65rem] whitespace-pre-wrap text-[0.88rem] text-muted">
                  {item.content}
                </p>

                <div class="flex flex-wrap gap-[0.4rem]">
                  <form method="POST" action="?/deleteSent" {@attach enhanceAction}>
                    <input type="hidden" name="id" value={item.id} />
                    <input type="hidden" name="page" value={item.page} />
                    <input type="hidden" name="stack" value={item.stack ?? ''} />
                    <Button variant="ghost" size="sm" type="submit" ariaLabel="Delete sent message">
                      <Trash2 size={14} /> Delete
                    </Button>
                  </form>
                </div>
              </article>
            {/each}
          </div>

          {#if sentTotalPages > 1}
            <nav
              class="mt-3.5 flex items-center justify-between gap-2.5 border-t border-border pt-3"
              aria-label="Sent messages pages"
            >
              {#if sentPage > 1}
                <a class={pagerButton} href={folderHref('sent', { sentPage: sentPage - 1 })} rel="prev">
                  <ChevronLeft size={14} /> Previous
                </a>
              {:else}
                <span class={cn(pagerButton, 'pointer-events-none opacity-40')}><ChevronLeft size={14} /> Previous</span>
              {/if}
              <span class="text-center text-[0.72rem] text-dim">Page {sentPage} of {sentTotalPages}</span>
              {#if sentPage < sentTotalPages}
                <a class={pagerButton} href={folderHref('sent', { sentPage: sentPage + 1 })} rel="next">
                  Next <ChevronRight size={14} />
                </a>
              {:else}
                <span class={cn(pagerButton, 'pointer-events-none opacity-40')}>Next <ChevronRight size={14} /></span>
              {/if}
            </nav>
          {/if}
        {/if}
      {:else}
        <div class="mb-3.5 flex flex-wrap items-center justify-between gap-3">
          <span class="text-[0.76rem] text-dim">
            Page {draftPage} of {draftTotalPages} · {draftTotal} total
          </span>
        </div>

        {#if draftsError}
          <Banner tone="danger">
            <strong>{draftsError.message}</strong>
            {#if draftsError.hint}<span class="text-dim">{draftsError.hint}</span>{/if}
          </Banner>
        {/if}

        {#if draftsLoading}
          <EmptyState description="Loading drafts…">
            {#snippet icon()}<FileText size={28} />{/snippet}
          </EmptyState>
        {:else if draftItems.length === 0}
          <EmptyState
            description={draftsError ? 'Drafts could not be loaded.' : 'No saved drafts on the router.'}
          >
            {#snippet icon()}<FileText size={28} />{/snippet}
          </EmptyState>
        {:else}
          <div class="grid gap-[0.6rem]">
            {#each draftItems as item, index (`${item.page}-${item.stack ?? item.id}-${index}`)}
              <article class="rounded-[0.9rem] border border-l-[3px] border-border border-l-accent/60 bg-surface-soft/55 p-3.5">
                <div class="flex items-start justify-between gap-3">
                  <div class="flex min-w-0 items-center gap-[0.55rem]">
                    <span
                      class="grid size-[30px] flex-none place-items-center rounded-[0.6rem] border border-border bg-surface text-muted"
                    >
                      <FileText size={15} />
                    </span>
                    <div class="grid min-w-0">
                      <strong class="truncate text-[0.88rem]" title={item.to}>To {item.to}</strong>
                      <span class="text-[0.7rem] text-dim">Saved draft · page {item.page}</span>
                    </div>
                  </div>
                  <Badge tone="neutral">Draft</Badge>
                </div>

                <p class="mt-[0.55rem] mb-[0.65rem] whitespace-pre-wrap text-[0.88rem] text-muted">
                  {item.content}
                </p>

                <div class="flex flex-wrap gap-[0.4rem]">
                  <Button variant="soft" size="sm" type="button" onclick={() => editDraft(item)}>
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
            {/each}
          </div>

          {#if draftTotalPages > 1}
            <nav
              class="mt-3.5 flex items-center justify-between gap-2.5 border-t border-border pt-3"
              aria-label="Draft pages"
            >
              {#if draftPage > 1}
                <a
                  class={pagerButton}
                  href={folderHref('drafts', { draftPage: draftPage - 1 })}
                  rel="prev"
                >
                  <ChevronLeft size={14} /> Previous
                </a>
              {:else}
                <span class={cn(pagerButton, 'pointer-events-none opacity-40')}><ChevronLeft size={14} /> Previous</span>
              {/if}
              <span class="text-center text-[0.72rem] text-dim">Page {draftPage} of {draftTotalPages}</span>
              {#if draftPage < draftTotalPages}
                <a
                  class={pagerButton}
                  href={folderHref('drafts', { draftPage: draftPage + 1 })}
                  rel="next"
                >
                  Next <ChevronRight size={14} />
                </a>
              {:else}
                <span class={cn(pagerButton, 'pointer-events-none opacity-40')}>Next <ChevronRight size={14} /></span>
              {/if}
            </nav>
          {/if}
        {/if}
      {/if}
    </GlassPanel>

    <div class="grid gap-4">
      <GlassPanel padding="lg">
        <PanelHeader
          eyebrow="Compose"
          title={editingDraft ? 'Edit draft' : 'New message'}
        >
          {#snippet actions()}
            {#if editingDraft}
              <Badge tone="accent" dot>Draft</Badge>
            {/if}
          {/snippet}
        </PanelHeader>

        <form method="POST" action="?/send" class="grid gap-3" {@attach enhanceSend}>
          {#if editingDraft}
            <div
              class="flex items-center justify-between gap-3 rounded-[0.7rem] border border-brand/30 bg-brand/8 px-3 py-2.5"
            >
              <div class="grid min-w-0 gap-[0.15rem]">
                <strong class="text-[0.78rem]">Editing saved draft</strong>
                <span class="text-[0.7rem] text-dim">To {editingDraft.to} · page {editingDraft.page}</span>
              </div>
              <button type="button" class={chipClass} onclick={cancelDraftEdit}>Cancel</button>
            </div>
            <input type="hidden" name="draftStack" value={editingDraft.stack ?? ''} />
            <input type="hidden" name="draftId" value={editingDraft.id} />
            <input type="hidden" name="draftPage" value={editingDraft.page} />
          {/if}

          <Field label="Phone number">
            <Input
              name="phone"
              bind:value={phone}
              placeholder="+351 912 345 678"
              autocomplete="tel"
              inputmode="tel"
            />
          </Field>

          <Field label="Message">
            <Textarea
              id="sms-composer-message"
              name="message"
              bind:value={draft}
              maxlength={480}
              placeholder="Write a message..."
            ></Textarea>
          </Field>

          <div class="flex items-center justify-between gap-3 text-[0.72rem] text-dim">
            <span>{charCount} / 480 characters · {encodingLabel}</span>
            <span>{segments} SMS segment{segments === 1 ? '' : 's'}</span>
          </div>

          <div class="flex flex-wrap gap-[0.35rem]">
            {#each templates as template}
              <button type="button" class={chipClass} onclick={() => (draft = template)}>
                {template}
              </button>
            {/each}
          </div>

          <Button
            variant="primary"
            type="submit"
            loading={sending}
            disabled={!phone.trim() || !draft.trim()}
          >
            <Send size={16} /> Send message
          </Button>

          <button
            type="submit"
            class={cn(buttonVariants('soft'), 'w-full')}
            formaction="?/saveDraft"
            disabled={sending || !phone.trim() || !draft.trim()}
          >
            <FileText size={16} /> {editingDraft ? 'Save draft changes' : 'Save draft'}
          </button>
        </form>

        <Note class="mt-3">
          The router sends the message over its LTE modem. Current network and SIM state are on
          <a class="text-brand underline underline-offset-2" href="/cellular">Cellular</a>. Saved drafts stay on the router until
          edited, sent or deleted.
        </Note>
      </GlassPanel>

      <GlassPanel padding="lg">
        <PanelHeader eyebrow="Carrier" title="USSD console">
          {#snippet actions()}
            <Badge tone="warn">Experimental</Badge>
          {/snippet}
        </PanelHeader>

        <form method="POST" action="?/ussd" class="grid gap-3" {@attach enhanceUssd}>
          <Field label="USSD command">
            <Input
              class="font-mono"
              name="command"
              bind:value={command}
              placeholder="*#100#"
            />
          </Field>

          <Button variant="soft" type="submit" loading={ussdPending}>
            <Signal size={16} /> Send USSD
          </Button>
        </form>

        {#if ussdResponse}
          <pre
            class="mt-3.5 mb-0 overflow-auto whitespace-pre-wrap rounded-[0.8rem] border border-border bg-black/70 p-3.5 font-mono text-[0.8rem] text-brand"
          >{ussdResponse}</pre>
        {:else}
          <Note class="mt-3">
            USSD runs on the router's modem and can take up to 15 seconds. It may interrupt data
            briefly.
          </Note>
        {/if}
      </GlassPanel>

      <SmsSettingsPanel
        settings={smsSettings}
        loading={settingsLoading}
        error={settingsError}
      />
    </div>
  </div>
{/if}
