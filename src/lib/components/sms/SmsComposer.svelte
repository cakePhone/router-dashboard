<script lang="ts">
  import FileText from 'lucide-svelte/icons/file-text';
  import Send from 'lucide-svelte/icons/send';
  import { enhanceAttachment } from '../../attachments';
  import Button from '../Button.svelte';
  import Field from '../ui/Field.svelte';
  import Input from '../ui/Input.svelte';
  import Textarea from '../ui/Textarea.svelte';
  import { buttonVariants } from '../ui/button-variants';
  import type { DraftSms } from './types';
  import { cn } from '../../utils/cn';

  let {
    phone = $bindable(''),
    draft = $bindable(''),
    editingDraft = null,
    onCancelEdit,
    class: className = '',
  }: {
    phone?: string;
    draft?: string;
    editingDraft?: DraftSms | null;
    onCancelEdit: () => void;
    class?: string;
  } = $props();

  let sending = $state(false);
  const templates = ['On my way', 'Call me when you can', 'Thank you!'];

  const chipClass =
    'rounded-full border border-border bg-surface-soft/70 px-2.5 py-1.5 text-[0.72rem] text-muted transition hover:border-brand/35 hover:text-brand';

  const enhanceSend = enhanceAttachment(() => {
    sending = true;
    return async ({ update }) => {
      await update();
      sending = false;
    };
  });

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
</script>

<div class={cn('flex-none border-t border-border bg-black/20 p-2.5 sm:p-3.5', className)}>
  {#if editingDraft}
    <div
      class="mb-2.5 flex items-center justify-between gap-3 rounded-[0.7rem] border border-brand/30 bg-brand/8 px-3 py-2"
    >
      <div class="grid min-w-0 gap-[0.15rem]">
        <strong class="text-[0.76rem]">Editing saved draft</strong>
        <span class="truncate text-[0.68rem] text-dim">
          To {editingDraft.to} · page {editingDraft.page}
        </span>
      </div>
      <button type="button" class={chipClass} onclick={onCancelEdit}>Cancel</button>
    </div>
  {/if}

  <form method="POST" action="?/send" class="grid gap-2 sm:gap-2.5" {@attach enhanceSend}>
    {#if editingDraft}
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
        aria-label="Phone number"
        class="py-2"
      />
    </Field>

    <Field label="Message">
      <Textarea
        id="sms-composer-message"
        name="message"
        bind:value={draft}
        maxlength={480}
        rows={2}
        placeholder="Write a message..."
        aria-label="Message"
        class="min-h-[64px] sm:min-h-[72px]"
      ></Textarea>
    </Field>

    <div class="flex flex-wrap gap-[0.35rem]">
      {#each templates as template}
        <button type="button" class={chipClass} onclick={() => (draft = template)}>
          {template}
        </button>
      {/each}
    </div>

    <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[0.68rem] text-dim">
      <span>{charCount} / 480 characters · {encodingLabel}</span>
      <span>{segments} SMS segment{segments === 1 ? '' : 's'}</span>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <Button
        variant="primary"
        type="submit"
        loading={sending}
        disabled={!phone.trim() || !draft.trim()}
        class="min-w-[120px] flex-1 sm:flex-none"
      >
        <Send size={16} /> Send message
      </Button>
      <button
        type="submit"
        class={cn(buttonVariants('soft'), 'flex-1 sm:flex-none')}
        formaction="?/saveDraft"
        disabled={sending || !phone.trim() || !draft.trim()}
      >
        <FileText size={16} /> {editingDraft ? 'Save draft changes' : 'Save draft'}
      </button>
    </div>
  </form>
</div>
