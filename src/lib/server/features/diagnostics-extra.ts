import {
	ACT,
	DEFAULT_STACK,
	firstRecord,
	recordsOf,
	type Act,
	type ActRecord,
	type ActResponse,
} from '../router/act';
import { normalizeMac } from '../router/protocol';
import type {
	RouterDiagnosticResult,
	RouterDiagnosticStep,
	RouterDiagnosticStepStatus,
	RouterTrafficDevice,
	RouterTrafficStats,
} from '../../components/diagnostics/types';

/**
 * Router-side diagnostic and statistics features built from the router's own
 * `main_diagnostic.htm` and `main_stat.htm` payloads.
 *
 * The router only exposes its fixed Internet connection diagnostic (SIM/link
 * check, WAN connection check and the NCSI check driven by DIAG_TOOL /
 * ACT_DIAG_STARTDIAG). It does not expose target-based ping, traceroute or DNS
 * lookup payloads in the downloaded pages, so those remain host-side tools.
 */

export const ACT_OID_DIAG_TOOL = 'DIAG_TOOL';
export const ACT_OP_DIAG_STARTDIAG = 'ACT_DIAG_STARTDIAG';

export const ROUTER_DIAG_LAST_RESULT = {
	PASS: 1,
	RUNNING: 3,
	DNS_FAIL: 4,
} as const;

export type {
	RouterDiagnosticResult,
	RouterDiagnosticStatus,
	RouterDiagnosticStep,
	RouterDiagnosticStepStatus,
	RouterTrafficDevice,
	RouterTrafficStats,
} from '../../components/diagnostics/types';

export interface RouterDiagnosticClient {
	mode: string;
	actBatch(acts: Act[]): Promise<ActResponse>;
}

export interface RouterDiagnosticDeps {
	now?: () => number;
	sleep?: (ms: number) => Promise<void>;
	/** Maximum number of 1s waits for a connecting link/PPP/LTE state. */
	maxWaitAttempts?: number;
	pollIntervalMs?: number;
	/** Whether the active WAN is LTE, used to map LastResult=4 like the router UI. */
	lte?: boolean;
}

export interface RouterTrafficClient {
	mode: string;
	actBatch(acts: Act[]): Promise<ActResponse>;
}

