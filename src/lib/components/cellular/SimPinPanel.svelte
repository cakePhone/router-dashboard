<script lang="ts">
  import ShieldCheck from 'lucide-svelte/icons/shield-check';
  import { enhanceAction } from '../../attachments';
  import Badge from '../Badge.svelte';
  import Banner from '../Banner.svelte';
  import Button from '../Button.svelte';
  import ConfirmButton from '../ui/ConfirmButton.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import CheckboxField from '../ui/CheckboxField.svelte';
  import DetailList from '../ui/DetailList.svelte';
  import DetailRow from '../ui/DetailRow.svelte';
  import Field from '../ui/Field.svelte';
  import FormFooter from '../ui/FormFooter.svelte';
  import Input from '../ui/Input.svelte';
  import LoadError from '../ui/LoadError.svelte';
  import LoadingBlock from '../ui/LoadingBlock.svelte';
  import Note from '../ui/Note.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';
  import type { PromiseResource } from '../../promise-resource.svelte';
  import type { SimPinState } from './types';

  let { sim }: { sim: PromiseResource<SimPinState> } = $props();
  const state = $derived(sim.value);

  function statusTone(status: number): 'success' | 'warn' | 'danger' | 'neutral' | 'accent' {
    if (status === 3 || status === 5) return 'success';
    if (status === 4) return 'warn';
    if (status === 6 || status === 7) return 'danger';
    if (status === 2) return 'warn';
    return 'neutral';
  }

</script>

