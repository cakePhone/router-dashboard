import { describe, expect, it } from 'vite-plus/test';
import { RouterAuthError, RouterConfigError, toApiError } from './errors';

describe('toApiError', () => {
	it('surfaces the attempt count and lock time for a wrong password', () => {
		const error = new RouterAuthError('rejected', {
			ret: 71233,
			details: { currAuthTimes: 3, currForbidTime: 120 },
		});

		const api = toApiError(error);
		expect(api.code).toBe('auth');
		expect(api.ret).toBe(71233);
		expect(api.hint).toContain('attempt 3');
		expect(api.hint).toContain('2 more minutes');
	});

	it('maps configuration errors to a safe setup hint', () => {
		const api = toApiError(new RouterConfigError());

		expect(api.code).toBe('config');
		expect(api.hint).toContain('router connection settings');
	});

	it('maps a DOM timeout to the timeout code', () => {
		expect(toApiError(new DOMException('Timeout', 'TimeoutError')).code).toBe('timeout');
	});

	it('maps fetch failures to the network code', () => {
		expect(toApiError(new TypeError('fetch failed')).code).toBe('network');
	});
});
