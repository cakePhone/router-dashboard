<script lang="ts">
  import ScrollText from 'lucide-svelte/icons/scroll-text';
  import { enhanceAction } from '../../attachments';
  import Badge from '../Badge.svelte';
  import Button from '../Button.svelte';
  import GlassPanel from '../GlassPanel.svelte';
  import CheckboxField from '../ui/CheckboxField.svelte';
  import Field from '../ui/Field.svelte';
  import FormFooter from '../ui/FormFooter.svelte';
  import FormGrid from '../ui/FormGrid.svelte';
  import Input from '../ui/Input.svelte';
  import Note from '../ui/Note.svelte';
  import PanelHeader from '../ui/PanelHeader.svelte';
  import Select from '../ui/Select.svelte';
  import type { SystemLogState } from './types';

  let { logs }: { logs: SystemLogState } = $props();

  const severities = [
    'Emergency',
    'Alert',
    'Critical',
    'Error',
    'Warning',
    'Notice',
    'Info',
    'Debug',
  ];

  const facilities = [
    { value: 1, label: 'User' },
    { value: 16, label: 'Local0' },
    { value: 17, label: 'Local1' },
    { value: 18, label: 'Local2' },
    { value: 19, label: 'Local3' },
    { value: 20, label: 'Local4' },
    { value: 21, label: 'Local5' },
    { value: 22, label: 'Local6' },
    { value: 23, label: 'Local7' },
  ];
</script>

<GlassPanel padding="lg">
  <PanelHeader eyebrow="Logging" title="System log settings">
    {#snippet actions()}
      {#if logs.available}
        <Badge tone={logs.logToLocal ? 'success' : 'neutral'} dot>
          Local {logs.logToLocal ? 'on' : 'off'}
        </Badge>
        <Badge tone={logs.logToRemote ? 'accent' : 'neutral'}>
          Remote {logs.logToRemote ? 'on' : 'off'}
        </Badge>
      {/if}
    {/snippet}
    {#snippet icon()}<ScrollText size={18} />{/snippet}
  </PanelHeader>

  {#if !logs.available}
    <Note>
      System log settings are not available from this router connection.
      {#if logs.error}<span class="mt-1.5 block text-danger">{logs.error}</span>{/if}
    </Note>
  {:else}
    <Note class="mb-3.5">
      Configure local and remote syslog collection. The live log viewer and log file download use
      the router's raw CGI endpoints and are not exposed by this dashboard.
    </Note>

    <form class="grid gap-3.5" method="POST" action="?/logSettings" {@attach enhanceAction}>
      <div class="grid gap-2.5">
        <div>
          <h3 class="mb-1 text-[0.9rem] font-semibold text-fg">Local logging</h3>
          <Note>Keep router logs in local memory at or above the selected level.</Note>
        </div>
        <div class="grid grid-cols-[auto_minmax(0,240px)] items-end gap-3 max-[760px]:grid-cols-1">
          <CheckboxField
            name="logToLocal"
            value="1"
            checked={logs.logToLocal}
            label="Save locally"
            class="min-h-0 pb-2 max-[760px]:pb-0"
          />
          <Field label="Local minimum level">
            <Select name="localSeverity" value={String(logs.localSeverity)}>
              {#each severities as severity, index}
                <option value={String(index)}>{severity}</option>
              {/each}
            </Select>
          </Field>
        </div>
      </div>

      <div class="my-1 h-px bg-border"></div>

      <div class="grid gap-2.5">
        <div>
          <h3 class="mb-1 text-[0.9rem] font-semibold text-fg">Remote syslog</h3>
          <Note>Forward logs to a syslog server on the LAN or internet.</Note>
        </div>
        <CheckboxField
          name="logToRemote"
          value="1"
          checked={logs.logToRemote}
          label="Save remotely"
          class="min-h-0"
        />

        <FormGrid columns={4}>
          <Field label="Remote minimum level">
            <Select name="remoteSeverity" value={String(logs.remoteSeverity)}>
              {#each severities as severity, index}
                <option value={String(index)}>{severity}</option>
              {/each}
            </Select>
          </Field>
          <Field label="Server IP">
            <Input
              type="text"
              name="serverIP"
              value={logs.serverIP}
              placeholder="192.168.1.10"
              inputmode="numeric"
              autocomplete="off"
            />
          </Field>
          <Field label="Server port">
            <Input
              type="number"
              name="serverPort"
              min="1"
              max="65535"
              required
              value={logs.serverPort}
            />
          </Field>
          <Field label="Local facility name">
            <Select name="facility" value={String(logs.facility)}>
              {#each facilities as facility}
                <option value={String(facility.value)}>{facility.label}</option>
              {/each}
            </Select>
          </Field>
        </FormGrid>
      </div>

      <FormFooter>
        <span class="text-[0.72rem] leading-[1.45] text-dim">
          The server IP is required when remote logging is enabled. Ports use 1–65535.
        </span>
        <Button variant="primary" type="submit">Save log settings</Button>
      </FormFooter>
    </form>
  {/if}
</GlassPanel>