function wait(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function field(record: ActRecord | undefined, ...keys: string[]): string {
	if (!record) return '';
	for (const key of keys) {
		if (key in record && record[key] !== undefined) return record[key];
		const lower = key.toLowerCase();
		for (const candidate of Object.keys(record)) {
			if (candidate.toLowerCase() === lower) return record[candidate] ?? '';
		}
	}
	return '';
}

const STACK_PATTERN = /^\d+(?:,\d+){5}$/;

function recordStack(record: ActRecord | undefined): string {
	const value = field(record, '__stack');
	return STACK_PATTERN.test(value) ? value : DEFAULT_STACK;
}

/**
 * Mirrors `$.stkPop` from the router web UI: finds the last non-zero stack
 * component and zeros out `times` components from there.
 */
export function popStack(stack: string | undefined, times = 1): string {
	const parts = (stack || DEFAULT_STACK).split(',');
	let index = 1;
	while (index < parts.length && parts[index] !== '0') index += 1;
	index -= 1;
	for (let remaining = times; remaining > 0 && index >= 0; remaining -= 1, index -= 1) {
		parts[index] = '0';
	}
	return parts.join(',');
}

function parseNumber(value: string): number {
	const parsed = Number(value);
	return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

const LTE_ERROR_MESSAGES = {
	noSimOrError:
		'No SIM card detected or SIM card error. Please make sure that your SIM card is valid and slid properly in the card slot.',
	noSim:
		'No SIM card detected. Please make sure that your SIM card is slid properly in the card slot.',
	simError: 'SIM card error. Please make sure your SIM card is in good condition.',
	pinLocked: 'SIM locked. Please enter the PIN to unlock your SIM card.',
	pukLocked: 'PIN locked. Please enter the PUK to unblock your SIM card.',
	permanentlyLocked:
		'SIM card is locked permanently. Please contact your SIM card service provider or carrier for support.',
	otherSimError: 'Unknown SIM card error. Please contact MERCUSYS technical support.',
	dataSwitchDisabled:
		'The Mobile Data function is disabled. Please go to Advanced > Network > Internet to enable it and then try again.',
	dataOverUsed:
		'Data limit exceeded. The router is automatically disconnected from the network. If you want to use the network again, go to Advanced > Network > Data Settings and disable Data Limit.',
	roamingDisabled:
		'Data Roaming is disabled. Go to Advanced > Network > Internet to enable this function if you want to use your mobile network’s data roaming service.',
	noSignal:
		'Internet unavailable due to no 3G or 4G signal. Please position the antennas upward and place the router in a location where it can get a good 3G or 4G signal reception.',
	modeError:
		'No Service. Please go to Advanced > Network > Internet to select the suitable Network Mode and try again. If you are unsure of which network you have, select 4G Preferred.',
	otherFailure: 'Unknown failure reason. Please make sure your configuration is correct.',
} as const;

const DIAG_ERROR_MESSAGES = {
	dns: 'Please configure your DNS manually.',
	other:
		'Please reconfigure your parameters. If the problem still exists, please contact your ISP.',
	noInterface: 'No available interface',
	ethNoLink: 'Please check if the LAN or WAN port is properly connected.',
	dslSyncFail: 'Please check if your phone cable is properly connected.',
	pppAuthFail:
		'Check your Internet Username & Password. Confirm with your Internet service provider if needed.',
	pppOtherFail:
		'PPP connection failed. Please contact your Internet service provider to confirm if your line is in good condition. If the problem still exists, please contact Mercusys technical support for further help.',
	pppTimeout: 'Please check the line quality with your Internet service provider.',
} as const;

function lteSimFailureMessage(simStatus: string): string {
	switch (simStatus) {
		case '0':
			return LTE_ERROR_MESSAGES.noSimOrError;
		case '1':
			return LTE_ERROR_MESSAGES.noSim;
		case '2':
			return LTE_ERROR_MESSAGES.simError;
		case '4':
			return LTE_ERROR_MESSAGES.pinLocked;
		case '6':
			return LTE_ERROR_MESSAGES.pukLocked;
		case '7':
			return LTE_ERROR_MESSAGES.permanentlyLocked;
		default:
			return LTE_ERROR_MESSAGES.otherSimError;
	}
}

export function mapRouterDiagLastResult(
	lastResult: number | undefined,
	options: { lte?: boolean } = {},
): RouterDiagnosticStep {
	if (lastResult === ROUTER_DIAG_LAST_RESULT.PASS) {
		return {
			id: 'ncsi',
			label: 'Network Connection Status Inspect (NCSI)',
			status: 'pass',
			detail: 'Router NCSI diagnostic passed (LastResult=1).',
			code: String(lastResult),
		};
	}
	if (lastResult === ROUTER_DIAG_LAST_RESULT.RUNNING) {
		return {
			id: 'ncsi',
			label: 'Network Connection Status Inspect (NCSI)',
			status: 'running',
			detail: 'Router is still running the NCSI diagnostic (LastResult=3).',
			code: String(lastResult),
		};
	}
	if (lastResult === ROUTER_DIAG_LAST_RESULT.DNS_FAIL) {
		return {
			id: 'ncsi',
			label: 'Network Connection Status Inspect (NCSI)',
			status: 'fail',
			detail: options.lte
				? `${LTE_ERROR_MESSAGES.otherFailure} (LastResult=4)`
				: `${DIAG_ERROR_MESSAGES.dns} (LastResult=4)`,
			code: String(lastResult),
		};
	}
	return {
		id: 'ncsi',
		label: 'Network Connection Status Inspect (NCSI)',
		status: 'fail',
		detail:
			lastResult === undefined
				? 'The router did not report a DIAG_TOOL.LastResult value.'
				: `${DIAG_ERROR_MESSAGES.other} (LastResult=${lastResult})`,
		code: lastResult === undefined ? undefined : String(lastResult),
	};
}

interface DiagToolRecord {
	stack: string;
	lastResult?: number;
	missing: boolean;
}

async function readDiagTool(client: RouterDiagnosticClient): Promise<DiagToolRecord> {
	const response = await client.actBatch([
		{
			type: ACT.GET,
			oid: ACT_OID_DIAG_TOOL,
			attrs: ['LastResult'],
		},
	]);
	const record = firstRecord(response, '0');
	if (!record) return { stack: DEFAULT_STACK, missing: true };
	const raw = field(record, 'LastResult', 'lastResult');
	const parsed = raw === '' ? undefined : Number(raw);
	return {
		stack: recordStack(record),
		lastResult: parsed !== undefined && Number.isFinite(parsed) ? parsed : undefined,
		missing: false,
	};
}

interface WanContext {
	wanAccessType: string;
	wanType: 'ip' | 'ppp' | 'pptp' | 'l2tp' | '';
	wanConnStack: string;
	intfCfgStack: string;
	lteLinkStack: string;
}

function modeToWanAccessType(mode: string): string {
	switch (mode.trim().toUpperCase()) {
		case 'DSL':
			return 'DSL';
		case 'ETH':
		case 'ETHERNET':
			return 'Ethernet';
		case 'LTE':
			return 'LTE';
		case 'USB_3G':
			return 'USB_3G';
		case 'WISP':
			return 'WISP';
		default:
			return '';
	}
}

async function resolveWanContext(client: RouterDiagnosticClient): Promise<WanContext> {
	const response = await client.actBatch([
		{ type: ACT.GET, oid: 'L3_FORWARDING', attrs: ['__ifAliasName'] },
		{ type: ACT.GL, oid: 'WAN_IP_CONN', attrs: ['Name', 'AddressingType'] },
		{ type: ACT.GL, oid: 'WAN_PPP_CONN', attrs: ['Name'] },
		{ type: ACT.GL, oid: 'WAN_COMMON_INTF_CFG', attrs: ['WANAccessType'] },
		{
			type: ACT.GL,
			oid: 'WAN_LTE_LINK_CFG',
			attrs: ['Enable', 'NetworkType', 'SimStatus', 'SignalStrength', 'connectStatus'],
		},
		{ type: ACT.GET, oid: 'SYS_MODE', attrs: ['Mode'] },
		{ type: ACT.GL, oid: 'WAN_PPTP_CONN', attrs: ['Name'] },
		{ type: ACT.GL, oid: 'WAN_L2TP_CONN', attrs: ['Name'] },
	]);

	const alias = field(firstRecord(response, '0'), '__ifAliasName');
	const ipRecords = recordsOf(response, '1');
	const pppRecords = recordsOf(response, '2');
	const commonRecords = recordsOf(response, '3');
	const lteRecords = recordsOf(response, '4');
	const mode = field(firstRecord(response, '5'), 'Mode', 'mode');
	const pptpRecords = recordsOf(response, '6');
	const l2tpRecords = recordsOf(response, '7');

	let wanConnStack = '';
	let wanType: WanContext['wanType'] = '';
	let intfCfgStack = '';

	if (alias) {
		const ip = ipRecords.find((record) => field(record, 'Name', 'name') === alias);
		if (ip) {
			wanConnStack = recordStack(ip);
			wanType = 'ip';
		} else {
			const ppp = pppRecords.find((record) => field(record, 'Name', 'name') === alias);
			if (ppp) {
				wanConnStack = recordStack(ppp);
				wanType = 'ppp';
			} else {
				const pptp = pptpRecords.find((record) => field(record, 'Name', 'name') === alias);
				if (pptp) {
					wanConnStack = recordStack(pptp);
					wanType = 'pptp';
				} else {
					const l2tp = l2tpRecords.find((record) => field(record, 'Name', 'name') === alias);
					if (l2tp) {
						wanConnStack = recordStack(l2tp);
						wanType = 'l2tp';
					}
				}
			}
		}
		if (wanConnStack) intfCfgStack = popStack(wanConnStack, 2);
	}

	let wanAccessType = '';
	if (!wanConnStack) {
		wanAccessType = modeToWanAccessType(mode);
		const common = commonRecords.find((record) => field(record, 'WANAccessType') === wanAccessType);
		if (common) intfCfgStack = recordStack(common);
	} else {
		const common = commonRecords.find((record) => recordStack(record) === intfCfgStack);
		if (common) wanAccessType = field(common, 'WANAccessType');
	}

	if (!wanAccessType && wanType) {
		// Pages do not expose a direct WANAccessType when the alias lookup failed.
		// The LTE fallback below covers the MB115 firmware.
		const lteMode = modeToWanAccessType(mode);
		wanAccessType = lteMode || '';
	}

	if (wanAccessType === 'Ethernet' && wanConnStack) {
		intfCfgStack = popStack(wanConnStack, 1);
	}

	let lteLinkStack = '';
	if (wanAccessType === 'LTE') {
		const lte = lteRecords.find(
			(record) =>
				field(record, 'Enable', 'enable') === '1' &&
				popStack(recordStack(record), 1) === intfCfgStack,
		);
		if (lte) {
			lteLinkStack = recordStack(lte);
		} else {
			// Known MB115 stacks reported by the existing typed API.
			lteLinkStack = '2,1,0,0,0,0';
			if (!intfCfgStack) intfCfgStack = '2,0,0,0,0,0';
		}
	}

	return {
		wanAccessType,
		wanType,
		wanConnStack,
		intfCfgStack,
		lteLinkStack,
	};
}

function step(
	id: RouterDiagnosticStep['id'],
	label: string,
	status: RouterDiagnosticStepStatus,
	detail: string,
	code?: string,
): RouterDiagnosticStep {
	return { id, label, status, detail, code };
}

async function runPrechecks(
	client: RouterDiagnosticClient,
	context: WanContext,
	deps: RouterDiagnosticDeps,
): Promise<{ steps: RouterDiagnosticStep[]; failed: boolean }> {
	const steps: RouterDiagnosticStep[] = [];
	const sleep = deps.sleep ?? wait;
	const pollIntervalMs = deps.pollIntervalMs ?? 1000;
	const maxWaitAttempts = Math.max(1, Math.trunc(deps.maxWaitAttempts ?? 6));
	const { wanAccessType, wanType, wanConnStack, intfCfgStack, lteLinkStack } = context;

	if (!wanAccessType) {
		return {
			steps: [step('physical-link', 'Physical link', 'fail', DIAG_ERROR_MESSAGES.noInterface)],
			failed: true,
		};
	}

	if (wanAccessType === 'LTE') {
		const simResponse = await client.actBatch([
			{
				type: ACT.GET,
				oid: 'WAN_LTE_LINK_CFG',
				stack: lteLinkStack,
				attrs: ['SimStatus'],
			},
		]);
		const simStatus = field(firstRecord(simResponse, '0'), 'SimStatus', 'simStatus');
		if (simStatus === '3' || simStatus === '5') {
			steps.push(
				step(
					'lte-sim',
					'Test SIM card',
					'pass',
					`SIM card ready (SimStatus=${simStatus}).`,
					simStatus,
				),
			);
		} else {
			steps.push(
				step(
					'lte-sim',
					'Test SIM card',
					'fail',
					lteSimFailureMessage(simStatus),
					simStatus || undefined,
				),
			);
			return { steps, failed: true };
		}

		let link: ActRecord | undefined;
		let wanCfg: ActRecord | undefined;
		let intfCfg: ActRecord | undefined;
		for (let attempt = 0; attempt < maxWaitAttempts; attempt += 1) {
			const response = await client.actBatch([
				{
					type: ACT.GET,
					oid: 'WAN_LTE_LINK_CFG',
					stack: lteLinkStack,
					attrs: ['networkType', 'roamingStatus', 'connectStatus', 'signalStrength'],
				},
				{
					type: ACT.GET,
					oid: 'LTE_WAN_CFG',
					stack: lteLinkStack,
					attrs: ['dataSwitchStatus', 'networkPreferredMode', 'roamingEnabled'],
				},
				{
					type: ACT.GET,
					oid: 'WAN_LTE_INTF_CFG',
					stack: intfCfgStack,
					attrs: ['dataLimit'],
				},
			]);
			link = firstRecord(response, '0');
			wanCfg = firstRecord(response, '1');
			intfCfg = firstRecord(response, '2');
			const connectStatus = field(link, 'connectStatus');
			if ((connectStatus === '2' || connectStatus === '3') && attempt + 1 < maxWaitAttempts) {
				await sleep(pollIntervalMs);
				continue;
			}
			break;
		}

		const connectStatus = field(link, 'connectStatus');
		if (connectStatus === '4') {
			const networkType = field(link, 'networkType');
			const signalStrength = field(link, 'signalStrength');
			const details = [
				'LTE WAN connected (connectStatus=4)',
				networkType ? `networkType=${networkType}` : '',
				signalStrength ? `signalStrength=${signalStrength}` : '',
			]
				.filter(Boolean)
				.join(', ');
			steps.push(step('wan-connection', 'Test WAN Connection', 'pass', `${details}.`));
			return { steps, failed: false };
		}

		let detail: string;
		if (connectStatus === '2' || connectStatus === '3') {
			detail = `LTE WAN is still connecting (connectStatus=${connectStatus}). Run the diagnostic again once the connection is established.`;
		} else if (field(wanCfg, 'dataSwitchStatus') !== '1') {
			detail = LTE_ERROR_MESSAGES.dataSwitchDisabled;
		} else if (field(intfCfg, 'dataLimit') === '2') {
			detail = LTE_ERROR_MESSAGES.dataOverUsed;
		} else if (field(link, 'roamingStatus') === '1' && field(wanCfg, 'roamingEnabled') !== '1') {
			detail = LTE_ERROR_MESSAGES.roamingDisabled;
		} else if (field(link, 'signalStrength') === '0') {
			detail = LTE_ERROR_MESSAGES.noSignal;
		} else if (field(link, 'networkType') === '0') {
			detail = LTE_ERROR_MESSAGES.modeError;
		} else {
			detail = LTE_ERROR_MESSAGES.otherFailure;
		}
		steps.push(
			step('wan-connection', 'Test WAN Connection', 'fail', detail, connectStatus || undefined),
		);
		return { steps, failed: true };
	}

	if (wanAccessType === 'DSL') {
		let status = '';
		for (let attempt = 0; attempt < maxWaitAttempts; attempt += 1) {
			const response = await client.actBatch([
				{
					type: ACT.GET,
					oid: 'WAN_DSL_INTF_CFG',
					stack: intfCfgStack,
					attrs: ['Status'],
				},
			]);
			status = field(firstRecord(response, '0'), 'Status', 'status');
			if (status === 'Up' || status === 'NoSignal') break;
			if (attempt + 1 < maxWaitAttempts) await sleep(pollIntervalMs);
		}
		if (status === 'Up') {
			steps.push(
				step(
					'physical-link',
					'Test xDSL Synchronization',
					'pass',
					'xDSL link is synchronized (Status=Up).',
				),
			);
		} else if (status === 'NoSignal') {
			steps.push(
				step(
					'physical-link',
					'Test xDSL Synchronization',
					'fail',
					DIAG_ERROR_MESSAGES.dslSyncFail,
					status,
				),
			);
			return { steps, failed: true };
		} else {
			steps.push(
				step(
					'physical-link',
					'Test xDSL Synchronization',
					'fail',
					`xDSL link did not synchronize (Status=${status || 'unknown'}).`,
					status || undefined,
				),
			);
			return { steps, failed: true };
		}
	} else if (wanAccessType === 'Ethernet') {
		const response = await client.actBatch([{ type: ACT.GL, oid: 'WAN_COMMON_INTF_CFG' }]);
		const up = recordsOf(response, '0').some(
			(record) =>
				field(record, 'WANAccessType') === 'Ethernet' &&
				field(record, 'physicalLinkStatus') !== 'NoLink',
		);
		if (!up) {
			steps.push(
				step('physical-link', 'Test WAN port link', 'fail', DIAG_ERROR_MESSAGES.ethNoLink),
			);
			return { steps, failed: true };
		}
		steps.push(step('physical-link', 'Test WAN port link', 'pass', 'WAN port link is up.'));
	} else if (wanAccessType !== 'LTE') {
		steps.push(
			step(
				'physical-link',
				'Physical link',
				'fail',
				`Router diagnostic for WAN access type "${wanAccessType}" is not available for this firmware.`,
			),
		);
		return { steps, failed: true };
	}

	if (!wanType) {
		steps.push(
			step('wan-connection', 'Test WAN Connection', 'fail', DIAG_ERROR_MESSAGES.noInterface),
		);
		return { steps, failed: true };
	}

	if (wanType === 'ppp') {
		let record: ActRecord | undefined;
		for (let attempt = 0; attempt < maxWaitAttempts; attempt += 1) {
			const response = await client.actBatch([
				{
					type: ACT.GET,
					oid: 'WAN_PPP_CONN',
					stack: wanConnStack,
					attrs: ['LastConnectionError', 'ConnectionStatus', 'X_TP_IPv6ConnStatus'],
				},
			]);
			record = firstRecord(response, '0');
			const connectionStatus = field(record, 'ConnectionStatus');
			if (
				connectionStatus === 'Connected' ||
				field(record, 'X_TP_IPv6ConnStatus') === 'Connected'
			) {
				steps.push(
					step('wan-connection', 'Test WAN Connection', 'pass', 'PPP WAN connection is connected.'),
				);
				return { steps, failed: false };
			}
			if (connectionStatus === 'Connecting' && attempt + 1 < maxWaitAttempts) {
				await sleep(pollIntervalMs);
				continue;
			}
			break;
		}
		const connectionStatus = field(record, 'ConnectionStatus');
		const lastError = field(record, 'LastConnectionError');
		let detail: string = DIAG_ERROR_MESSAGES.pppOtherFail;
		if (connectionStatus === 'Connecting') {
			detail = 'PPP WAN connection is still connecting. Run the diagnostic again shortly.';
		} else if (lastError === 'ERROR_ISP_TIME_OUT') {
			detail = DIAG_ERROR_MESSAGES.pppTimeout;
		} else if (lastError === 'ERROR_AUTHENTICATION_FAILURE') {
			detail = DIAG_ERROR_MESSAGES.pppAuthFail;
		}
		steps.push(
			step(
				'wan-connection',
				'Test WAN Connection',
				'fail',
				detail,
				lastError || connectionStatus || undefined,
			),
		);
		return { steps, failed: true };
	}

	if (wanType === 'ip') {
		let record: ActRecord | undefined;
		for (let attempt = 0; attempt < maxWaitAttempts; attempt += 1) {
			const response = await client.actBatch([
				{
					type: ACT.GET,
					oid: 'WAN_IP_CONN',
					stack: wanConnStack,
					attrs: ['ConnectionStatus', 'X_TP_IPv6ConnStatus'],
				},
			]);
			record = firstRecord(response, '0');
			const connectionStatus = field(record, 'ConnectionStatus');
			if (
				connectionStatus === 'Connected' ||
				field(record, 'X_TP_IPv6ConnStatus') === 'Connected'
			) {
				steps.push(
					step('wan-connection', 'Test WAN Connection', 'pass', 'IP WAN connection is connected.'),
				);
				return { steps, failed: false };
			}
			if (connectionStatus === 'Connecting' && attempt + 1 < maxWaitAttempts) {
				await sleep(pollIntervalMs);
				continue;
			}
			break;
		}
		const connectionStatus = field(record, 'ConnectionStatus');
		steps.push(
			step(
				'wan-connection',
				'Test WAN Connection',
				'fail',
				connectionStatus === 'Connecting'
					? 'WAN connection is still connecting. Run the diagnostic again shortly.'
					: `${DIAG_ERROR_MESSAGES.other} (ConnectionStatus=${connectionStatus || 'unknown'})`,
				connectionStatus || undefined,
			),
		);
		return { steps, failed: true };
	}

	const oid = wanType === 'pptp' ? 'WAN_PPTP_CONN' : 'WAN_L2TP_CONN';
	const response = await client.actBatch([
		{
			type: ACT.GET,
			oid,
			stack: wanConnStack,
			attrs: ['ConnectionStatus'],
		},
	]);
	const connectionStatus = field(firstRecord(response, '0'), 'ConnectionStatus');
	if (connectionStatus === 'Connected') {
		steps.push(
			step(
				'wan-connection',
				'Test WAN Connection',
				'pass',
				`${wanType.toUpperCase()} WAN connection is connected.`,
			),
		);
		return { steps, failed: false };
	}
	steps.push(
		step(
			'wan-connection',
			'Test WAN Connection',
			'fail',
			`${wanType.toUpperCase()} WAN connection is not connected (ConnectionStatus=${connectionStatus || 'unknown'}).`,
			connectionStatus || undefined,
		),
	);
	return { steps, failed: true };
}

export function mockRouterDiagnostic(now = Date.now()): RouterDiagnosticResult {
	return {
		at: new Date(now).toISOString(),
		available: true,
		simulated: true,
		status: 'pass',
		message: 'Router Internet diagnostic passed (simulated).',
		steps: [
			{
				id: 'lte-sim',
				label: 'Test SIM card',
				status: 'pass',
				detail: 'Demo mode: SIM card ready (SimStatus=5, simulated).',
				code: '5',
			},
			{
				id: 'wan-connection',
				label: 'Test WAN Connection',
				status: 'pass',
				detail: 'Demo mode: LTE WAN connected (connectStatus=4, simulated).',
				code: '4',
			},
			{
				id: 'ncsi',
				label: 'Network Connection Status Inspect (NCSI)',
				status: 'pass',
				detail: 'Demo mode: NCSI diagnostic passed (LastResult=1, simulated).',
				code: '1',
			},
		],
	};
}

async function startLiveDiagnostic(
	client: RouterDiagnosticClient,
	deps: RouterDiagnosticDeps,
): Promise<RouterDiagnosticResult> {
	const now = deps.now?.() ?? Date.now();
	const at = new Date(now).toISOString();
	const context = await resolveWanContext(client);
	const prechecks = await runPrechecks(client, context, deps);
	const steps = [...prechecks.steps];
	if (prechecks.failed) {
		const failedStep = steps.find((item) => item.status === 'fail');
		const message = failedStep?.detail ?? 'Router diagnostic failed.';
		return {
			at,
			available: true,
			simulated: false,
			status: 'fail',
			message: `Router diagnostic failed: ${message}`,
			steps,
		};
	}

	const diag = await readDiagTool(client);
	if (diag.missing) {
		return {
			at,
			available: false,
			simulated: false,
			status: 'error',
			message: 'The router did not report DIAG_TOOL.',
			error: 'The router did not report DIAG_TOOL.',
			steps,
		};
	}

	if (diag.lastResult === ROUTER_DIAG_LAST_RESULT.RUNNING) {
		const ncsi = mapRouterDiagLastResult(diag.lastResult, {
			lte: context.wanAccessType === 'LTE',
		});
		steps.push(ncsi);
		return {
			at,
			available: true,
			simulated: false,
			status: 'running',
			message: 'Router NCSI diagnostic is already running.',
			steps,
		};
	}

	await client.actBatch([
		{
			type: ACT.OP,
			oid: ACT_OP_DIAG_STARTDIAG,
			stack: diag.stack,
		},
	]);
	steps.push(
		step(
			'ncsi',
			'Network Connection Status Inspect (NCSI)',
			'running',
			'NCSI diagnostic started; waiting for the router to finish.',
		),
	);
	return {
		at,
		available: true,
		simulated: false,
		status: 'running',
		message: 'Router diagnostic started; polling for the NCSI result.',
		steps,
	};
}

export async function startRouterDiagnostic(
	client: RouterDiagnosticClient,
	deps: RouterDiagnosticDeps = {},
): Promise<RouterDiagnosticResult> {
	if (client.mode === 'mock') return mockRouterDiagnostic(deps.now?.() ?? Date.now());
	return startLiveDiagnostic(client, deps);
}

export async function pollRouterDiagnostic(
	client: RouterDiagnosticClient,
	deps: RouterDiagnosticDeps = {},
): Promise<RouterDiagnosticResult> {
	if (client.mode === 'mock') return mockRouterDiagnostic(deps.now?.() ?? Date.now());
	const now = deps.now?.() ?? Date.now();
	const at = new Date(now).toISOString();
	const diag = await readDiagTool(client);
	if (diag.missing) {
		return {
			at,
			available: false,
			simulated: false,
			status: 'error',
			message: 'The router did not report DIAG_TOOL.',
			error: 'The router did not report DIAG_TOOL.',
			steps: [
				step(
					'ncsi',
					'Network Connection Status Inspect (NCSI)',
					'fail',
					'The router did not report DIAG_TOOL.',
				),
			],
		};
	}
	const ncsi = mapRouterDiagLastResult(diag.lastResult, { lte: deps.lte });
	if (diag.lastResult === ROUTER_DIAG_LAST_RESULT.RUNNING) {
		return {
			at,
			available: true,
			simulated: false,
			status: 'running',
			message: 'Router NCSI diagnostic is still running.',
			steps: [ncsi],
		};
	}
	if (diag.lastResult === ROUTER_DIAG_LAST_RESULT.PASS) {
		return {
			at,
			available: true,
			simulated: false,
			status: 'pass',
			message: 'Router Internet diagnostic passed.',
			steps: [ncsi],
		};
	}
	return {
		at,
		available: true,
		simulated: false,
		status: 'fail',
		message: `Router NCSI diagnostic failed: ${ncsi.detail}`,
		steps: [ncsi],
	};
}

function hostTypeConnection(hostType: string): string {
	switch (hostType) {
		case 'wired':
			return 'Wired';
		case '2.4g':
		case '2.4G':
			return '2.4 GHz';
		case '5g':
		case '5G':
			return '5 GHz';
		default:
			return 'Disconnected';
	}
}

export function mockRouterTraffic(now = Date.now()): RouterTrafficStats {
	return {
		at: new Date(now).toISOString(),
		available: true,
		simulated: true,
		enabled: true,
		allDevices: true,
		recordInterval: 'Min',
		devices: [
			{
				hostName: 'demo-laptop',
				mac: '3C:22:FB:8A:11:01',
				hostType: '2.4g',
				connection: '2.4 GHz',
				rxSpeedBps: 2_400_000,
				txSpeedBps: 420_000,
				totalBytes: 8_420_000_000,
			},
			{
				hostName: 'demo-phone',
				mac: 'A8:51:AB:22:74:9C',
				hostType: '5g',
				connection: '5 GHz',
				rxSpeedBps: 640_000,
				txSpeedBps: 180_000,
				totalBytes: 3_140_000_000,
			},
			{
				hostName: 'tv-sala',
				mac: 'D4:6A:6A:19:33:7E',
				hostType: 'wired',
				connection: 'Wired',
				rxSpeedBps: 1_120_000,
				txSpeedBps: 24_000,
				totalBytes: 21_800_000_000,
			},
		],
	};
}

export async function readRouterTrafficStats(
	client: RouterTrafficClient,
	deps: Pick<RouterDiagnosticDeps, 'now'> = {},
): Promise<RouterTrafficStats> {
	const now = deps.now?.() ?? Date.now();
	const at = new Date(now).toISOString();
	if (client.mode === 'mock') return mockRouterTraffic(now);

	const response = await client.actBatch([
		{ type: ACT.GET, oid: 'STAT_CFG' },
		{ type: ACT.GET, oid: 'RECORD_CFG' },
		{ type: ACT.GL, oid: 'STAT_ENTRY' },
	]);
	const statCfg = firstRecord(response, '0');
	const recordCfg = firstRecord(response, '1');
	const rows = recordsOf(response, '2');

	const devices: RouterTrafficDevice[] = rows.map((record) => {
		const hostType = field(record, 'hostType');
		const rawMac = field(record, 'macAddress');
		const mac = rawMac ? normalizeMac(rawMac) : '';
		const rx = parseNumber(field(record, 'currBytesRx'));
		const tx = parseNumber(field(record, 'currBytesTx'));
		const totalRx = parseNumber(field(record, 'totalBytesRx'));
		const totalTx = parseNumber(field(record, 'totalBytesTx'));
		return {
			hostName: field(record, 'hostName') || mac || 'Unknown device',
			mac,
			hostType,
			connection: hostTypeConnection(hostType),
			rxSpeedBps: rx,
			txSpeedBps: tx,
			totalBytes: totalRx + totalTx,
		};
	});

	return {
		at,
		available: true,
		simulated: false,
		enabled: field(statCfg, 'enable') === '1',
		allDevices: field(recordCfg, 'allDevices') === '1',
		recordInterval: field(recordCfg, 'recordInterval') || undefined,
		hostName: field(recordCfg, 'hostName') || undefined,
		macAddress: field(recordCfg, 'macAddress') || undefined,
		devices,
	};
}
