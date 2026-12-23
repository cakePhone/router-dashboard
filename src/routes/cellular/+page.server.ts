import { fail } from '@sveltejs/kit';
import { defer } from '../../lib/server/defer';
import {
	activateApnProfile,
	addApnProfile,
	applySimPinAction,
	deleteApnProfile,
	getApnConfiguration,
	getCellLockConfiguration,
	getLteDataSettings,
	getNetworkConfiguration,
	getSimPinConfiguration,
	saveApnProfile,
	saveLteDataSettings,
	setBandSelection,
	setCellLock,
	setNetworkOperator,
	setPreferredNetworkMode,
} from '../../lib/server/features/cellular-extra';
import { checked, formString } from '../../lib/server/form';
import { getRouterClient } from '../../lib/server/router/client';
import { toApiError } from '../../lib/server/router/errors';
import { getTelemetryStore } from '../../lib/server/telemetry/store';
import { publishState } from '../../lib/server/realtime/hub';
import { REALTIME_TOPICS } from '../../lib/realtime/protocol';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	const client = getRouterClient();
	return {
		snapshot: client.getSnapshotSafe(),
		signalHistory: defer(() => getTelemetryStore().getSignalHistory(24)),
		recentSignals: defer(() => getTelemetryStore().getRecentSignalSamples(6)),
		apn: getApnConfiguration(client),
		network: getNetworkConfiguration(client),
		cellLock: getCellLockConfiguration(client),
		simPin: getSimPinConfiguration(client),
		dataSettings: getLteDataSettings(client),
	};
};

