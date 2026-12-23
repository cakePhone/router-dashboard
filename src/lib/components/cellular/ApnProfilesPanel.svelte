<script lang="ts">
  import Check from 'lucide-svelte/icons/check';
  import Pencil from 'lucide-svelte/icons/pencil';
  import Plus from 'lucide-svelte/icons/plus';
  import RadioTower from 'lucide-svelte/icons/radio-tower';
  import Trash2 from 'lucide-svelte/icons/trash-2';
  import { enhanceAction } from '../../attachments';
  import Badge from '../Badge.svelte';
  import Button from '../Button.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import Field from '../ui/Field.svelte';
  import FormFooter from '../ui/FormFooter.svelte';
  import Input from '../ui/Input.svelte';
  import LoadError from '../ui/LoadError.svelte';
  import LoadingBlock from '../ui/LoadingBlock.svelte';
  import Note from '../ui/Note.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';
  import Select from '../ui/Select.svelte';
  import { cn } from '../../utils/cn';
  import type { PromiseResource } from '../../promise-resource.svelte';
  import ConfirmButton from '../ui/ConfirmButton.svelte';
  import {
    APN_TYPE_LABELS,
    AUTH_TYPE_LABELS,
    PDP_TYPE_LABELS,
    type ApnConfiguration,
    type ApnProfile,
  } from './types';

  let { apn }: { apn: PromiseResource<ApnConfiguration> } = $props();
  const config = $derived(apn.value);

  const PDP_OPTIONS = [0, 1, 2] as const;
  const APN_TYPE_OPTIONS = [0, 1] as const;
  const AUTH_OPTIONS = [0, 1, 2] as const;

  function profileLabel(profile: ApnProfile): string {
    return profile.profileName === 'NONE' ? 'Default profile' : profile.profileName;
  }
