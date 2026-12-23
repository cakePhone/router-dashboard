<script lang="ts">
  import Activity from 'lucide-svelte/icons/activity';
  import { enhanceAction } from '../../attachments';
  import Badge from '../Badge.svelte';
  import Button from '../Button.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import CheckboxField from '../ui/CheckboxField.svelte';
  import FormFooter from '../ui/FormFooter.svelte';
  import LoadError from '../ui/LoadError.svelte';
  import LoadingBlock from '../ui/LoadingBlock.svelte';
  import Note from '../ui/Note.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';
  import type { LteSettings } from '../../types';

  let {
    lteSettings,
    loading,
    error,
  }: {
    lteSettings: LteSettings | null;
    loading: boolean;
    error: unknown;
  } = $props();
</script>

<GlassPanel padding="lg">
  <PanelHeader eyebrow="Cellular" title="Mobile network controls">
    {#snippet icon()}<Activity size={18} />{/snippet}
  </PanelHeader>

  {#if lteSettings}
    <form class="grid gap-3" method="POST" action="?/lteSettings" {@attach enhanceAction}>
      <div class="flex flex-wrap gap-x-4 gap-y-2">
        <CheckboxField
          name="mobileData"
          value="1"
          checked={lteSettings.mobileData}
          label="Enable mobile data"
          class="min-h-0"
        />
        <CheckboxField
          name="roaming"
          value="1"
          checked={lteSettings.roaming}
          label="Allow data roaming"
          class="min-h-0"
        />
      </div>

      <Note>
        Changing mobile data or roaming can interrupt the LTE connection. NAT is currently
        <strong class="text-muted">{lteSettings.natEnabled ? ' enabled' : ' disabled'}</strong>. Current cell and signal
        history are on <a class="text-brand underline underline-offset-2" href="/cellular">Cellular</a>; APN profiles and manual network selection
        are not exposed in this release.
      </Note>

      <FormFooter>
        <Badge tone={lteSettings.mobileData ? 'success' : 'warn'} dot>
          {lteSettings.mobileData ? 'Mobile data on' : 'Mobile data off'}
        </Badge>
        <Button variant="primary" type="submit">Save mobile settings</Button>
      </FormFooter>
    </form>
  {:else if loading}
    <LoadingBlock class="min-h-24 rounded-[0.8rem]" />
  {:else}
    <LoadError message="Could not load mobile network settings." {error} />
  {/if}
</GlassPanel>
