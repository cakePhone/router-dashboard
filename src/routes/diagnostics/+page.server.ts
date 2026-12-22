import { fail } from '@sveltejs/kit';
import {
	runConnectivityChecks,
	runDnsLookup,
	runPing,
	runTraceroute,
} from '../../lib/server/diagnostics';
import {
	mockRouterTraffic,
	pollRouterDiagnostic,
	readRouterTrafficStats,
	startRouterDiagnostic,
	type RouterDiagnosticResult,
} from '../../lib/server/features/diagnostics-extra';
import { getRouterClient } from '../../lib/server/router/client';
import { toApiError } from '../../lib/server/router/errors';
import { getTelemetryStore } from '../../lib/server/telemetry/store';
import type { ApiError } from '../../lib/types';
import type { Actions, PageServerLoad } from './$types';

function readField(form: FormData, key: string, fallback = ''): string {
	const value = form.get(key);
	if (typeof value !== 'string') return fallback;
	const trimmed = value.trim();
	return trimmed || fallback;
}

function readFirstField(form: FormData, keys: string[], fallback = ''): string {
	for (const key of keys) {
		const value = readField(form, key);
		if (value) return value;
	}
	return fallback;
}

function probeError(message: string): ApiError {
	return { code: 'unsupported', message };
}

function logRouterDiagnostic(result: RouterDiagnosticResult): void {
	if (result.status === 'running') return;
	const store = getTelemetryStore();
	const detail =
		result.steps
			.map(
				(step) =>
					`${step.label}: ${step.status}${step.code ? ` (${step.code})` : ''} — ${step.detail}`,
			)
			.join('; ') || result.message;
	store.addEvent({
		type: 'diagnostic',
		severity: result.status === 'pass' ? 'info' : 'warn',
		title: `${result.simulated ? 'Simulated router diagnostic' : 'Router diagnostic'} — ${
			result.status === 'pass' ? 'passed' : result.status === 'fail' ? 'failed' : 'error'
		}`,
		detail,
	});
}

export const load: PageServerLoad = () => {
	const client = getRouterClient();
	const simulated = client.mode === 'mock';

	return {
		mode: client.mode,
		simulated,
		mockRouterTraffic: simulated ? mockRouterTraffic() : null,
	};
};