</script>

  {#snippet apnProfileFields(profile: ApnProfile | null)}
    <div class="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] items-end gap-2.5">
      <Field label="Profile name">
        <Input
          type="text"
          name="profileName"
          value={profile?.profileName ?? ''}
          maxlength={31}
          required
          placeholder={profile ? undefined : 'Carrier APN'}
          autocomplete="off"
        />
      </Field>
      <Field label="PDP type">
        <Select name="pdpType" value={String(profile?.pdpType ?? 0)}>
          {#each PDP_OPTIONS as pdp}
            <option value={String(pdp)} selected={profile?.pdpType === pdp || (!profile && pdp === 0)}>
              {PDP_TYPE_LABELS[pdp]}
            </option>
          {/each}
        </Select>
      </Field>
      <Field label="APN type">
        <Select name="apnType" value={String(profile?.apnType ?? 0)}>
          {#each APN_TYPE_OPTIONS as apnType}
            <option value={String(apnType)} selected={profile?.apnType === apnType || (!profile && apnType === 0)}>
              {APN_TYPE_LABELS[apnType]}
            </option>
          {/each}
        </Select>
      </Field>
      <Field label="APN">
        <Input
          class="font-mono"
          type="text"
          name="apn"
          value={profile?.apn ?? ''}
          maxlength={62}
          placeholder={profile ? undefined : 'internet'}
          autocomplete="off"
        />
      </Field>
      <Field label="Username">
        <Input
          type="text"
          name="username"
          value={profile?.username ?? ''}
          maxlength={31}
          autocomplete="off"
        />
      </Field>
      <Field label="Password">
        <Input
          type="password"
          name="password"
          maxlength={31}
          placeholder={profile
            ? profile.hasPassword
              ? 'Leave blank to keep current'
              : 'Optional'
            : undefined}
          autocomplete="new-password"
        />
      </Field>
      <Field label="Authentication type">
        <Select name="authType" value={String(profile?.authType ?? 0)}>
          {#each AUTH_OPTIONS as auth}
            <option value={String(auth)} selected={profile?.authType === auth || (!profile && auth === 0)}>
              {AUTH_TYPE_LABELS[auth]}
            </option>
          {/each}
        </Select>
      </Field>
    </div>
  {/snippet}

<GlassPanel padding="lg">
  <PanelHeader eyebrow="LTE dial-up" title="APN profiles">
    {#snippet icon()}<RadioTower size={18} />{/snippet}
  </PanelHeader>

  <Note class="mb-3.5">
    Activate, edit, add or remove LTE APN profiles. Existing profile passwords are not returned
    to the browser; leave the password field blank to keep the stored password. Activating or
    saving a profile switches the LTE WAN to that profile.
  </Note>


  {#if apn.loading && !config}
    <LoadingBlock class="min-h-24 rounded-[0.8rem]" />
  {:else if apn.error && !config}
    <LoadError message="Could not load APN profiles." error={apn.error} />
  {:else if config}
    <div class="grid gap-[0.65rem]">
      {#each config.profiles as profile (profile.profileId)}
        <div
          class={cn(
            'grid gap-[0.55rem] rounded-[0.75rem] border border-border bg-surface-soft/55 p-3',
            profile.active && 'border-brand/45',
          )}
        >
          <div class="flex flex-wrap items-start justify-between gap-[0.55rem]">
            <div class="grid gap-0.5">
              <strong class="text-[0.95rem]">{profileLabel(profile)}</strong>
              <span class="font-mono text-[0.68rem] text-dim">
                ID {profile.profileId} · {PDP_TYPE_LABELS[profile.pdpType]}
              </span>
            </div>
            <div class="flex flex-wrap items-center gap-[0.55rem]">
              {#if profile.active}<Badge tone="success" dot>Active</Badge>{/if}
              {#if profile.builtIn}<Badge tone="neutral">Built-in</Badge>{/if}
            </div>
          </div>

          <div class="flex flex-wrap gap-x-4 gap-y-[0.35rem] text-[0.72rem] text-dim">
            <span>APN <strong class="font-mono font-semibold text-fg">{profile.apn || '—'}</strong></span>
            <span>APN type <strong class="font-semibold text-fg">{APN_TYPE_LABELS[profile.apnType]}</strong></span>
            <span>Auth <strong class="font-semibold text-fg">{AUTH_TYPE_LABELS[profile.authType]}</strong></span>
            <span>Username <strong class="font-mono font-semibold text-fg">{profile.username || '—'}</strong></span>
            <span>
              Password <strong class="font-semibold text-fg">{profile.hasPassword ? 'Set (hidden)' : 'Not set'}</strong>
            </span>
          </div>

          <div class="flex flex-wrap items-center gap-[0.4rem]">
            {#if !profile.active}
              <form method="POST" action="?/profileActivate" {@attach enhanceAction}>
                <input type="hidden" name="profileId" value={profile.profileId} />
                <Button variant="soft" size="sm" type="submit">
                  <Check size={14} /> Activate
                </Button>
              </form>
            {/if}
            {#if !profile.builtIn}
              <form method="POST" action="?/profileDelete" {@attach enhanceAction}>
                <input type="hidden" name="profileId" value={profile.profileId} />
                <ConfirmButton
                  variant="danger"
                  size="sm"
                  title="Delete APN profile?"
                  message={`Delete APN profile "${profileLabel(profile)}"?`}
                  confirmLabel="Delete"
                >
                  <Trash2 size={14} /> Delete
                </ConfirmButton>
              </form>
            {/if}
          </div>

          {#if !profile.builtIn}
            <details class="border-t border-border/60 pt-2 group">
              <summary
                class="flex cursor-pointer list-none items-center gap-[0.55rem] text-[0.78rem] font-semibold text-muted [&::-webkit-details-marker]:hidden"
              >
                <Pencil size={14} /> Edit profile
              </summary>
              <form
                class="mt-[0.7rem] grid gap-[0.7rem]"
                method="POST"
                action="?/profileSave"
                {@attach enhanceAction}
              >
                <input type="hidden" name="profileId" value={profile.profileId} />
                {@render apnProfileFields(profile)}
                <FormFooter>
                  <span class="text-[0.72rem] text-dim">Saving also activates this profile.</span>
                  <Button variant="primary" size="sm" type="submit">Save profile</Button>
                </FormFooter>
              </form>
            </details>
          {/if}
        </div>
      {/each}
    </div>

    {#if config.profiles.length - config.defaultCount < config.maxProfiles}
      {#key config.profiles.length}
        <details
          class="mt-3.5 border-t border-border/60 pt-3"
          open={config.profiles.length <= config.defaultCount}
        >
          <summary
            class="flex cursor-pointer list-none items-center gap-[0.55rem] text-[0.78rem] font-semibold text-muted [&::-webkit-details-marker]:hidden"
          >
            <Plus size={14} /> Add APN profile
          </summary>
          <form
            class="mt-[0.7rem] grid gap-[0.7rem]"
            method="POST"
            action="?/profileAdd"
            {@attach enhanceAction}
          >
            {@render apnProfileFields(null)}
            <FormFooter>
              <span class="text-[0.72rem] text-dim">
                Up to {config.maxProfiles} custom profiles. The new profile is appended to the list.
              </span>
              <Button variant="primary" size="sm" type="submit">Add profile</Button>
            </FormFooter>
          </form>
        </details>
      {/key}
    {:else}
      <p class="text-[0.72rem] text-dim">
        The maximum of {config.maxProfiles} custom APN profiles is configured.
      </p>
    {/if}
  {/if}
</GlassPanel>