<GlassPanel padding="lg">
  <PanelHeader eyebrow="SIM security" title="PIN &amp; PUK management">
    {#snippet icon()}<ShieldCheck size={18} />{/snippet}
  </PanelHeader>

  {#if sim.loading && !state}
    <LoadingBlock class="min-h-24 rounded-[0.8rem]" />
  {:else if sim.error && !state}
    <LoadError message="Could not load SIM PIN state." error={sim.error} />
  {:else if state}
    <div class="mb-2.5 flex flex-wrap items-center gap-2.5">
      <Badge tone={statusTone(state.status)} dot>{state.statusLabel}</Badge>
      <Badge tone={state.autoUnlock ? 'accent' : 'neutral'}>
        Auto-unlock PIN {state.autoUnlock ? 'on' : 'off'}
      </Badge>
    </div>

    <DetailList>
      <DetailRow label="SIM state" value={state.statusLabel} />
      <DetailRow
        label="PIN attempts remaining"
        mono
        value={state.remainingPinAttempts ?? 'Not reported'}
      />
      <DetailRow
        label="PUK attempts remaining"
        mono
        value={state.remainingPukAttempts ?? 'Not reported'}
      />
      <DetailRow label="Auto-unlock PIN" value={state.autoUnlock ? 'Enabled' : 'Disabled'} />
    </DetailList>

    <Banner tone="warn" class="mt-3 mb-0">
      <strong>SIM lockout risk.</strong>
      <span>
        Entering a wrong PIN or PUK can lock the SIM; repeated PUK failures can block it permanently.
        Confirm each action below and only change PIN settings when required.
      </span>
    </Banner>

    {#if state.status === 3}
      <form
        class="mt-3 grid gap-2.5 border-t border-border pt-3.5"
        method="POST"
        action="?/pinAction"
        {@attach enhanceAction}
      >
        <input type="hidden" name="simAction" value="enable" />
        <div class="flex flex-wrap items-center justify-between gap-2.5">
          <h3 class="text-[0.88rem]">Enable PIN lock</h3>
          <span class="text-[0.72rem] text-dim">PIN lock is currently off</span>
        </div>
        <div class="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] items-end gap-2.5">
          <Field label="PIN (4-8 digits)">
            <Input
              class="font-mono"
              type="password"
              name="pin"
              inputmode="numeric"
              minlength={4}
              maxlength={8}
              required
              autocomplete="off"
            />
          </Field>
          <CheckboxField
            name="autoUnlock"
            value="1"
            checked={state.autoUnlock}
            label="Auto-unlock PIN"
            class="h-[38px] min-h-0 text-[0.78rem]"
          />
        </div>
        <CheckboxField
          name="confirm"
          value="1"
          required
          class="min-h-0 items-start text-[0.78rem] leading-[1.4] text-dim [&_input]:mt-0.5"
          label="I understand that enabling PIN lock will require this PIN after a SIM restart."
        />
        <FormFooter class="justify-end">
          <ConfirmButton
            variant="primary"
            size="md"
            title="Enable SIM PIN lock?"
            message="Enable SIM PIN lock with the entered PIN?"
            confirmLabel="Enable PIN lock"
          >
            Enable PIN lock
          </ConfirmButton>
        </FormFooter>
      </form>
    {:else if state.status === 4}
      <form
        class="mt-3 grid gap-2.5 border-t border-border pt-3.5"
        method="POST"
        action="?/pinAction"
        {@attach enhanceAction}
      >
        <input type="hidden" name="simAction" value="unlock" />
        <div class="flex flex-wrap items-center justify-between gap-2.5">
          <h3 class="text-[0.88rem]">Unlock PIN</h3>
          <span class="text-[0.72rem] text-dim">
            {state.remainingPinAttempts ?? '—'} PIN attempt(s) remaining
          </span>
        </div>
        <div class="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] items-end gap-2.5">
          <Field label="PIN (4-8 digits)">
            <Input
              class="font-mono"
              type="password"
              name="pin"
              inputmode="numeric"
              minlength={4}
              maxlength={8}
              required
              autocomplete="off"
            />
          </Field>
          <CheckboxField
            name="autoUnlock"
            value="1"
            checked={state.autoUnlock}
            label="Auto-unlock PIN"
            class="h-[38px] min-h-0 text-[0.78rem]"
          />
        </div>
        <CheckboxField
          name="confirm"
          value="1"
          required
          class="min-h-0 items-start text-[0.78rem] leading-[1.4] text-dim [&_input]:mt-0.5"
          label="I understand this sends the PIN to the SIM and consumes an attempt if wrong."
        />
        <FormFooter class="justify-end">
          <ConfirmButton
            variant="primary"
            size="md"
            title="Unlock SIM?"
            message="Unlock the SIM with this PIN?"
            confirmLabel="Unlock SIM"
          >
            Unlock SIM
          </ConfirmButton>
        </FormFooter>
      </form>
    {:else if state.status === 5}
      <form
        class="mt-3 grid gap-2.5 border-t border-border pt-3.5"
        method="POST"
        action="?/pinAction"
        {@attach enhanceAction}
      >
        <input type="hidden" name="simAction" value="disable" />
        <div class="flex flex-wrap items-center justify-between gap-2.5">
          <h3 class="text-[0.88rem]">Disable PIN lock</h3>
          <span class="text-[0.72rem] text-dim">
            {state.remainingPinAttempts ?? '—'} PIN attempt(s) remaining
          </span>
        </div>
        <div class="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] items-end gap-2.5">
          <Field label="Current PIN (4-8 digits)">
            <Input
              class="font-mono"
              type="password"
              name="pin"
              inputmode="numeric"
              minlength={4}
              maxlength={8}
              required
              autocomplete="off"
            />
          </Field>
        </div>
        <CheckboxField
          name="confirm"
          value="1"
          required
          class="min-h-0 items-start text-[0.78rem] leading-[1.4] text-dim [&_input]:mt-0.5"
          label="I understand this disables the SIM PIN lock."
        />
        <FormFooter class="justify-end">
          <ConfirmButton
            variant="soft"
            size="md"
            title="Disable SIM PIN lock?"
            message="Disable SIM PIN lock? The SIM will no longer ask for a PIN."
            confirmLabel="Disable PIN lock"
          >
            Disable PIN lock
          </ConfirmButton>
        </FormFooter>
      </form>

      <form
        class="mt-3 grid gap-2.5 border-t border-border pt-3.5"
        method="POST"
        action="?/pinAction"
        {@attach enhanceAction}
      >
        <input type="hidden" name="simAction" value="modify" />
        <div class="flex flex-wrap items-center justify-between gap-2.5">
          <h3 class="text-[0.88rem]">Change PIN</h3>
          <span class="text-[0.72rem] text-dim">Requires the current PIN</span>
        </div>
        <div class="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] items-end gap-2.5">
          <Field label="Current PIN">
            <Input
              class="font-mono"
              type="password"
              name="pin"
              inputmode="numeric"
              minlength={4}
              maxlength={8}
              required
              autocomplete="off"
            />
          </Field>
          <Field label="New PIN (4-8 digits)">
            <Input
              class="font-mono"
              type="password"
              name="newPin"
              inputmode="numeric"
              minlength={4}
              maxlength={8}
              required
              autocomplete="new-password"
            />
          </Field>
          <Field label="Confirm new PIN">
            <Input
              class="font-mono"
              type="password"
              name="confirmPin"
              inputmode="numeric"
              minlength={4}
              maxlength={8}
              required
              autocomplete="new-password"
            />
          </Field>
          <CheckboxField
            name="autoUnlock"
            value="1"
            checked={state.autoUnlock}
            label="Auto-unlock PIN"
            class="h-[38px] min-h-0 text-[0.78rem]"
          />
        </div>
        <CheckboxField
          name="confirm"
          value="1"
          required
          class="min-h-0 items-start text-[0.78rem] leading-[1.4] text-dim [&_input]:mt-0.5"
          label="I understand a wrong current PIN consumes a SIM attempt."
        />
        <FormFooter class="justify-end">
          <ConfirmButton
            variant="primary"
            size="md"
            title="Change PIN?"
            message="Change the SIM PIN to the new value?"
            confirmLabel="Change PIN"
          >
            Change PIN
          </ConfirmButton>
        </FormFooter>
      </form>

      <form
        class="mt-3 grid gap-2.5 border-t border-border pt-3.5"
        method="POST"
        action="?/pinAction"
        {@attach enhanceAction}
      >
        <input type="hidden" name="simAction" value="auto-unlock" />
        <div class="flex flex-wrap items-center justify-between gap-2.5">
          <h3 class="text-[0.88rem]">Auto-unlock PIN</h3>
          <span class="text-[0.72rem] text-dim">Automatically verify the PIN after restart</span>
        </div>
        <CheckboxField
          name="autoUnlock"
          value="1"
          checked={state.autoUnlock}
          label="Enable auto-unlock PIN"
          class="h-[38px] min-h-0 text-[0.78rem]"
        />
        <CheckboxField
          name="confirm"
          value="1"
          required
          class="min-h-0 items-start text-[0.78rem] leading-[1.4] text-dim [&_input]:mt-0.5"
          label="I understand this changes how the router handles the SIM PIN after boot."
        />
        <FormFooter class="justify-end">
          <Button variant="soft" type="submit">Save auto-unlock</Button>
        </FormFooter>
      </form>
    {:else if state.status === 6}
      <form
        class="mt-3 grid gap-2.5 border-t border-danger/40 pt-3.5"
        method="POST"
        action="?/pinAction"
        {@attach enhanceAction}
      >
        <input type="hidden" name="simAction" value="puk" />
        <div class="flex flex-wrap items-center justify-between gap-2.5">
          <h3 class="text-[0.88rem]">Unlock with PUK</h3>
          <span class="text-[0.72rem] text-dim">
            {state.remainingPukAttempts ?? '—'} PUK attempt(s) remaining
          </span>
        </div>
        <div class="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] items-end gap-2.5">
          <Field label="PUK (8 digits)">
            <Input
              class="font-mono"
              type="password"
              name="puk"
              inputmode="numeric"
              pattern="\d{8}"
              minlength={8}
              maxlength={8}
              required
              autocomplete="off"
            />
          </Field>
          <Field label="New PIN (4-8 digits)">
            <Input
              class="font-mono"
              type="password"
              name="newPin"
              inputmode="numeric"
              minlength={4}
              maxlength={8}
              required
              autocomplete="new-password"
            />
          </Field>
          <Field label="Confirm new PIN">
            <Input
              class="font-mono"
              type="password"
              name="confirmPin"
              inputmode="numeric"
              minlength={4}
              maxlength={8}
              required
              autocomplete="new-password"
            />
          </Field>
        </div>
        <CheckboxField
          name="confirm"
          value="1"
          required
          class="min-h-0 items-start text-[0.78rem] leading-[1.4] text-dim [&_input]:mt-0.5"
          label="I understand an incorrect PUK can permanently block this SIM."
        />
        <FormFooter class="justify-end">
          <ConfirmButton
            variant="danger"
            size="md"
            title="Unlock with PUK?"
            message="Unlock the SIM with this PUK and set the new PIN?"
            confirmLabel="Unlock with PUK"
          >
            Unlock with PUK
          </ConfirmButton>
        </FormFooter>
      </form>
    {:else}
      <Note class="mt-3">
        PIN and PUK actions are unavailable in this SIM state. Check the SIM card and try again.
      </Note>
    {/if}
  {/if}
</GlassPanel>
