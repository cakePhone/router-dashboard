import { beforeEach, describe, expect, it } from 'vite-plus/test';
import type { RouterConfig } from '../config';
import { RouterClient, type RouterFetch, type RouterFetchInit } from './client';
import { RouterError } from './errors';
import { resetMockState } from './mock';

const mockConfig: RouterConfig = {
	host: 'https://192.168.1.1',
	username: 'admin',
	password: 'demo',
	verifyTls: false,
	timeoutMs: 2000,
	sessionTtlMs: 60_000,
	snapshotTtlMs: 0,
	mock: true,
	mode: 'mock',
	bindHost: '127.0.0.1',
	port: 3000,
};

const liveConfig: RouterConfig = {
	...mockConfig,
	password: 'wrong-password',
	mock: false,
	mode: 'live',
};

function jsonResponse(data: unknown): Response {
	return new Response(JSON.stringify(data), {
		status: 200,
		headers: { 'Content-Type': 'application/json' },
	});
}

beforeEach(() => resetMockState());

describe('RouterClient in mock mode', () => {
	it('returns a mock snapshot', async () => {
		const client = new RouterClient(mockConfig);
		const result = await client.getSnapshotSafe();

		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.data.mode).toBe('mock');
			expect(result.data.devices.length).toBeGreaterThan(0);
		}
	});

	it('validates phone numbers before dispatching', async () => {
		const client = new RouterClient(mockConfig);

		await expect(client.sendSms('not-a-number', 'hello')).rejects.toBeInstanceOf(RouterError);
		await expect(client.sendSms('+351912345678', '')).rejects.toBeInstanceOf(RouterError);
	});

	it('validates wifi ids', async () => {
		const client = new RouterClient(mockConfig);

		await expect(client.setWifiEnabled('bogus', true)).rejects.toBeInstanceOf(RouterError);
	});

	it('marks a mock message as read', async () => {
		const client = new RouterClient(mockConfig);
		await client.markSmsRead(1);
		const messages = await client.getSms();

		expect(messages[0].unread).toBe(false);
	});

	it('returns a mock USSD response', async () => {
		const client = new RouterClient(mockConfig);
		const response = await client.sendUssd('*#100#');

		expect(response).toContain('Resposta simulada');
	});

	it('resets mock uptime on reboot', async () => {
		const client = new RouterClient(mockConfig);
		await client.reboot();
		const snapshot = await client.getSnapshot();

		expect(snapshot.system.uptimeSeconds).toBeLessThan(5);
	});
});

describe('RouterClient configuration', () => {
	it('reports a config error when no password is set', async () => {
		const client = new RouterClient({
			...mockConfig,
			password: '',
			mock: false,
			mode: 'unconfigured',
		});
		const result = await client.getSnapshotSafe();

		expect(result.ok).toBe(false);
		if (!result.ok) expect(result.error.code).toBe('config');
	});
});

describe('RouterClient live login request', () => {
	it('sends the corrected TP-Link MR login request', async () => {
		const calls: Array<{ url: string; init?: RouterFetchInit }> = [];

		const fakeFetch: RouterFetch = async (url, init) => {
			calls.push({ url, init });

			if (url.includes('cgi/getParm')) {
				return jsonResponse({
					nn: '9BC605FB16DED8BEED276A77A98FCB12C5D5C5A2D5368207CA1ABF259992C0529FC48D598C27CC137D8657032D702FD5C4B66FA05FFE982C2A08C4A8B6FF9E49',
					ee: '010001',
					seq: '500917512',
					userSetting: 2,
					ret: 0,
				});
			}

			if (url.includes('cgi/login')) {
				return jsonResponse({ currAuthTimes: 1, currForbidTime: 0, ret: 71233 });
			}

			throw new Error(`Unexpected request: ${url}`);
		};

		const client = new RouterClient(liveConfig, fakeFetch);
		const result = await client.getSnapshotSafe();

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.error.code).toBe('auth');
			expect(result.error.ret).toBe(71233);
		}

		const loginCall = calls.find((call) => call.url.includes('cgi/login'));
		expect(loginCall).toBeTruthy();
		if (!loginCall) return;

		const params = new URL(loginCall.url).searchParams;
		expect(params.get('Action')).toBe('1');
		expect(params.get('LoginStatus')).toBe('0');
		expect(params.get('isMobile')).toBe('0');
		expect(params.get('_')).toMatch(/^\d+$/);
		expect(params.get('data')).toBeTruthy();
		expect(params.get('sign')).toHaveLength(256);

		const headers = new Headers(loginCall.init?.headers);
		expect(headers.get('Referer')).toBe('https://192.168.1.1/');
		expect(headers.get('User-Agent')).toContain('Firefox');
		expect(loginCall.init?.tls?.rejectUnauthorized).toBe(false);
	});
});
