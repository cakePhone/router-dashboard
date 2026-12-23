import { fail } from '@sveltejs/kit';
import { defer } from '../../lib/server/defer';
import {
	getSystemExtra,
	saveLedSchedule,
	saveLocalManagement,
	saveLogSettings,
	saveRemoteManagement,
	setLedEnabled,
	setTelnetEnabled,
} from '../../lib/server/features/system-extra';
import { checked, formString } from '../../lib/server/form';
import { publishState } from '../../lib/server/realtime/hub';
import { getRouterClient } from '../../lib/server/router/client';
import { RouterError, toApiError } from '../../lib/server/router/errors';
import { getTelemetryStore } from '../../lib/server/telemetry/store';
import { SYSTEM_TOPICS } from './topics';
import type { Actions, PageServerLoad } from './$types';

function parseInteger(form: FormData, key: string, label: string): number {
	const raw = formString(form, key).trim();
	if (!/^-?\d+$/.test(raw)) {
		throw new RouterError(`${label} must be a whole number.`, 'unsupported');
	}
	return Number(raw);
}

function parseClock(form: FormData, key: string, label: string): number {
	const raw = formString(form, key).trim();
	const match = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
	if (!match) {
		throw new RouterError(`${label} must be a time in HH:MM format.`, 'unsupported');
	}
	const hours = Number(match[1]);
	const minutes = Number(match[2]);
	if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
		throw new RouterError(`${label} must be between 00:00 and 23:59.`, 'unsupported');
	}
	return hours * 60 + minutes;
}