export const actions: Actions = {
	profileActivate: async ({ request }) => {
		const form = await request.formData();
		const profileId = formString(form, 'profileId').trim();
		try {
			await activateApnProfile(getRouterClient(), profileId);
			publishState(REALTIME_TOPICS.cellularApn, await getApnConfiguration(getRouterClient()));
			getTelemetryStore().addEvent({
				type: 'config',
				severity: 'info',
				title: 'APN profile activated',
				detail: `Profile ${profileId} selected on the LTE WAN.`,
			});
			return { success: 'APN profile activated.', action: 'profileActivate' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'profileActivate' });
		}
	},

	profileSave: async ({ request }) => {
		const form = await request.formData();
		const profileId = formString(form, 'profileId').trim();
		const input = {
			profileName: formString(form, 'profileName'),
			pdpType: formString(form, 'pdpType'),
			apnType: formString(form, 'apnType'),
			apn: formString(form, 'apn'),
			username: formString(form, 'username'),
			password: formString(form, 'password'),
			authType: formString(form, 'authType'),
		};
		try {
			await saveApnProfile(getRouterClient(), profileId, input);
			publishState(REALTIME_TOPICS.cellularApn, await getApnConfiguration(getRouterClient()));
			getTelemetryStore().addEvent({
				type: 'config',
				severity: 'info',
				title: 'APN profile updated',
				detail: `Profile ${input.profileName} saved and activated.`,
			});
			return { success: 'APN profile saved and activated.', action: 'profileSave' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'profileSave' });
		}
	},

	profileAdd: async ({ request }) => {
		const form = await request.formData();
		const input = {
			profileName: formString(form, 'profileName'),
			pdpType: formString(form, 'pdpType'),
			apnType: formString(form, 'apnType'),
			apn: formString(form, 'apn'),
			username: formString(form, 'username'),
			password: formString(form, 'password'),
			authType: formString(form, 'authType'),
		};
		try {
			await addApnProfile(getRouterClient(), input);
			publishState(REALTIME_TOPICS.cellularApn, await getApnConfiguration(getRouterClient()));
			getTelemetryStore().addEvent({
				type: 'config',
				severity: 'info',
				title: 'APN profile added',
				detail: `Profile ${input.profileName} created.`,
			});
			return { success: 'APN profile added.', action: 'profileAdd' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'profileAdd' });
		}
	},

	profileDelete: async ({ request }) => {
		const form = await request.formData();
		const profileId = formString(form, 'profileId').trim();
		try {
			await deleteApnProfile(getRouterClient(), profileId);
			publishState(REALTIME_TOPICS.cellularApn, await getApnConfiguration(getRouterClient()));
			getTelemetryStore().addEvent({
				type: 'config',
				severity: 'warn',
				title: 'APN profile deleted',
				detail: `Profile ${profileId} removed from the LTE WAN.`,
			});
			return { success: 'APN profile deleted.', action: 'profileDelete' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'profileDelete' });
		}
	},

	networkMode: async ({ request }) => {
		const form = await request.formData();
		const mode = formString(form, 'networkPreferredMode');
		try {
			await setPreferredNetworkMode(getRouterClient(), mode);
			publishState(
				REALTIME_TOPICS.cellularNetwork,
				await getNetworkConfiguration(getRouterClient()),
			);
			getTelemetryStore().addEvent({
				type: 'config',
				severity: 'warn',
				title: 'Preferred network mode updated',
				detail: `LTE network mode set to ${mode}.`,
			});
			return { success: 'Preferred network mode saved.', action: 'networkMode' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'networkMode' });
		}
	},

	bands: async ({ request }) => {
		const form = await request.formData();
		const mode = formString(form, 'bandMode');
		const bands = form.getAll('bands').map((value) => (typeof value === 'string' ? value : ''));
		try {
			await setBandSelection(getRouterClient(), mode, bands);
			publishState(
				REALTIME_TOPICS.cellularNetwork,
				await getNetworkConfiguration(getRouterClient()),
			);
			getTelemetryStore().addEvent({
				type: 'config',
				severity: 'warn',
				title: 'LTE band selection updated',
				detail:
					mode === 'manual'
						? `Manual bands: ${bands.join(', ')}`
						: 'Band selection set to automatic.',
			});
			return { success: 'Band selection saved.', action: 'bands' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'bands' });
		}
	},

	operator: async ({ request }) => {
		const form = await request.formData();
		const mode = formString(form, 'operatorMode');
		try {
			await setNetworkOperator(
				getRouterClient(),
				mode,
				formString(form, 'mcc'),
				formString(form, 'mnc'),
				formString(form, 'isp'),
			);
			publishState(
				REALTIME_TOPICS.cellularNetwork,
				await getNetworkConfiguration(getRouterClient()),
			);
			getTelemetryStore().addEvent({
				type: 'config',
				severity: 'warn',
				title: 'Network operator selection updated',
				detail:
					mode === 'manual' ? 'Manual operator selection saved.' : 'Automatic operator selection.',
			});
			return { success: 'Network operator selection saved.', action: 'operator' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'operator' });
		}
	},

	cellLock: async ({ request }) => {
		const form = await request.formData();
		const lock = checked(form, 'lock');
		const cid = formString(form, 'cid');
		const earfcn = formString(form, 'earfcn');
		const pci = formString(form, 'pci');
		try {
			await setCellLock(getRouterClient(), { lock, cid, earfcn, pci });
			publishState(
				REALTIME_TOPICS.cellularCellLock,
				await getCellLockConfiguration(getRouterClient()),
			);
			getTelemetryStore().addEvent({
				type: 'config',
				severity: 'warn',
				title: lock ? 'Serving-cell lock enabled' : 'Serving-cell lock disabled',
				detail: lock ? `EARFCN ${earfcn.trim()}, PCI ${pci.trim()}` : 'Cell lock released.',
			});
			return {
				success: lock ? 'Serving-cell lock applied.' : 'Serving-cell lock released.',
				action: 'cellLock',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'cellLock' });
		}
	},

	pinAction: async ({ request }) => {
		const form = await request.formData();
		const input = {
			action: formString(form, 'simAction'),
			pin: formString(form, 'pin'),
			newPin: formString(form, 'newPin'),
			confirmPin: formString(form, 'confirmPin'),
			puk: formString(form, 'puk'),
			autoUnlock: checked(form, 'autoUnlock'),
			confirm: checked(form, 'confirm'),
		};
		try {
			await applySimPinAction(getRouterClient(), input);
			publishState(REALTIME_TOPICS.cellularSimPin, await getSimPinConfiguration(getRouterClient()));
			getTelemetryStore().addEvent({
				type: 'config',
				severity: 'warn',
				title: 'SIM PIN action completed',
				detail: `SIM action: ${input.action}`,
			});
			return {
				success: 'SIM PIN action completed. State updated.',
				action: 'pinAction',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'pinAction' });
		}
	},

	dataSettings: async ({ request }) => {
		const form = await request.formData();
		const input = {
			enabled: checked(form, 'enabled'),
			allowance: formString(form, 'allowance'),
			allowanceUnit: formString(form, 'allowanceUnit'),
			warningPercent: formString(form, 'warningPercent'),
			smsAlert: formString(form, 'smsAlert'),
			monthlyReset: checked(form, 'monthlyReset'),
			resetDay: formString(form, 'resetDay'),
			adjust: formString(form, 'adjust'),
			adjustUnit: formString(form, 'adjustUnit'),
		};
		try {
			await saveLteDataSettings(getRouterClient(), input);
			publishState(
				REALTIME_TOPICS.cellularDataSettings,
				await getLteDataSettings(getRouterClient()),
			);
			getTelemetryStore().addEvent({
				type: 'config',
				severity: 'info',
				title: 'LTE data settings updated',
				detail: input.enabled ? 'Router data limit saved.' : 'Router data limit disabled.',
			});
			return { success: 'Data settings saved.', action: 'dataSettings' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'dataSettings' });
		}
	},
};
