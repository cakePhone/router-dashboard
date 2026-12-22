import { fail } from '@sveltejs/kit';
import { defer } from '../../lib/server/defer';
import { collectOnce } from '../../lib/server/telemetry/collector';
import { getTelemetryStore } from '../../lib/server/telemetry/store';
import type { ApiError } from '../../lib/types';
import type { Actions, PageServerLoad } from './$types';
import { formString } from '../../lib/server/form';

function invalid(action: string, message: string) {
	return fail(400, {
		error: { code: 'unsupported', message } satisfies ApiError,
		action,
	});
}

export const load: PageServerLoad = () => {
	return {
		thresholds: defer(() => getTelemetryStore().getThresholds()),
		alerts: defer(() => getTelemetryStore().getAlerts()),
		latestSample: defer(() => getTelemetryStore().getLatestSample()),
		history: defer(() => getTelemetryStore().getTrafficSeries(24)),
	};
};

export const actions: Actions = {
	thresholds: async ({ request }) => {
		const form = await request.formData();
		const rawPercent = formString(form, 'dataLimitWarningPercent').trim();
		const percent = Number(rawPercent);

		if (rawPercent === '' || !Number.isFinite(percent) || percent < 1 || percent > 100) {
			return invalid('thresholds', 'Warning percent must be a number between 1 and 100.');
		}

		const store = getTelemetryStore();
		const saved = store.setThresholds({
			dataLimitWarningPercent: Math.round(percent),
		});

		store.addEvent({
			type: 'config',
			severity: 'info',
			title: 'Traffic warning updated',
			detail: `Alert when router data usage reaches ${saved.dataLimitWarningPercent}% of the router data limit.`,
		});

		return {
			success: 'Traffic warning saved.',
			action: 'thresholds',
		};
	},

	acknowledge: async ({ request }) => {
		const form = await request.formData();
		const id = formString(form, 'id').trim();

		if (!id) return invalid('acknowledge', 'Missing alert id.');

		const store = getTelemetryStore();
		if (!store.acknowledgeAlert(id)) {
			return fail(404, {
				error: {
					code: 'unsupported',
					message: 'Alert not found.',
				} satisfies ApiError,
				action: 'acknowledge',
			});
		}

		return { success: 'Alert acknowledged.', action: 'acknowledge' };
	},

	sample: async () => {
		const ok = await collectOnce();
		if (!ok) {
			return fail(502, {
				error: {
					code: 'network',
					message: 'Router poll failed; check connection',
				} satisfies ApiError,
				action: 'sample',
			});
		}

		return { success: 'Sample recorded.', action: 'sample' };
	},
};
