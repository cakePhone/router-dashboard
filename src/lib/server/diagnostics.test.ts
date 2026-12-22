import { describe, expect, it } from 'vite-plus/test';
import type { RouterSnapshot } from '../types';
import {
	buildInterfaceStats,
	runConnectivityChecks,
	runDnsLookup,
	runPing,
	runTraceroute,
	validateHostInput,
	validateHostPort,
	validateRecordType,
	type CommandResult,
	type DiagnosticsDeps,
} from './diagnostics';

function fakeSnapshot(overrides: Partial<RouterSnapshot> = {}): RouterSnapshot {
	return {
		mode: 'live',
		fetchedAt: new Date().toISOString(),
		routerHost: '192.168.1.1',
		firmware: { hardwareVersion: '', model: 'MB115-4G', softwareVersion: '' },
		wan: {
			connected: true,
			ipv4: '100.64.10.20',
			gateway: '10.42.0.1',
			dns: ['212.113.192.2', '212.113.192.3'],
		},
		lan: { ipv4: '192.168.1.1' },
		lte: {
			enabled: true,
			connected: true,
			networkType: '7',
			networkTypeLabel: '4G+ LTE',
			signalLevel: 4,
			isp: 'MEO',
			simStatus: '5',
			simStatusLabel: 'Ready',
			roaming: false,
			unreadSms: 0,
		},
		devices: [
			{
				mac: 'AA:BB:CC:DD:EE:01',
				ip: '192.168.1.2',
				hostname: 'a',
				connection: 'wired',
				active: true,
			},
			{
				mac: 'AA:BB:CC:DD:EE:02',
				ip: '192.168.1.3',
				hostname: 'b',
				connection: 'host-2g',
				active: true,
			},
		],
		wifi: [],
		sms: { unread: 0, latest: [] },
		system: {},
		warnings: [],
		...overrides,
	};
}

describe('diagnostics input validation', () => {
	it('accepts hosts and IPs but rejects injection-style input', () => {
		expect(validateHostInput('example.com')).toBe('example.com');
		expect(validateHostInput('1.1.1.1')).toBe('1.1.1.1');
		expect(validateHostInput('2001:db8::1')).toBe('2001:db8::1');
		expect(() => validateHostInput('example.com; rm -rf /')).toThrow();
		expect(() => validateHostInput('-rf')).toThrow();
		expect(() => validateHostInput('')).toThrow();
	});

	it('parses host:port and IPv6 targets', () => {
		expect(validateHostPort('example.com:8080')).toEqual({ host: 'example.com', port: 8080 });
		expect(validateHostPort('192.168.1.1')).toEqual({ host: '192.168.1.1', port: undefined });
		expect(validateHostPort('[2001:db8::1]:443')).toEqual({ host: '2001:db8::1', port: 443 });
		expect(() => validateHostPort('example.com:70000')).toThrow();
	});

	it('validates DNS record types', () => {
		expect(validateRecordType('mx')).toBe('MX');
		expect(() => validateRecordType('ANY')).toThrow();
	});
});

