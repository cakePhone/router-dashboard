<script lang="ts">
  import { enhanceAction } from '../../attachments';
  import Button from '../Button.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import CheckboxField from '../ui/CheckboxField.svelte';
  import Field from '../ui/Field.svelte';
  import FormFooter from '../ui/FormFooter.svelte';
  import FormGrid from '../ui/FormGrid.svelte';
  import Input from '../ui/Input.svelte';
  import LoadError from '../ui/LoadError.svelte';
  import LoadingBlock from '../ui/LoadingBlock.svelte';
  import Note from '../ui/Note.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';
  import type { DhcpConfiguration } from '../../types';

  let { dhcpConfig }: { dhcpConfig: Promise<DhcpConfiguration> } = $props();
</script>

<GlassPanel padding="lg">
  <PanelHeader eyebrow="Network" title="DHCP server">
    {#snippet icon()}
      <span class="font-mono text-[0.68rem] uppercase tracking-[0.08em]">LAN</span>
    {/snippet}
  </PanelHeader>

  {#await dhcpConfig}
    <div class="grid grid-cols-2 gap-3 max-[760px]:grid-cols-1" aria-busy="true">
      <LoadingBlock class="min-h-32 rounded-[0.8rem]" />
      <LoadingBlock class="min-h-32 rounded-[0.8rem]" />
    </div>
  {:then config}
    <form class="grid gap-3" method="POST" action="?/dhcpConfig" {@attach enhanceAction}>
      <div class="flex flex-wrap gap-x-4 gap-y-2">
        <CheckboxField
          name="enabled"
          value="1"
          checked={config.enabled}
          label="Enable DHCP server"
          class="min-h-0"
        />
      </div>

      <FormGrid columns={4}>
        <Field label="Pool start">
          <Input type="text" name="minAddress" required value={config.minAddress} />
        </Field>
        <Field label="Pool end">
          <Input type="text" name="maxAddress" required value={config.maxAddress} />
        </Field>
        <Field label="Lease (minutes)">
          <Input
            type="number"
            name="leaseMinutes"
            min="1"
            max="2880"
            required
            value={config.leaseMinutes}
          />
        </Field>
        <Field label="Gateway">
          <Input type="text" name="gateway" required value={config.gateway} />
        </Field>
      </FormGrid>

      <FormGrid columns={3}>
        <Field label="DNS 1">
          <Input
            type="text"
            name="dns1"
            value={config.dnsServers[0] ?? ''}
            placeholder="Optional"
          />
        </Field>
        <Field label="DNS 2">
          <Input
            type="text"
            name="dns2"
            value={config.dnsServers[1] ?? ''}
            placeholder="Optional"
          />
        </Field>
        <Field label="Domain name">
          <Input
            type="text"
            name="domainName"
            value={config.domainName}
            placeholder="Optional"
          />
        </Field>
      </FormGrid>

      <FormFooter>
        <span class="text-[0.72rem] text-dim">
          Changing LAN addressing is intentionally not included here. Static reservations, leases
          and IP conflicts are managed on <a class="text-brand underline underline-offset-2" href="/network">Network</a>.
        </span>
        <Button variant="primary" type="submit">Save DHCP settings</Button>
      </FormFooter>
    </form>
  {:catch error}
    <LoadError message="Could not load DHCP settings." {error} />
  {/await}

  <div class="my-4 h-px bg-border"></div>

  <Note>
    DHCP reservations can be added, edited, enabled, disabled or deleted from
    <a class="text-brand underline underline-offset-2" href="/network">Network</a>.
  </Note>
</GlassPanel>
