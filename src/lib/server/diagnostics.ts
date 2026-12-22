import { spawn } from 'node:child_process';
import { promises as dnsPromises, Resolver } from 'node:dns';
import { isIP, connect } from 'node:net';
import type {
	ConnectivityReport,
	DiagnosticStep,
	DiagnosticsOverview,
	DnsLookupResult,
	PingResult,
	RouterSnapshot,
	TracerouteHop,
	TracerouteResult,
} from '../types';
import { isCgnatAddress, isPrivateAddress } from './router/protocol';
import type { TelemetryStore } from './telemetry/store';

export interface CommandResult {
	code: number | null;
	stdout: string;
	stderr: string;
	missing: boolean;
	timedOut: boolean;
}

export type CommandRunner = (
	command: string,
	args: string[],
	timeoutMs: number,
) => Promise<CommandResult>;

export interface DiagnosticsDeps {
	now?: () => number;
	tcpProbe?: (host: string, port: number, timeoutMs: number) => Promise<number>;
	runner?: CommandRunner;
	resolveWithServers?: (hostname: string, servers: string[]) => Promise<string[]>;
	lookup?: (hostname: string, type: string) => Promise<string[]>;
	checkInternet?: (
		timeoutMs: number,
	) => Promise<{ ok: boolean; latencyMs?: number; detail: string }>;
}

export const defaultRunner: CommandRunner = (command, args, timeoutMs) =>
	new Promise((resolve) => {
		let stdout = '';
		let stderr = '';
		let settled = false;
		let timedOut = false;

		const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
		const timer = setTimeout(() => {
			timedOut = true;
			child.kill('SIGKILL');
		}, timeoutMs);

		const finish = (code: number | null, missing = false) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			resolve({ code, stdout, stderr, missing, timedOut });
		};

		child.stdout.on('data', (chunk: Buffer) => {
			stdout += chunk.toString('utf8');
		});
		child.stderr.on('data', (chunk: Buffer) => {
			stderr += chunk.toString('utf8');
		});
		child.on('error', (error: NodeJS.ErrnoException) => finish(null, error.code === 'ENOENT'));
		child.on('close', (code) => finish(code));
	});

export function validateHostInput(input: string): string {
	const value = input.trim();
	if (!value || value.length > 253) throw new Error('Enter a valid hostname or IP address.');
	if (/\s/.test(value) || value.startsWith('-')) {
		throw new Error('Hostnames cannot contain spaces or start with a dash.');
	}
	if (isIP(value)) return value;

	const hostname = value.endsWith('.') ? value.slice(0, -1) : value;
	if (hostname.length > 253) throw new Error('Hostname is too long.');
	const labels = hostname.split('.');
	if (
		labels.some(
			(label) =>
				!label || label.length > 63 || !/^[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?$/.test(label),
		)
	) {
		throw new Error('Enter a valid hostname or IP address.');
	}
	return value;
}

export function validateHostPort(target: string): { host: string; port?: number } {
	const trimmed = target.trim();
	if (!trimmed) throw new Error('Enter a host and optional port, e.g. 192.168.1.1:443.');
	// Bracketed IPv6 with an optional port, or host/IPv4 with optional port.
	const bracketed = trimmed.match(/^\[([^\]]+)\](?::(\d+))?$/);
	if (bracketed) {
		const host = validateHostInput(bracketed[1]);
		return { host, port: bracketed[2] ? parsePort(bracketed[2]) : undefined };
	}
	const colonCount = (trimmed.match(/:/g) ?? []).length;
	if (colonCount === 0) {
		return { host: validateHostInput(trimmed) };
	}
	if (colonCount === 1) {
		const [hostPart, portPart] = trimmed.split(':');
		const host = validateHostInput(hostPart);
		return { host, port: parsePort(portPart) };
	}
	if (colonCount > 1 && isIP(trimmed)) return { host: trimmed };
	throw new Error('Enter a valid hostname or IP, optionally followed by :port.');
}

