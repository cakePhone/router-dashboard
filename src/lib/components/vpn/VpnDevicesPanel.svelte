<script lang="ts">
  import Plus from 'lucide-svelte/icons/plus';
  import { enhanceAction } from '../../attachments';
  import Badge from '../Badge.svelte';
  import Button from '../Button.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import CheckboxField from '../ui/CheckboxField.svelte';
  import EmptyState from '../ui/EmptyState.svelte';
  import Field from '../ui/Field.svelte';
  import Input from '../ui/Input.svelte';
  import Note from '../ui/Note.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';
  import type { VpnClientDevice } from '../../server/features/vpn';
  import ConfirmButton from '../ui/ConfirmButton.svelte';

  let { devices }: { devices: VpnClientDevice[] } = $props();
</script>

<GlassPanel padding="lg">
  <PanelHeader eyebrow="VPN client" title="Device access list">
    {#snippet actions()}
      <Badge tone="neutral">{devices.length} device{devices.length === 1 ? '' : 's'}</Badge>
    {/snippet}
  </PanelHeader>

  <Note class="mb-3.5">
    Devices in this list are allowed to route through the VPN client. The router identifies each
    entry by MAC address and fills in the device name and connection type where it can.
  </Note>

  {#if devices.length === 0}
    <EmptyState description="No devices are configured for VPN client access." />
  {:else}
    <div class="grid gap-2">
      {#each devices as device (device.stack)}
        <div
          class="flex flex-wrap items-center justify-between gap-[0.7rem] rounded-[0.7rem] border border-border bg-surface-soft/55 px-3 py-2.5"
        >
          <div class="flex min-w-0 flex-wrap items-center gap-[0.55rem]">
            <Badge tone={device.enabled ? 'success' : 'neutral'} dot>
              {device.enabled ? 'Allowed' : 'Blocked'}
            </Badge>
            <div class="grid min-w-0 gap-0.5">
              <strong class="break-anywhere text-[0.85rem]">{device.deviceName || device.mac}</strong>
              <span class="font-mono text-[0.7rem] text-dim">{device.mac}</span>
            </div>
            <span class="text-[0.7rem] text-dim">{device.type}</span>
          </div>
          <div class="flex flex-wrap items-center gap-[0.35rem]">
            <form method="POST" action="?/toggleDevice" {@attach enhanceAction}>
              <input type="hidden" name="stack" value={device.stack} />
              <input type="hidden" name="enabled" value={device.enabled ? '0' : '1'} />
              <Button variant="soft" size="sm" type="submit">
                {device.enabled ? 'Block' : 'Allow'}
              </Button>
            </form>
            <form method="POST" action="?/deleteDevice" {@attach enhanceAction}>
              <input type="hidden" name="stack" value={device.stack} />
              <ConfirmButton
                variant="danger"
                size="sm"
                title="Remove device?"
                message={`Remove ${device.mac} from the VPN device list?`}
                confirmLabel="Remove"
              >
                Remove
              </ConfirmButton>
            </form>
          </div>
        </div>
      {/each}
    </div>
  {/if}

  <div class="mt-3.5 border-t border-border pt-3.5">
    {#key devices.length}
      <form method="POST" action="?/addDevice" {@attach enhanceAction}>
        <div class="flex flex-wrap items-end gap-2.5">
          <Field label="MAC address" class="flex-[1_1_220px]">
            <Input
              class="font-mono"
              type="text"
              name="mac"
              required
              placeholder="00:1A:2B:3C:4D:5E"
              autocomplete="off"
            />
          </Field>
          <CheckboxField
            name="enabled"
            value="1"
            checked={true}
            label="Allow VPN access"
            class="h-[38px] min-h-0"
          />
          <Button variant="primary" type="submit">
            <Plus size={16} />
            Add device
          </Button>
        </div>
      </form>
    {/key}
  </div>
</GlassPanel>
