<script lang="ts">
  import ShieldCheck from 'lucide-svelte/icons/shield-check';
  import { enhanceAction } from '../../attachments';
  import Banner from '../Banner.svelte';
  import Button from '../Button.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import CheckboxField from '../ui/CheckboxField.svelte';
  import Field from '../ui/Field.svelte';
  import FormFooter from '../ui/FormFooter.svelte';
  import Input from '../ui/Input.svelte';
  import LoadError from '../ui/LoadError.svelte';
  import LoadingBlock from '../ui/LoadingBlock.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';
  import type { FirewallSettings } from '../../types';

  let {
    firewallSettings,
    loading,
    error,
  }: {
    firewallSettings: FirewallSettings | null;
    loading: boolean;
    error: unknown;
  } = $props();
</script>

<GlassPanel padding="lg">
  <PanelHeader eyebrow="Security" title="DMZ &amp; UPnP">
    {#snippet icon()}<ShieldCheck size={18} />{/snippet}
  </PanelHeader>

  <Banner tone="warn">
    <strong>Exposure settings.</strong>
    <span>UPnP and DMZ can expose LAN services to the WAN. Enable only when required.</span>
  </Banner>

  {#if firewallSettings}
    <form class="grid gap-3" method="POST" action="?/firewallSettings" {@attach enhanceAction}>
      <div class="flex flex-wrap gap-x-4 gap-y-2">
        <CheckboxField
          name="upnpEnabled"
          value="1"
          checked={firewallSettings.upnpEnabled}
          label="Enable UPnP"
          class="min-h-0"
        />
        <CheckboxField
          name="dmzEnabled"
          value="1"
          checked={firewallSettings.dmzEnabled}
          label="Enable DMZ host"
          class="min-h-0"
        />
      </div>

      <Field
        label="DMZ host IP address"
        class="max-w-[28rem]"
        hint="Required when DMZ is enabled. Existing port forwarding rules are managed on the router."
      >
        <Input
          class="font-mono"
          type="text"
          name="dmzIp"
          value={firewallSettings.dmzIp}
          placeholder="192.168.1.50"
          inputmode="decimal"
        />
      </Field>

      <FormFooter>
        <span class="text-[0.72rem] text-dim">No port-forwarding or firewall rule editor is included here.</span>
        <Button variant="primary" type="submit">Save firewall settings</Button>
      </FormFooter>
    </form>
  {:else if loading}
    <LoadingBlock class="min-h-24 rounded-[0.8rem]" />
  {:else}
    <LoadError message="Could not load firewall settings." {error} />
  {/if}
</GlassPanel>
