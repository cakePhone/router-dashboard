<script lang="ts">
  import { refreshAll } from '$app/navigation';
  import { untrack } from 'svelte';
  import ChevronDown from 'lucide-svelte/icons/chevron-down';
  import Settings from 'lucide-svelte/icons/settings';
  import Signal from 'lucide-svelte/icons/signal';
  import { enhanceAttachment } from '../../lib/attachments';
  import Badge from '../../lib/components/Badge.svelte';
  import Banner from '../../lib/components/Banner.svelte';
  import Button from '../../lib/components/Button.svelte';
  import ErrorState from '../../lib/components/ErrorState.svelte';
  import GlassPanel from '../../lib/components/GlassPanel.svelte';
  import PageHeader from '../../lib/components/PageHeader.svelte';
  import PageLoading from '../../lib/components/PageLoading.svelte';
  import SmsComposer from '../../lib/components/sms/SmsComposer.svelte';
  import SmsConversationList from '../../lib/components/sms/SmsConversationList.svelte';
  import SmsSettingsPanel from '../../lib/components/sms/SmsSettingsPanel.svelte';
  import SmsThread from '../../lib/components/sms/SmsThread.svelte';
  import {
    buildDraftConversations,
    buildInboxConversations,
    buildSentConversations,
    conversationKey,
    type ConversationListItem,
  } from '../../lib/components/sms/conversations';
  import type {
    DraftSms,
    SentSms,
    SmsConfig,
    SmsFilter,
    SmsFolder,
    SmsPageData,
  } from '../../lib/components/sms/types';
  import Field from '../../lib/components/ui/Field.svelte';
  import Input from '../../lib/components/ui/Input.svelte';
  import Note from '../../lib/components/ui/Note.svelte';
  import PanelHeader from '../../lib/components/ui/PanelHeader.svelte';
  import { buttonVariants } from '../../lib/components/ui/button-variants';
  import { useActionToast } from '../../lib/action-feedback.svelte';
  import { liveStore } from '../../lib/live.svelte';
  import { PromiseResource } from '../../lib/promise-resource.svelte';
  import { createTopicResource } from '../../lib/realtime.svelte';
  import { REALTIME_TOPICS } from '../../lib/realtime/protocol';
  import type { ApiError, Result, RouterSnapshot, SmsMessage } from '../../lib/types';
  import { cn } from '../../lib/utils/cn';
  import type { PageProps } from './$types';

  let { data, form }: PageProps = $props();

  type ActionData = {
    success?: string;
    error?: ApiError;
    action?: string;
    ussd?: string;
    draftId?: number | null;
  };
  type Filter = SmsFilter;
  type Folder = SmsFolder;
  type SentLoad = SmsPageData<SentSms> & { error: ApiError | null };
  type DraftLoad = SmsPageData<DraftSms> & { error: ApiError | null };
  type SettingsLoad = { settings: SmsConfig | null; error: ApiError | null };

  let query = $state('');
  let filter = $state<Filter>('all');
  let phone = $state('');
  let draft = $state('');
  let editingDraft = $state<DraftSms | null>(null);
  let selectedKey = $state<string | null>(null);
  let mobileView = $state<'list' | 'thread'>('list');
  let utilitiesOpen = $state(false);
  let command = $state('*#100#');
  let ussdPending = $state(false);
  let ussdResponse = $state<string | null>(null);
  let handledForm: ActionData | null = null;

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

  const inboxConversations = $derived(buildInboxConversations(messages));
  const inboxList = $derived.by((): ConversationListItem[] => {
    const q = query.trim().toLowerCase();
    return inboxConversations
      .filter((conversation) => {
        if (filter === 'unread' && conversation.unreadCount === 0) return false;
        if (!q) return true;
        return (
          conversation.key.toLowerCase().includes(q) ||
          conversation.messages.some((message) => message.content.toLowerCase().includes(q))
        );
      })
      .map((conversation) => ({
        key: conversation.key,
        preview: conversation.latest.content,
        unreadCount: conversation.unreadCount,
        timeIso: conversation.latest.receivedAt || null,
      }));
  });

  const sentConversations = $derived(buildSentConversations(sentItems));
  const sentList = $derived.by((): ConversationListItem[] => {
    const q = query.trim().toLowerCase();
    return sentConversations
      .filter(
        (conversation) =>
          !q ||
          conversation.key.toLowerCase().includes(q) ||
          conversation.items.some((item) => item.content.toLowerCase().includes(q)),
      )
      .map((conversation) => ({
        key: conversation.key,
        preview: conversation.latest.content,
        unreadCount: 0,
        timeIso: conversation.latest.sentAt || null,
        meta: conversation.latest.sentAt ? undefined : 'Sent',
      }));
  });

  const draftConversations = $derived(buildDraftConversations(draftItems));
  const draftList = $derived.by((): ConversationListItem[] => {
    const q = query.trim().toLowerCase();
    return draftConversations
      .filter(
        (conversation) =>
          !q ||
          conversation.key.toLowerCase().includes(q) ||
          conversation.items.some((item) => item.content.toLowerCase().includes(q)),
      )
      .map((conversation) => ({
        key: conversation.key,
        preview: conversation.latest.content,
        unreadCount: 0,
        timeIso: null,
        meta: `Draft · page ${conversation.latest.page}`,
      }));
  });

  const listItems = $derived.by((): ConversationListItem[] =>
    folder === 'inbox' ? inboxList : folder === 'sent' ? sentList : draftList,
  );
  const listError = $derived(
    folder === 'sent' ? sentError : folder === 'drafts' ? draftsError : null,
  );
  const listLoading = $derived(
    folder === 'sent' ? sentLoading : folder === 'drafts' ? draftsLoading : false,
  );
  const listLoadingLabel = $derived(
    folder === 'sent' ? 'Loading sent messages…' : 'Loading drafts…',
  );
  const listSummary = $derived.by(() => {
    if (folder === 'sent') {
      return `Page ${sentPage} of ${sentTotalPages} · ${sentTotal} total`;
    }
    if (folder === 'drafts') {
      return `Page ${draftPage} of ${draftTotalPages} · ${draftTotal} total`;
    }
    return undefined;
  });
  const listEmptyDescription = $derived.by(() => {
    const hasQuery = query.trim().length > 0;
    if (folder === 'inbox') {
      if (hasQuery) return 'No messages match this search.';
      if (filter === 'unread') return 'No unread messages.';
      return 'The SIM inbox is empty.';
    }
    if (folder === 'sent') {
      if (sentError) return 'Sent messages could not be loaded.';
      if (hasQuery) return 'No sent conversations match this search.';
      return 'The router outbox is empty.';
    }
    if (draftsError) return 'Drafts could not be loaded.';
    if (hasQuery) return 'No draft conversations match this search.';
    return 'No saved drafts on the router.';
  });

  const activeInbox = $derived(
    selectedKey
      ? (inboxConversations.find((conversation) => conversation.key === selectedKey) ?? null)
      : null,
  );
  const activeSent = $derived(
    selectedKey
      ? (sentConversations.find((conversation) => conversation.key === selectedKey) ?? null)
      : null,
  );
  const activeDraft = $derived(
    selectedKey
      ? (draftConversations.find((conversation) => conversation.key === selectedKey) ?? null)
      : null,
  );

  let previousFolder: Folder = untrack(() => folder);
  let previousSentPage = untrack(() => sentPage);
  let previousDraftPage = untrack(() => draftPage);

  $effect(() => {
    const folderChanged = folder !== previousFolder;
    const pageChanged = sentPage !== previousSentPage || draftPage !== previousDraftPage;
    if (!folderChanged && !pageChanged) return;
    previousFolder = folder;
    previousSentPage = sentPage;
    previousDraftPage = draftPage;
    selectedKey = null;
    mobileView = 'list';
    if (folderChanged) {
      query = '';
      filter = 'all';
    }
  });

  $effect(() => {
    if (selectedKey === null) return;
    const exists =
      folder === 'inbox'
        ? activeInbox !== null
        : folder === 'sent'
          ? activeSent !== null
          : activeDraft !== null;
    if (exists) return;
    const gone = selectedKey;
    selectedKey = null;
    if (phone === gone) phone = '';
    if (mobileView === 'thread') mobileView = 'list';
  });

  useActionToast(() => form as ActionData | null);

  $effect(() => {
    const action = form as ActionData | null;
    if (!action || action === handledForm) return;
    handledForm = action;
    if (action.ussd) {
      ussdResponse = action.ussd;
      utilitiesOpen = true;
    }
    if (action.action === 'ussd' && action.error) utilitiesOpen = true;
    if (action.success && (action.action === 'send' || action.action === 'saveDraft')) {
      draft = '';
      phone = selectedKey ?? '';
      editingDraft = null;
    }
    if (
      action.success &&
      (action.action === 'sendDraft' || action.action === 'deleteDraft') &&
      typeof action.draftId === 'number' &&
      editingDraft?.id === action.draftId
    ) {
      draft = '';
      phone = selectedKey ?? '';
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

  function currentPageHref(targetPage: number): string {
    return folder === 'sent'
      ? folderHref('sent', { sentPage: targetPage })
      : folderHref('drafts', { draftPage: targetPage });
  }

  function selectConversation(key: string) {
    if (editingDraft && conversationKey(editingDraft.to) !== key) {
      editingDraft = null;
      draft = '';
    }
    selectedKey = key;
    phone = key;
    mobileView = 'thread';
  }

  function startNewMessage() {
    selectedKey = null;
    editingDraft = null;
    phone = '';
    draft = '';
    mobileView = 'thread';
  }

  function backToList() {
    mobileView = 'list';
  }

  function editDraft(item: DraftSms) {
    editingDraft = item;
    phone = item.to;
    draft = item.content;
    selectedKey = conversationKey(item.to);
    mobileView = 'thread';
    if (typeof document !== 'undefined') {
      document.getElementById('sms-composer-message')?.focus();
    }
  }

  function cancelDraftEdit() {
    editingDraft = null;
    phone = selectedKey ?? '';
    draft = '';
  }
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

  <GlassPanel padding="none">
    <div
      class="grid h-[min(74dvh,720px)] min-h-[460px] grid-cols-[minmax(260px,340px)_minmax(0,1fr)] max-[900px]:h-[min(78dvh,680px)] max-[900px]:min-h-[520px] max-[900px]:grid-cols-1"
    >
      <aside
        class={cn(
          'flex min-h-0 min-w-0 flex-col border-r border-border max-[900px]:border-r-0',
          mobileView === 'thread' && 'max-[900px]:hidden',
        )}
      >
        <SmsConversationList
          bind:query
          bind:filter
          {folder}
          conversations={listItems}
          {selectedKey}
          {unread}
          {sentTotal}
          {draftTotal}
          hrefs={{
            inbox: folderHref('inbox'),
            sent: folderHref('sent'),
            drafts: folderHref('drafts'),
          }}
          onselect={selectConversation}
          oncompose={startNewMessage}
          loading={listLoading}
          loadingLabel={listLoadingLabel}
          error={listError}
          summary={listSummary}
          emptyDescription={listEmptyDescription}
          page={folder === 'sent' ? sentPage : folder === 'drafts' ? draftPage : 1}
          totalPages={folder === 'sent' ? sentTotalPages : folder === 'drafts' ? draftTotalPages : 1}
          pageHref={currentPageHref}
          pageLabel={folder === 'sent' ? 'Sent messages pages' : 'Draft pages'}
        />
      </aside>

      <section
        class={cn(
          'flex min-h-0 min-w-0 flex-col',
          mobileView === 'list' && 'max-[900px]:hidden',
        )}
      >
        <SmsThread
          {folder}
          title={selectedKey}
          inboxMessages={folder === 'inbox' ? (activeInbox?.messages ?? []) : []}
          sentItems={folder === 'sent' ? (activeSent?.items ?? []) : []}
          draftItems={folder === 'drafts' ? (activeDraft?.items ?? []) : []}
          unreadCount={folder === 'inbox' ? (activeInbox?.unreadCount ?? 0) : 0}
          editingDraftId={folder === 'drafts' ? (editingDraft?.id ?? null) : null}
          onback={backToList}
          oncompose={startNewMessage}
          oneditDraft={editDraft}
        />
        <SmsComposer
          bind:phone
          bind:draft
          {editingDraft}
          onCancelEdit={cancelDraftEdit}
        />
      </section>
    </div>
  </GlassPanel>

  <Note class="mt-3">
    The router sends the message over its LTE modem. Current network and SIM state are on
    <a class="text-brand underline underline-offset-2" href="/cellular">Cellular</a>. Saved drafts stay on the router until
    edited, sent or deleted.
  </Note>

  <section class="mt-4" aria-label="Carrier tools">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="grid gap-0.5">
        <span class="font-mono text-[0.68rem] font-bold uppercase tracking-[0.12em] text-brand">
          Utilities
        </span>
        <h2 class="text-lg font-medium">USSD &amp; SMS settings</h2>
        <p class="text-[0.78rem] text-dim">Carrier console and message center configuration.</p>
      </div>
      <button
        type="button"
        class={buttonVariants('soft', 'sm')}
        aria-expanded={utilitiesOpen}
        aria-controls="sms-carrier-tools"
        onclick={() => (utilitiesOpen = !utilitiesOpen)}
      >
        <Settings size={14} />
        {utilitiesOpen ? 'Hide carrier tools' : 'Show carrier tools'}
        <ChevronDown
          size={14}
          class={cn('transition-transform', utilitiesOpen && 'rotate-180')}
          aria-hidden="true"
        />
      </button>
    </div>

    {#if utilitiesOpen}
      <div
        id="sms-carrier-tools"
        class="mt-3 grid grid-cols-2 items-start gap-4 max-[900px]:grid-cols-1"
      >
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
    {/if}
  </section>
{/if}