export const actions: Actions = {
	connectivity: async () => {
		const client = getRouterClient();
		const store = getTelemetryStore();

		try {
			const report = await runConnectivityChecks(client);
			const failed = report.steps.filter((step) => step.status === 'fail').length;
			const unavailable = report.steps.filter((step) => step.status === 'unavailable').length;
			const allOk = failed === 0 && unavailable === 0;
			const summary = report.steps
				.map(
					(step) =>
						`${step.label}: ${step.status}${step.latencyMs !== undefined ? ` (${step.latencyMs} ms)` : ''}`,
				)
				.join('; ');

			store.addEvent({
				type: 'diagnostic',
				severity: allOk ? 'info' : 'warn',
				title: `${report.simulated ? 'Simulated connectivity check' : 'Connectivity check'} — ${
					allOk ? 'all layers OK' : failed > 0 ? `${failed} failed` : `${unavailable} unavailable`
				}`,
				detail: summary,
			});

			const message = report.simulated
				? 'Simulated connectivity check completed (demo mode).'
				: allOk
					? 'All connectivity layers responded.'
					: `Connectivity check completed${failed > 0 ? ` with ${failed} failed` : ''}${
							unavailable > 0 ? `${failed > 0 ? ' and' : ' with'} ${unavailable} unavailable` : ''
						}.`;

			return { success: message, result: report, action: 'connectivity' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'connectivity' });
		}
	},

	ping: async ({ request }) => {
		const client = getRouterClient();
		const store = getTelemetryStore();
		const form = await request.formData();
		const target = readFirstField(form, ['target', 'host']);
		const countValue = Number(readField(form, 'count', '4'));
		const count = Number.isFinite(countValue) ? countValue : 4;
		const simulated = client.mode === 'mock';

		try {
			const result = await runPing(target, count, {}, simulated);
			const loss = result.packetLossPercent;
			const detail = result.available
				? `${result.received ?? 0}/${result.transmitted ?? 0} replies · ${loss ?? 0}% loss · min/avg/max ${result.minMs ?? '-'}/${result.avgMs ?? '-'}/${result.maxMs ?? '-'} ms${result.simulated ? ' (simulated)' : ''}`
				: (result.error ?? 'Ping probe unavailable.');

			store.addEvent({
				type: 'diagnostic',
				severity: result.available && (loss ?? 0) === 0 ? 'info' : 'warn',
				title: `${result.simulated ? 'Simulated ping' : 'Ping'} ${result.target || target || 'target'}`,
				detail,
			});

			if (!result.available) {
				return {
					error: probeError(result.error ?? 'Ping is unavailable.'),
					result,
					action: 'ping',
				};
			}

			return {
				success: result.simulated
					? `Simulated ping to ${result.target} completed (demo mode).`
					: `Ping to ${result.target} completed.`,
				result,
				action: 'ping',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'ping' });
		}
	},

	traceroute: async ({ request }) => {
		const client = getRouterClient();
		const store = getTelemetryStore();
		const form = await request.formData();
		const target = readFirstField(form, ['target', 'host']);
		const maxHopsValue = Number(readFirstField(form, ['maxHops', 'max_hops', 'hops'], '20'));
		const maxHops = Number.isFinite(maxHopsValue) ? maxHopsValue : 20;
		const simulated = client.mode === 'mock';

		try {
			const result = await runTraceroute(target, maxHops, {}, simulated);
			const chain = result.hops
				.slice(0, 10)
				.map(
					(hop) =>
						`${hop.hop}:${hop.host}${hop.latencyMs !== undefined ? ` (${hop.latencyMs} ms)` : ''}`,
				)
				.join(' → ');
			const detail = result.available
				? `${result.hops.length} hops${chain ? ` · ${chain}${result.hops.length > 10 ? ' → …' : ''}` : ''}${result.simulated ? ' (simulated)' : ''}`
				: (result.error ?? 'Traceroute probe unavailable.');

			store.addEvent({
				type: 'diagnostic',
				severity: result.available ? 'info' : 'warn',
				title: `${result.simulated ? 'Simulated traceroute' : 'Traceroute'} ${result.target || target || 'target'}`,
				detail,
			});

			if (!result.available) {
				return {
					error: probeError(result.error ?? 'Traceroute is unavailable.'),
					result,
					action: 'traceroute',
				};
			}

			return {
				success: result.simulated
					? `Simulated traceroute to ${result.target} completed (demo mode).`
					: `Traceroute to ${result.target} completed.`,
				result,
				action: 'traceroute',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'traceroute' });
		}
	},

	dns: async ({ request }) => {
		const client = getRouterClient();
		const store = getTelemetryStore();
		const form = await request.formData();
		const hostname = readFirstField(form, ['hostname', 'host', 'target']);
		const type = readFirstField(form, ['type', 'recordType', 'record_type'], 'A').toUpperCase();
		const simulated = client.mode === 'mock';

		try {
			const result = await runDnsLookup(hostname, type, {}, simulated);
			const records = result.records;
			const detail = result.available
				? `${result.type} · ${records.length} record${records.length === 1 ? '' : 's'}${
						records.length
							? `: ${records.slice(0, 6).join(', ')}${records.length > 6 ? ', …' : ''}`
							: ''
					}${result.durationMs !== undefined ? ` (${result.durationMs} ms)` : ''}${result.simulated ? ' (simulated)' : ''}`
				: (result.error ?? 'DNS lookup failed.');

			store.addEvent({
				type: 'diagnostic',
				severity: result.available ? 'info' : 'warn',
				title: `${result.simulated ? 'Simulated DNS' : 'DNS'} ${result.type} ${result.hostname || hostname || 'lookup'}`,
				detail,
			});

			if (!result.available) {
				return {
					error: probeError(result.error ?? 'DNS lookup failed.'),
					result,
					action: 'dns',
				};
			}

			return {
				success: result.simulated
					? `Simulated DNS ${result.type} lookup for ${result.hostname} completed (demo mode).`
					: `DNS ${result.type} lookup for ${result.hostname} completed.`,
				result,
				action: 'dns',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'dns' });
		}
	},

	routerDiagnostic: async () => {
		const client = getRouterClient();
		try {
			const result = await startRouterDiagnostic(client);
			logRouterDiagnostic(result);
			if (result.status === 'pass') {
				return {
					success: result.simulated
						? 'Simulated router diagnostic completed (demo mode).'
						: 'Router diagnostic passed.',
					result,
					action: 'routerDiagnostic',
				};
			}
			if (result.status === 'fail' || result.status === 'error') {
				return {
					error: probeError(result.message),
					result,
					action: 'routerDiagnostic',
				};
			}
			return {
				success: result.simulated
					? 'Simulated router diagnostic started (demo mode).'
					: 'Router diagnostic started; polling for the NCSI result.',
				result,
				action: 'routerDiagnostic',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'routerDiagnostic' });
		}
	},

	routerDiagnosticPoll: async ({ request }) => {
		const client = getRouterClient();
		const form = await request.formData();
		const lte = readField(form, 'lte') === '1';
		try {
			const result = await pollRouterDiagnostic(client, { lte });
			logRouterDiagnostic(result);
			if (result.status === 'pass') {
				return {
					success: result.simulated
						? 'Simulated router diagnostic completed (demo mode).'
						: 'Router diagnostic passed.',
					result,
					action: 'routerDiagnosticPoll',
				};
			}
			if (result.status === 'fail' || result.status === 'error') {
				return {
					error: probeError(result.message),
					result,
					action: 'routerDiagnosticPoll',
				};
			}
			return { result, action: 'routerDiagnosticPoll' };
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'routerDiagnosticPoll' });
		}
	},

	routerTraffic: async () => {
		const client = getRouterClient();
		try {
			const traffic = await readRouterTrafficStats(client);
			return {
				success: traffic.simulated
					? 'Simulated router traffic statistics loaded (demo mode).'
					: `Router traffic statistics loaded (${traffic.devices.length} device${
							traffic.devices.length === 1 ? '' : 's'
						}).`,
				traffic,
				action: 'routerTraffic',
			};
		} catch (error) {
			return fail(400, { error: toApiError(error), action: 'routerTraffic' });
		}
	},
};
