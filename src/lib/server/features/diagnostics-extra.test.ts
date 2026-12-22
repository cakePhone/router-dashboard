import { describe, expect, it } from 'vite-plus/test';
import type { Act, ActResponse } from '../router/act';
import {
	ACT_OID_DIAG_TOOL,
	ACT_OP_DIAG_STARTDIAG,
	mockRouterDiagnostic,
	mockRouterTraffic,
	popStack,
	pollRouterDiagnostic,
	readRouterTrafficStats,
	startRouterDiagnostic,
} from './diagnostics-extra';

function makeClient(
	handler: (acts: Act[], index: number) => ActResponse | Promise<ActResponse>,
	mode = 'live',
): { client: { mode: string; actBatch: (acts: Act[]) => Promise<ActResponse> }; calls: Act[][] } {
	const calls: Act[][] = [];
	return {
		calls,
		client: {
			mode,
			async actBatch(acts) {
				calls.push(acts);
				return handler(acts, calls.length - 1);
			},
		},
	};
}

describe('router diagnostics feature', () => {
	it('pops stacks like the router web UI helper', () => {
		expect(popStack('2,1,1,0,0,0', 1)).toBe('2,1,0,0,0,0');
		expect(popStack('2,1,1,0,0,0', 2)).toBe('2,0,0,0,0,0');
		expect(popStack('2,1,0,0,0,0', 1)).toBe('2,0,0,0,0,0');
	});

	it('returns simulated demo results without touching actBatch', async () => {
		let called = false;
		const result = await startRouterDiagnostic({
			mode: 'mock',
			async actBatch() {
				called = true;
				return {};
			},
		});
		expect(called).toBe(false);
		expect(result).toMatchObject({ simulated: true, status: 'pass', available: true });
		expect(result.steps.map((step) => step.id)).toEqual(['lte-sim', 'wan-connection', 'ncsi']);
	});

	it('starts the NCSI diagnostic with the exact DIAG_TOOL payload', async () => {
		const { client, calls } = makeClient((_acts, index): ActResponse => {
			switch (index) {
				case 0:
					return {
						'0': { __ifAliasName: 'lte0' },
						'1': { Name: 'lte0', __stack: '2,1,1,0,0,0' },
						'3': [{ WANAccessType: 'LTE', __stack: '2,0,0,0,0,0' }],
						'4': [{ Enable: '1', __stack: '2,1,0,0,0,0' }],
						'5': { Mode: 'LTE' },
					};
				case 1:
					return { '0': { SimStatus: '5' } };
				case 2:
					return {
						'0': {
							connectStatus: '4',
							networkType: '7',
							signalStrength: '4',
							roamingStatus: '0',
						},
						'1': { dataSwitchStatus: '1', roamingEnabled: '0' },
						'2': { dataLimit: '0' },
					};
				case 3:
					return { '0': { __stack: '2,1,0,0,0,0', LastResult: '1' } };
				case 4:
					return {};
				default:
					return {};
			}
		});

		const result = await startRouterDiagnostic(client, { now: () => 1_700_000_000_000 });

		expect(result.status).toBe('running');
		expect(result.steps.map((step) => [step.id, step.status])).toEqual([
			['lte-sim', 'pass'],
			['wan-connection', 'pass'],
			['ncsi', 'running'],
		]);
		expect(calls[1][0]).toMatchObject({
			type: 1,
			oid: 'WAN_LTE_LINK_CFG',
			stack: '2,1,0,0,0,0',
			attrs: ['SimStatus'],
		});
		expect(calls[2].map((act) => act.oid)).toEqual([
			'WAN_LTE_LINK_CFG',
			'LTE_WAN_CFG',
			'WAN_LTE_INTF_CFG',
		]);
		expect(calls[3][0]).toMatchObject({
			type: 1,
			oid: ACT_OID_DIAG_TOOL,
			attrs: ['LastResult'],
		});
		expect(calls[4][0]).toMatchObject({
			type: 7,
			oid: ACT_OP_DIAG_STARTDIAG,
			stack: '2,1,0,0,0,0',
		});
	});

	it('maps DIAG_TOOL.LastResult polling states', async () => {
		const responses: ActResponse[] = [
			{ '0': { __stack: '0,0,0,0,0,0', LastResult: '3' } },
			{ '0': { __stack: '0,0,0,0,0,0', LastResult: '1' } },
			{ '0': { __stack: '0,0,0,0,0,0', LastResult: '4' } },
		];
		const { client, calls } = makeClient(
			(_acts, index) => responses[index] ?? { '0': { LastResult: '0' } },
		);

		const running = await pollRouterDiagnostic(client);
		expect(running.status).toBe('running');
		const pass = await pollRouterDiagnostic(client);
		expect(pass.status).toBe('pass');
		const dnsFail = await pollRouterDiagnostic(client);
		expect(dnsFail.status).toBe('fail');
		expect(dnsFail.steps[0].code).toBe('4');
		expect(dnsFail.steps[0].detail).toContain('DNS');
		expect(calls[0][0]).toMatchObject({
			type: 1,
			oid: ACT_OID_DIAG_TOOL,
			attrs: ['LastResult'],
		});
	});

	it('reads STAT_CFG, RECORD_CFG and STAT_ENTRY into compact traffic statistics', async () => {
		const { client, calls } = makeClient(() => ({
			'0': { enable: '1' },
			'1': { allDevices: '1', recordInterval: 'Min' },
			'2': [
				{
					hostType: '2.4g',
					hostName: 'laptop',
					macAddress: '3c-22-fb-8a-11-01',
					currBytesTx: '1000',
					currBytesRx: '2000',
					totalBytesTx: '10000',
					totalBytesRx: '20000',
				},
			],
		}));

		const stats = await readRouterTrafficStats(client, { now: () => 1_700_000_000_000 });

		expect(calls[0]).toMatchObject([
			{ type: 1, oid: 'STAT_CFG' },
			{ type: 1, oid: 'RECORD_CFG' },
			{ type: 5, oid: 'STAT_ENTRY' },
		]);
		expect(stats).toMatchObject({
			enabled: true,
			allDevices: true,
			recordInterval: 'Min',
			simulated: false,
		});
		expect(stats.devices).toEqual([
			{
				hostName: 'laptop',
				mac: '3C:22:FB:8A:11:01',
				hostType: '2.4g',
				connection: '2.4 GHz',
				rxSpeedBps: 2000,
				txSpeedBps: 1000,
				totalBytes: 30000,
			},
		]);
	});

	it('provides demo traffic and diagnostic fixtures', () => {
		expect(mockRouterDiagnostic(1_700_000_000_000).simulated).toBe(true);
		expect(mockRouterTraffic(1_700_000_000_000).devices.length).toBeGreaterThan(0);
	});
});