function parsePort(value: string | undefined): number | undefined {
	if (value === undefined || value === '') return undefined;
	const port = Number(value);
	if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Port must be 1-65535.');
	return port;
}

export function validateRecordType(type: string): string {
	const upper = type.trim().toUpperCase();
	const allowed = ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'SRV'];
	if (!allowed.includes(upper))
		throw new Error(`Unsupported record type. Use ${allowed.join(', ')}.`);
	return upper;
}

export function tcpProbe(host: string, port: number, timeoutMs = 3000): Promise<number> {
	return new Promise((resolve, reject) => {
		const started = performance.now();
		const socket = connect({ host, port });
		let settled = false;
		const finish = (error?: Error) => {
			if (settled) return;
			settled = true;
			socket.destroy();
			if (error) reject(error);
			else resolve(Math.round(performance.now() - started));
		};
		socket.setTimeout(timeoutMs);
		socket.once('connect', () => finish());
		socket.once('timeout', () => finish(new Error(`Timed out after ${timeoutMs} ms`)));
		socket.once('error', (error) => finish(error));
	});
}

function parseHostPortFromRouterHost(routerHost: string): { host: string; port: number } {
	const trimmed = routerHost
		.trim()
		.replace(/^https?:\/\//, '')
		.replace(/\/.*$/, '');
	if (trimmed.startsWith('[')) {
		const end = trimmed.indexOf(']');
		const host = trimmed.slice(1, end);
		const portPart = trimmed.slice(end + 1).replace(/^:/, '');
		return { host, port: portPart ? Number(portPart) : 443 };
	}
	if (trimmed.includes(':') && trimmed.split(':').length === 2) {
		const [host, port] = trimmed.split(':');
		return { host, port: Number(port) || 443 };
	}
	return { host: trimmed, port: 443 };
}

function resolveWithResolvers(hostname: string, servers: string[]): Promise<string[]> {
	return new Promise((resolve, reject) => {
		const resolver = new Resolver({ timeout: 1500, tries: 1 });
		const validServers = servers.filter((server) => isIP(server) !== 0);
		if (validServers.length > 0) {
			try {
				resolver.setServers(validServers);
			} catch {
				// fall back to system resolvers
			}
		}
		resolver.resolve4(hostname, (error, addresses) => {
			if (!error && addresses?.length) {
				resolve(addresses);
				return;
			}
			// Retry AAAA only for "no A record" style answers; timeouts mean the
			// resolver is unreachable and should fail fast so callers can fall back.
			const noData =
				error !== null &&
				error !== undefined &&
				typeof error.code === 'string' &&
				['ENODATA', 'ENOTFOUND', 'ENOTIMP', 'EREFUSED'].includes(error.code);
			if (!noData) {
				reject(error ?? new Error('DNS lookup failed'));
				return;
			}
			resolver.resolve6(hostname, (error6, addresses6) => {
				if (!error6 && addresses6?.length) resolve(addresses6);
				else reject(error ?? error6 ?? new Error('DNS lookup failed'));
			});
		});
	});
}

async function defaultCheckInternet(timeoutMs: number): Promise<{
	ok: boolean;
	latencyMs?: number;
	detail: string;
}> {
	const started = performance.now();
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	try {
		const response = await fetch('https://connectivitycheck.gstatic.com/generate_204', {
			method: 'GET',
			signal: controller.signal,
			redirect: 'manual',
		});
		const latencyMs = Math.round(performance.now() - started);
		return {
			ok: response.status === 204 || response.status === 200,
			latencyMs,
			detail: `Reached connectivitycheck.gstatic.com (HTTP ${response.status}).`,
		};
	} catch (error) {
		return {
			ok: false,
			detail:
				error instanceof Error
					? `Could not reach the internet check: ${error.message}`
					: 'Internet check failed.',
		};
	} finally {
		clearTimeout(timer);
	}
}

function defaultLookup(hostname: string, type: string): Promise<string[]> {
	switch (type) {
		case 'AAAA':
			return dnsPromises.resolve6(hostname);
		case 'CNAME':
			return dnsPromises.resolveCname(hostname);
		case 'MX':
			return dnsPromises
				.resolveMx(hostname)
				.then((rows) => rows.map((row) => `${row.priority} ${row.exchange}`));
		case 'NS':
			return dnsPromises.resolveNs(hostname);
		case 'TXT':
			return dnsPromises.resolveTxt(hostname).then((rows) => rows.map((row) => row.join('')));
		case 'SRV':
			return dnsPromises
				.resolveSrv(hostname)
				.then((rows) => rows.map((row) => `${row.priority} ${row.weight} ${row.port} ${row.name}`));
		default:
			return dnsPromises.resolve4(hostname);
	}
}

function parsePingOutput(
	stdout: string,
): Pick<
	PingResult,
	'transmitted' | 'received' | 'packetLossPercent' | 'minMs' | 'avgMs' | 'maxMs'
> {
	const stats: Pick<
		PingResult,
		'transmitted' | 'received' | 'packetLossPercent' | 'minMs' | 'avgMs' | 'maxMs'
	> = {};

	const packets = stdout.match(/(\d+)\s+packets transmitted,\s+(\d+)\s+(?:packets\s+)?received/i);
	if (packets) {
		stats.transmitted = Number(packets[1]);
		stats.received = Number(packets[2]);
	}
	const loss = stdout.match(/(\d+(?:\.\d+)?)%\s+packet loss/i);
	if (loss) stats.packetLossPercent = Number(loss[1]);
	const rtt = stdout.match(/(?:rtt|round-trip)[^=]*=\s*([\d.]+)\/([\d.]+)\/([\d.]+)/i);
	if (rtt) {
		stats.minMs = Number(rtt[1]);
		stats.avgMs = Number(rtt[2]);
		stats.maxMs = Number(rtt[3]);
	}
	return stats;
}

function parseTracerouteOutput(stdout: string): TracerouteHop[] {
	const hops: TracerouteHop[] = [];
	for (const line of stdout.split(/\r?\n/)) {
		const trimmed = line.trim();
		if (!trimmed) continue;
		const match = trimmed.match(/^(\d+)\s+(.*)$/);
		if (!match) continue;
		const hop = Number(match[1]);
		const rest = match[2].trim();
		const host = rest.split(/\s+/)[0];
		const latency = rest.match(/([\d.]+)\s*ms/);
		hops.push({
			hop,
			host: host || '*',
			latencyMs: latency ? Number(latency[1]) : undefined,
		});
	}
	return hops;
}

export async function runPing(
	targetInput: string,
	countInput = 4,
	deps: DiagnosticsDeps = {},
	simulated = false,
): Promise<PingResult> {
	const now = deps.now?.() ?? Date.now();
	let target: string;
	try {
		target = validateHostInput(targetInput);
	} catch (error) {
		return {
			at: new Date(now).toISOString(),
			target: targetInput,
			available: false,
			error: error instanceof Error ? error.message : 'Invalid target.',
		};
	}
	const count = Math.min(10, Math.max(1, Math.trunc(Number(countInput) || 4)));
	const at = new Date(now).toISOString();

	if (simulated) {
		return {
			at,
			target,
			available: true,
			transmitted: count,
			received: count,
			packetLossPercent: 0,
			minMs: 18 + (target.length % 5),
			avgMs: 22 + (target.length % 7),
			maxMs: 31 + (target.length % 9),
			simulated: true,
		};
	}

	const runner = deps.runner ?? defaultRunner;
	const result = await runner(
		'ping',
		['-c', String(count), '-W', '2', '-w', String(count * 3), target],
		count * 3000 + 2000,
	);
	if (result.missing) {
		return {
			at,
			target,
			available: false,
			error: 'Ping is unavailable on this dashboard.',
		};
	}
	if (result.timedOut) {
		return { at, target, available: false, error: 'Ping timed out.' };
	}
	const stats = parsePingOutput(result.stdout);
	if (stats.transmitted === undefined) {
		return {
			at,
			target,
			available: false,
			error:
				result.stderr.trim() || result.stdout.trim() || `Ping exited with code ${result.code}.`,
		};
	}
	return {
		at,
		target,
		available: true,
		...stats,
		simulated: false,
	};
}

export async function runTraceroute(
	targetInput: string,
	maxHopsInput = 20,
	deps: DiagnosticsDeps = {},
	simulated = false,
): Promise<TracerouteResult> {
	const now = deps.now?.() ?? Date.now();
	const at = new Date(now).toISOString();
	let target: string;
	try {
		target = validateHostInput(targetInput);
	} catch (error) {
		return {
			at,
			target: targetInput,
			available: false,
			hops: [],
			error: error instanceof Error ? error.message : 'Invalid target.',
		};
	}
	const maxHops = Math.min(30, Math.max(1, Math.trunc(Number(maxHopsInput) || 20)));

	if (simulated) {
		return {
			at,
			target,
			available: true,
			hops: [
				{ hop: 1, host: '10.42.0.1', latencyMs: 4.2 },
				{ hop: 2, host: '10.64.0.1', latencyMs: 18.6 },
				{ hop: 3, host: '195.22.10.1', latencyMs: 26.4 },
				{ hop: 4, host: target, latencyMs: 29.1 },
			],
			simulated: true,
		};
	}

	const runner = deps.runner ?? defaultRunner;
	const result = await runner(
		'traceroute',
		['-n', '-m', String(maxHops), '-w', '2', '-q', '1', target],
		maxHops * 2500 + 3000,
	);
	if (result.missing) {
		return {
			at,
			target,
			available: false,
			hops: [],
			error: 'Traceroute is unavailable on this dashboard.',
		};
	}
	if (result.timedOut) {
		return { at, target, available: false, hops: [], error: 'Traceroute timed out.' };
	}
	const hops = parseTracerouteOutput(result.stdout);
	if (hops.length === 0) {
		return {
			at,
			target,
			available: false,
			hops: [],
			error:
				result.stderr.trim() ||
				result.stdout.trim() ||
				`Traceroute exited with code ${result.code}.`,
		};
	}
	return {
		at,
		target,
		available: true,
		hops,
		raw: result.stdout.slice(0, 4000),
		simulated: false,
	};
}

export async function runDnsLookup(
	hostnameInput: string,
	typeInput = 'A',
	deps: DiagnosticsDeps = {},
	simulated = false,
): Promise<DnsLookupResult> {
	const now = deps.now?.() ?? Date.now();
	const at = new Date(now).toISOString();
	let hostname: string;
	let type: string;
	try {
		hostname = validateHostInput(hostnameInput);
		type = validateRecordType(typeInput);
	} catch (error) {
		return {
			at,
			hostname: hostnameInput,
			type: typeInput.toUpperCase(),
			available: false,
			records: [],
			error: error instanceof Error ? error.message : 'Invalid lookup.',
		};
	}

	if (simulated) {
		const records =
			type === 'AAAA'
				? ['2001:db8::1']
				: type === 'MX'
					? ['10 mail.example.com']
					: type === 'TXT'
						? ['v=spf1 -all']
						: ['93.184.216.34'];
		return {
			at,
			hostname,
			type,
			available: true,
			records,
			durationMs: 12,
			simulated: true,
		};
	}

	const started = performance.now();
	try {
		const lookup = deps.lookup ?? defaultLookup;
		const records = await lookup(hostname, type);
		return {
			at,
			hostname,
			type,
			available: true,
			records,
			durationMs: Math.round(performance.now() - started),
			simulated: false,
		};
	} catch (error) {
		return {
			at,
			hostname,
			type,
			available: false,
			records: [],
			durationMs: Math.round(performance.now() - started),
			error: error instanceof Error ? error.message : 'DNS lookup failed.',
		};
	}
}

export interface ConnectivityClient {
	mode?: string;
	routerHost?: string;
	getSnapshotSafe(): Promise<
		{ ok: true; data: RouterSnapshot } | { ok: false; error: { message: string; hint?: string } }
	>;
}

export async function runConnectivityChecks(
	client: ConnectivityClient,
	deps: DiagnosticsDeps = {},
): Promise<ConnectivityReport> {
	const now = deps.now?.() ?? Date.now();
	const at = new Date(now).toISOString();

	if (client.mode === 'mock') {
		return {
			at,
			steps: [
				{
					id: 'router',
					label: 'Router reachability',
					status: 'ok',
					latencyMs: 3,
					detail: 'Demo mode: router host reachable (simulated).',
				},
				{
					id: 'gateway',
					label: 'Gateway reachability',
					status: 'ok',
					latencyMs: 5,
					detail: 'Demo mode: carrier gateway reachable (simulated).',
				},
				{
					id: 'dns',
					label: 'DNS resolution',
					status: 'ok',
					latencyMs: 12,
					detail: 'Demo mode: 212.113.192.2 resolved example.com (simulated).',
				},
				{
					id: 'internet',
					label: 'Internet egress',
					status: 'ok',
					latencyMs: 24,
					detail: 'Demo mode: internet egress succeeded (simulated).',
				},
			],
			routerReachable: true,
			gatewayReachable: true,
			dnsAvailable: true,
			internetReachable: true,
			wanAddress: '10.42.18.73',
			cgnat: false,
			privateWan: true,
			note: 'Demo mode: all results are synthetic and clearly marked simulated.',
			simulated: true,
		};
	}

	const snapshotResult = await client.getSnapshotSafe();
	const snapshot = snapshotResult.ok ? snapshotResult.data : null;
	const wanIp = snapshot?.wan.ipv4;
	const gateway = snapshot?.wan.gateway;
	const dnsServers = snapshot?.wan.dns ?? [];

	const steps: DiagnosticStep[] = [];
	const probe = deps.tcpProbe ?? tcpProbe;

	// 1. Router reachability: TCP to the router management port (no login attempted).
	const routerHost = client.routerHost ?? '';
	let routerReachable = false;
	if (routerHost) {
		const target = parseHostPortFromRouterHost(routerHost);
		try {
			const latencyMs = await probe(target.host, target.port, 3000);
			routerReachable = true;
			steps.push({
				id: 'router',
				label: 'Router reachability',
				status: 'ok',
				latencyMs,
				detail: `TCP ${target.host}:${target.port} reachable.`,
			});
		} catch (error) {
			steps.push({
				id: 'router',
				label: 'Router reachability',
				status: 'fail',
				detail: error instanceof Error ? error.message : 'Router is not reachable.',
			});
		}
	} else {
		steps.push({
			id: 'router',
			label: 'Router reachability',
			status: 'unavailable',
			detail: 'Router host is not configured.',
		});
	}

	// 2. Gateway reachability (ICMP; requires ping binary).
	let gatewayReachable = false;
	if (!gateway) {
		steps.push({
			id: 'gateway',
			label: 'Gateway reachability',
			status: 'unavailable',
			detail: snapshot
				? 'The router did not report a default gateway.'
				: 'Gateway unknown because the router snapshot is unavailable.',
		});
	} else {
		const ping = await runPing(gateway, 2, deps, false);
		if (!ping.available) {
			steps.push({
				id: 'gateway',
				label: 'Gateway reachability',
				status: 'unavailable',
				detail: ping.error ?? 'Gateway ping probe is unavailable.',
			});
		} else {
			gatewayReachable = (ping.received ?? 0) > 0;
			steps.push({
				id: 'gateway',
				label: 'Gateway reachability',
				status: gatewayReachable ? 'ok' : 'fail',
				latencyMs: ping.avgMs,
				detail: gatewayReachable
					? `Gateway ${gateway} replied to ICMP (${ping.avgMs?.toFixed(1) ?? '-'} ms avg).`
					: `Gateway ${gateway} did not reply to ICMP (${ping.packetLossPercent ?? 100}% loss); the carrier gateway may filter ICMP echo.`,
			});
		}
	}

	// 3. DNS resolution via the router's advertised WAN resolvers, with a
	// system-resolver fallback when carrier resolvers reject dashboard-server queries.
	const resolve = deps.resolveWithServers ?? resolveWithResolvers;
	const dnsStarted = performance.now();
	try {
		let addresses: string[];
		let detail: string;
		if (dnsServers.length > 0) {
			try {
				addresses = await resolve('example.com', dnsServers);
				detail = `${dnsServers.join(', ')} resolved example.com -> ${addresses.slice(0, 2).join(', ')}.`;
			} catch (routerDnsError) {
				const routerMessage =
					routerDnsError instanceof Error ? routerDnsError.message : 'lookup failed';
				try {
					addresses = await resolve('example.com', []);
					detail = `Router-reported DNS (${dnsServers.join(', ')}) did not answer (${routerMessage}); fallback DNS resolved example.com -> ${addresses.slice(0, 2).join(', ')}.`;
				} catch (systemDnsError) {
					const systemMessage =
						systemDnsError instanceof Error ? systemDnsError.message : 'lookup failed';
					throw new Error(
						`Router-reported DNS failed (${routerMessage}) and fallback DNS failed (${systemMessage}).`,
					);
				}
			}
		} else {
			addresses = await resolve('example.com', []);
			detail = `Fallback DNS resolved example.com -> ${addresses.slice(0, 2).join(', ')}.`;
		}
		steps.push({
			id: 'dns',
			label: 'DNS resolution',
			status: 'ok',
			latencyMs: Math.round(performance.now() - dnsStarted),
			detail,
		});
	} catch (error) {
		steps.push({
			id: 'dns',
			label: 'DNS resolution',
			status: dnsServers.length ? 'fail' : 'unavailable',
			latencyMs: Math.round(performance.now() - dnsStarted),
			detail: error instanceof Error ? error.message : 'DNS resolution failed.',
		});
	}
	const dnsStep = steps.find((step) => step.id === 'dns');
	const dnsAvailable = dnsStep?.status === 'ok';

	// 4. Outbound internet egress.
	const checkInternet = deps.checkInternet ?? defaultCheckInternet;
	const internet = await checkInternet(4000);
	const internetReachable = internet.ok;
	steps.push({
		id: 'internet',
		label: 'Internet egress',
		status: internetReachable ? 'ok' : 'fail',
		latencyMs: internet.latencyMs,
		detail: internet.detail,
	});

	const cgnat = isCgnatAddress(wanIp);
	const privateWan = isPrivateAddress(wanIp);
	const note =
		routerHost && wanIp
			? cgnat
				? 'Router WAN is in carrier-grade NAT space (100.64.0.0/10). Inbound internet exposure is not expected; the internet step checks outbound connectivity, not inbound reachability.'
				: privateWan
					? 'Router WAN is a private address (carrier or upstream NAT). The internet step checks outbound connectivity, not inbound reachability.'
					: 'Router WAN has a non-private IPv4 address. The internet step still checks outbound connectivity separately from WAN status.'
			: 'The internet step tests outbound connectivity. Router, gateway and DNS steps depend on router status and network tools.';

	return {
		at,
		steps,
		routerReachable,
		gatewayReachable,
		dnsAvailable,
		internetReachable,
		wanAddress: wanIp,
		cgnat,
		privateWan,
		note,
		simulated: false,
	};
}

export function buildInterfaceStats(
	snapshot: RouterSnapshot,
): NonNullable<DiagnosticsOverview['interfaceStats']> {
	return {
		lan: snapshot.lan,
		wan: snapshot.wan,
		lte: snapshot.lte,
		ipv6: snapshot.ipv6,
		deviceCount: snapshot.devices.length,
		wifiClients: snapshot.devices.filter(
			(device) => device.connection !== 'wired' && device.connection !== 'unknown',
		).length,
	};
}

export async function buildDiagnosticsOverview(
	client: ConnectivityClient,
	store: TelemetryStore,
): Promise<DiagnosticsOverview> {
	const result = await client.getSnapshotSafe();
	return {
		connectivity: null,
		interfaceStats: result.ok ? buildInterfaceStats(result.data) : null,
		signalHistory: store.getSignalHistory(24),
	};
}