function clockLabel(minutes: number): string {
	return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

export const load: PageServerLoad = () => {
	const client = getRouterClient();
	return {
		snapshot: client.getSnapshotSafe(),
		events: defer(() => getTelemetryStore().getEvents(80)),
		systemExtra: getSystemExtra(client),
	};
};

export const actions: Actions = {
	reboot: async () => {
		try {
			await getRouterClient().reboot();
			getTelemetryStore().addEvent({
				type: 'reboot',
				severity: 'warn',
				title: 'Router reboot requested',
				detail: 'Reboot action triggered from the System page.',
			});
			return {
				success: 'Reboot requested. The router will be back in about a minute.',
				action: 'reboot',
			};
		} catch (error) {
			return fail(500, { error: toApiError(error), action: 'reboot' });
		}
	},

	ledPower: async ({ request }) => {
		try {
			const form = await request.formData();
			const enabled = checked(form, 'enabled');
			const client = getRouterClient();
			await setLedEnabled(client, enabled);
			getTelemetryStore().addEvent({
				type: 'config',
				severity: 'info',
				title: `LED ${enabled ? 'turned on' : 'turned off'}`,
				detail: 'LED control changed from the System page.',
			});
			const next = await getSystemExtra(client);
			publishState(SYSTEM_TOPICS.led, next.led);
			return {
				success: enabled ? 'Router LED turned on.' : 'Router LED turned off.',
				action: 'ledPower',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'ledPower' });
		}
	},

	ledSchedule: async ({ request }) => {
		try {
			const form = await request.formData();
			const nightMode = checked(form, 'nightMode');
			const startTime = parseClock(form, 'startTime', 'LED off time');
			const endTime = parseClock(form, 'endTime', 'LED on time');
			const client = getRouterClient();
			await saveLedSchedule(client, { nightMode, startTime, endTime });
			getTelemetryStore().addEvent({
				type: 'config',
				severity: 'info',
				title: 'LED night mode schedule updated',
				detail: nightMode
					? `Night mode enabled from ${clockLabel(startTime)} to ${clockLabel(endTime)}.`
					: 'Night mode disabled.',
			});
			const next = await getSystemExtra(client);
			publishState(SYSTEM_TOPICS.led, next.led);
			return {
				success: nightMode
					? `LED night mode saved (${clockLabel(startTime)}–${clockLabel(endTime)}).`
					: 'LED night mode disabled.',
				action: 'ledSchedule',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'ledSchedule' });
		}
	},

	localManagement: async ({ request }) => {
		try {
			const form = await request.formData();
			const localHttpPort = parseInteger(form, 'localHttpPort', 'Local HTTP port');
			const localHttpsPort = parseInteger(form, 'localHttpsPort', 'Local HTTPS port');
			const localHttpsEnabled = checked(form, 'localHttpsEnabled');
			const localHost = formString(form, 'localHost');
			const client = getRouterClient();
			await saveLocalManagement(client, {
				localHttpPort,
				localHttpsPort,
				localHttpsEnabled,
				localHost,
			});
			getTelemetryStore().addEvent({
				type: 'config',
				severity: 'warn',
				title: 'Local management settings updated',
				detail: `HTTP port ${localHttpPort}, HTTPS ${localHttpsEnabled ? `enabled on ${localHttpsPort}` : 'disabled'}, allow-list ${localHost.trim() || 'any'}.`,
			});
			const next = await getSystemExtra(client);
			publishState(SYSTEM_TOPICS.management, next.management);
			return {
				success:
					'Local management settings saved. Reconnect using the new port or protocol if they changed.',
				action: 'localManagement',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'localManagement' });
		}
	},

	remoteManagement: async ({ request }) => {
		try {
			const form = await request.formData();
			const remoteEnabled = checked(form, 'remoteEnabled');
			const remoteHttpsEnabled = checked(form, 'remoteHttpsEnabled');
			const remotePort = parseInteger(form, 'remotePort', 'Remote management port');
			const remoteHost = formString(form, 'remoteHost');
			const client = getRouterClient();
			await saveRemoteManagement(client, {
				remoteEnabled,
				remoteHttpsEnabled,
				remotePort,
				remoteHost,
			});
			getTelemetryStore().addEvent({
				type: 'config',
				severity: 'warn',
				title: remoteEnabled ? 'Remote management enabled' : 'Remote management disabled',
				detail: remoteEnabled
					? `Remote management on port ${remotePort} (${remoteHttpsEnabled ? 'HTTPS' : 'HTTP'}), allow-list ${remoteHost.trim() || 'everyone'}.`
					: 'Remote management turned off.',
			});
			const next = await getSystemExtra(client);
			publishState(SYSTEM_TOPICS.management, next.management);
			return {
				success: remoteEnabled
					? `Remote management saved on port ${remotePort}.`
					: 'Remote management disabled.',
				action: 'remoteManagement',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'remoteManagement' });
		}
	},

	telnet: async ({ request }) => {
		try {
			const form = await request.formData();
			const enabled = checked(form, 'enabled');
			const client = getRouterClient();
			await setTelnetEnabled(client, enabled);
			getTelemetryStore().addEvent({
				type: 'config',
				severity: 'warn',
				title: `Telnet ${enabled ? 'enabled' : 'disabled'}`,
				detail: 'Telnet access changed from the System page.',
			});
			const next = await getSystemExtra(client);
			publishState(SYSTEM_TOPICS.management, next.management);
			return {
				success: enabled ? 'Telnet enabled.' : 'Telnet disabled.',
				action: 'telnet',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'telnet' });
		}
	},

	logSettings: async ({ request }) => {
		try {
			const form = await request.formData();
			const logToLocal = checked(form, 'logToLocal');
			const localSeverity = parseInteger(form, 'localSeverity', 'Local minimum level');
			const logToRemote = checked(form, 'logToRemote');
			const remoteSeverity = parseInteger(form, 'remoteSeverity', 'Remote minimum level');
			const serverIP = formString(form, 'serverIP');
			const serverPort = parseInteger(form, 'serverPort', 'Syslog server port');
			const facility = parseInteger(form, 'facility', 'Local facility');
			const client = getRouterClient();
			await saveLogSettings(client, {
				logToLocal,
				localSeverity,
				logToRemote,
				remoteSeverity,
				serverIP,
				serverPort,
				facility,
			});
			getTelemetryStore().addEvent({
				type: 'config',
				severity: 'info',
				title: 'System log settings updated',
				detail: `Local logging ${logToLocal ? 'on' : 'off'}, remote syslog ${logToRemote ? `on (${serverIP.trim()}:${serverPort})` : 'off'}.`,
			});
			const next = await getSystemExtra(client);
			publishState(SYSTEM_TOPICS.logs, next.logs);
			return {
				success: 'System log settings saved.',
				action: 'logSettings',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'logSettings' });
		}
	},
};