describe('server-side diagnostics', () => {
	it('parses ping packet loss and latency output', async () => {
		const runner: DiagnosticsDeps['runner'] = async () => ({
			code: 0,
			missing: false,
			timedOut: false,
			stderr: '',
			stdout:
				'4 packets transmitted, 3 received, 25% packet loss, time 3005ms\n' +
				'rtt min/avg/max/mdev = 18.1/22.5/31.2/4.0 ms\n',
		});

		const result = await runPing('1.1.1.1', 4, { runner });
		expect(result).toMatchObject({
			available: true,
			transmitted: 4,
			received: 3,
			packetLossPercent: 25,
			minMs: 18.1,
			avgMs: 22.5,
			maxMs: 31.2,
		});
	});

	it('reports a missing ping binary instead of faking success', async () => {
		const missing: CommandResult = {
			code: null,
			stdout: '',
			stderr: '',
			missing: true,
			timedOut: false,
		};
		const result = await runPing('1.1.1.1', 4, { runner: async () => missing });
		expect(result.available).toBe(false);
		expect(result.error).toContain('Ping is unavailable');
	});

	it('parses traceroute hops and rejects invalid targets', async () => {
		const runner: DiagnosticsDeps['runner'] = async () => ({
			code: 0,
			missing: false,
			timedOut: false,
			stderr: '',
			stdout:
				'traceroute to example.com (93.184.216.34), 20 hops max\ntraceroute: Warning: multiple interfaces found\n 1  10.42.0.1  4.201 ms\n 2  195.22.10.1  26.4 ms\n 3  *\n',
		});
		const result = await runTraceroute('example.com', 20, { runner });
		expect(result.available).toBe(true);
		expect(result.hops).toEqual([
			{ hop: 1, host: '10.42.0.1', latencyMs: 4.201 },
			{ hop: 2, host: '195.22.10.1', latencyMs: 26.4 },
			{ hop: 3, host: '*', latencyMs: undefined },
		]);

		const invalid = await runTraceroute('bad host', 20, { runner });
		expect(invalid.available).toBe(false);
	});

	it('runs DNS lookup through the injected resolver', async () => {
		const result = await runDnsLookup('example.com', 'A', {
			lookup: async (hostname, type) => [`${type}:${hostname}:93.184.216.34`],
			now: () => 1_700_000_000_000,
		});
		expect(result.available).toBe(true);
		expect(result.records).toEqual(['A:example.com:93.184.216.34']);
		expect(result.at).toBe(new Date(1_700_000_000_000).toISOString());
	});

	it('separates router, gateway, DNS and internet connectivity layers', async () => {
		const client = {
			mode: 'live',
			routerHost: '192.168.1.1',
			getSnapshotSafe: async () => ({ ok: true as const, data: fakeSnapshot() }),
		};
		const deps: DiagnosticsDeps = {
			now: () => 1_700_000_000_000,
			tcpProbe: async () => 4,
			runner: async () => ({
				code: 0,
				missing: false,
				timedOut: false,
				stderr: '',
				stdout:
					'2 packets transmitted, 2 received, 0% packet loss\nrtt min/avg/max = 3.0/4.0/5.0 ms\n',
			}),
			resolveWithServers: async (_hostname, servers) => {
				expect(servers).toEqual(['212.113.192.2', '212.113.192.3']);
				return ['93.184.216.34'];
			},
			checkInternet: async () => ({ ok: true, latencyMs: 25, detail: 'HTTP 204' }),
		};

		const report = await runConnectivityChecks(client, deps);
		expect(report.steps.map((step) => step.id)).toEqual(['router', 'gateway', 'dns', 'internet']);
		expect(report.routerReachable).toBe(true);
		expect(report.gatewayReachable).toBe(true);
		expect(report.dnsAvailable).toBe(true);
		expect(report.internetReachable).toBe(true);
		expect(report.cgnat).toBe(true);
		expect(report.privateWan).toBe(true);
		expect(report.note).toContain('carrier-grade NAT');
	});

	it('falls back to the system resolver when router DNS is unreachable', async () => {
		const client = {
			mode: 'live',
			routerHost: '192.168.1.1',
			getSnapshotSafe: async () => ({ ok: true as const, data: fakeSnapshot() }),
		};
		let calls = 0;
		const deps: DiagnosticsDeps = {
			now: () => 1_700_000_000_000,
			tcpProbe: async () => 4,
			runner: async () => ({
				code: 0,
				missing: false,
				timedOut: false,
				stderr: '',
				stdout:
					'2 packets transmitted, 2 received, 0% packet loss\nrtt min/avg/max = 3.0/4.0/5.0 ms\n',
			}),
			resolveWithServers: async (_hostname, servers) => {
				calls += 1;
				if (servers.length > 0) throw new Error('ETIMEOUT');
				return ['93.184.216.34'];
			},
			checkInternet: async () => ({ ok: true, latencyMs: 25, detail: 'HTTP 204' }),
		};

		const report = await runConnectivityChecks(client, deps);
		const dns = report.steps.find((step) => step.id === 'dns');
		expect(calls).toBe(2);
		expect(report.dnsAvailable).toBe(true);
		expect(dns?.status).toBe('ok');
		expect(dns?.detail).toContain('fallback DNS resolved');
	});

	it('labels demo mode results as simulated', async () => {
		const client = {
			mode: 'mock',
			routerHost: '192.168.1.1',
			getSnapshotSafe: async () => ({ ok: true as const, data: fakeSnapshot() }),
		};
		const report = await runConnectivityChecks(client);
		expect(report.simulated).toBe(true);
		expect(report.steps.every((step) => step.detail.includes('simulated'))).toBe(true);
	});

	it('builds interface statistics from a snapshot', () => {
		const stats = buildInterfaceStats(fakeSnapshot());
		expect(stats.deviceCount).toBe(2);
		expect(stats.wifiClients).toBe(1);
		expect(stats.wan.ipv4).toBe('100.64.10.20');
	});
});
