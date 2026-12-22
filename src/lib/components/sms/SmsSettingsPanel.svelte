<script lang="ts">
  import { untrack } from 'svelte';
  import Settings from 'lucide-svelte/icons/settings';
  import { enhanceAttachment } from '../../attachments';
  import Badge from '../Badge.svelte';
  import Banner from '../Banner.svelte';
  import Button from '../Button.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import CheckboxField from '../ui/CheckboxField.svelte';
  import Field from '../ui/Field.svelte';
  import FormFooter from '../ui/FormFooter.svelte';
  import Input from '../ui/Input.svelte';
  import LoadingBlock from '../ui/LoadingBlock.svelte';
  import Note from '../ui/Note.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';
  import type { ApiError } from '../../types';
  import type { SmsConfig } from './types';

  let {
    settings,
    loading = false,
    error = null,
  }: {
    settings: SmsConfig | null;
    loading?: boolean;
    error?: ApiError | null;
  } = $props();

  let enabled = $state(untrack(() => settings?.messageCenter ?? false));
  let number = $state(untrack(() => settings?.messageCenterNumber ?? ''));
  let saving = $state(false);

  $effect(() => {
    if (!settings) return;
    enabled = settings.messageCenter;
    number = settings.messageCenterNumber;
  });

  const enhanceSave = enhanceAttachment(() => {
    saving = true;
    return async ({ update }) => {
      await update();
      saving = false;
    };
  });
</script>

<GlassPanel padding="lg">
  <PanelHeader eyebrow="SMS" title="Message center">
    {#snippet icon()}<Settings size={18} />{/snippet}
  </PanelHeader>

  {#if error}
    <Banner tone="danger">
      <strong>{error.message}</strong>
      {#if error.hint}<span class="text-dim">{error.hint}</span>{/if}
    </Banner>
  {/if}

  {#if loading && !settings}
    <LoadingBlock class="min-h-24 rounded-[0.8rem]" />
  {:else if settings}
    {#if settings.cdmaNoCenter}
      <Banner tone="warn">
        <strong>CDMANOCENT reported.</strong>
        <span>
          This SIM reports no CDMA message center, so enabling the message center is rejected by
          the router.
        </span>
      </Banner>
    {/if}

    <form class="grid gap-3" method="POST" action="?/saveSmsSettings" {@attach enhanceSave}>
      <CheckboxField
        name="messageCenter"
        value="1"
        bind:checked={enabled}
        label="Enable message center"
        class="min-h-0"
      />

      <Field
        label="Message center number"
        hint="Digits with an optional leading +, up to 19 characters. The router stores it as the SMS message center (SMSC) number."
      >
        <Input
          class="font-mono"
          type="text"
          name="messageCenterNumber"
          bind:value={number}
          disabled={!enabled}
          required={enabled}
          maxlength={19}
          placeholder="+351912000000"
          inputmode="tel"
          autocomplete="off"
        />
      </Field>

      <FormFooter>
        <Badge tone={settings.messageCenter ? 'success' : 'neutral'} dot>
          {settings.messageCenter ? 'Message center on' : 'Message center off'}
        </Badge>
        <Button variant="primary" type="submit" loading={saving}>Save SMS settings</Button>
      </FormFooter>
    </form>

    <Note class="mt-3">
      This firmware exposes only the Message Center toggle and number. Validity period and other
      SMS options are not available on the router's SMS settings page.
    </Note>
  {:else if !error}
    <Note>SMS settings are unavailable.</Note>
  {/if}
</GlassPanel>
