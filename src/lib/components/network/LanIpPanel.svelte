<script lang="ts">
  import { enhanceAction } from '../../attachments';
  import Badge from '../Badge.svelte';
  import Banner from '../Banner.svelte';
  import Button from '../Button.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import ConfirmButton from '../ui/ConfirmButton.svelte';
  import CheckboxField from '../ui/CheckboxField.svelte';
  import EmptyState from '../ui/EmptyState.svelte';
  import Field from '../ui/Field.svelte';
  import FormFooter from '../ui/FormFooter.svelte';
  import Input from '../ui/Input.svelte';
  import LoadingBlock from '../ui/LoadingBlock.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';

  interface LanConfig {
    ipv4: string;
    netmask: string;
    mac?: string;
  }

  let { lan, loading = false }: { lan: LanConfig | null; loading?: boolean } = $props();
</script>

<GlassPanel padding="lg">
  <PanelHeader eyebrow="LAN" title="LAN IPv4 &amp; subnet mask">
    {#snippet actions()}
      <Badge tone="warn">Reboots router</Badge>
    {/snippet}
  </PanelHeader>

  <Banner tone="warn">
    <strong>Changing LAN addressing reboots the router and disconnects every client.</strong>
    You must reconnect using the new address. DHCP pool, gateway, DNS and static reservations are
    not changed by this form; review them after the router returns.
  </Banner>

  {#if loading && !lan}
    <LoadingBlock class="min-h-56" />
  {:else if lan}
    <form
      class="grid gap-3.5"
      method="POST"
      action="?/lanSave"
      {@attach enhanceAction}
    >
      <div
        class="grid grid-cols-[repeat(2,minmax(0,1fr))_auto] items-end gap-3 max-[760px]:grid-cols-1"
      >
        <Field label="LAN IPv4 address">
          <Input
            class="font-mono"
            type="text"
            name="ipv4"
            value={lan.ipv4}
            required
            inputmode="decimal"
            autocomplete="off"
            placeholder="192.168.1.1"
          />
        </Field>
        <Field label="Subnet mask">
          <Input
            class="font-mono"
            type="text"
            name="netmask"
            value={lan.netmask}
            required
            inputmode="decimal"
            autocomplete="off"
            placeholder="255.255.255.0"
          />
        </Field>
        <div class="grid gap-1.5">
          <span class="font-mono text-[0.6875rem] uppercase tracking-[0.06em] text-dim">LAN MAC</span>
          <span class="flex min-h-[38px] items-center font-mono text-sm text-fg">{lan.mac ?? '—'}</span>
        </div>
      </div>

      <CheckboxField
        name="confirm"
        value="1"
        required
        class="min-h-0 items-start text-[0.78rem] leading-[1.4] [&_input]:mt-0.5"
        label="I understand the router will reboot and all clients will be disconnected."
      />

      <FormFooter>
        <span class="text-[0.72rem] text-dim">Current: {lan.ipv4} / {lan.netmask}</span>
        <ConfirmButton
          variant="danger"
          size="md"
          title="Change LAN addressing?"
          confirmLabel="Save LAN &amp; reboot"
          message={(form) => {
            const data = form ? new FormData(form) : new FormData();
            const ipv4 = String(data.get('ipv4') ?? '').trim() || '?';
            const netmask = String(data.get('netmask') ?? '').trim() || '?';
            return `Change LAN IPv4 to ${ipv4} with subnet mask ${netmask}? The router will reboot and disconnect all wired and wireless clients.`;
          }}
        >
          Save LAN &amp; reboot
        </ConfirmButton>
      </FormFooter>
    </form>
  {:else}
    <EmptyState description="LAN IPv4 configuration is unavailable." />
  {/if}
</GlassPanel>
