import type { ApiError } from '../../types';

export type RouterErrorCode =
	| 'config'
	| 'auth'
	| 'busy'
	| 'timeout'
	| 'protocol'
	| 'network'
	| 'unsupported'
	| 'unknown';

export interface RouterErrorOptions {
	ret?: number;
	hint?: string;
	cause?: unknown;
	details?: Record<string, unknown>;
}

export class RouterError extends Error {
	readonly code: RouterErrorCode;
	readonly ret?: number;
	readonly hint?: string;
	readonly details?: Record<string, unknown>;

	constructor(
		message: string,
		code: RouterErrorCode = 'unknown',
		options: RouterErrorOptions = {},
	) {
		super(message, { cause: options.cause });
		this.name = 'RouterError';
		this.code = code;
		this.ret = options.ret;
		this.hint = options.hint;
		this.details = options.details;
	}
}

export class RouterConfigError extends RouterError {
	constructor(message = 'The router is not configured.', options: RouterErrorOptions = {}) {
		super(message, 'config', options);
		this.name = 'RouterConfigError';
	}
}

export class RouterAuthError extends RouterError {
	constructor(message = 'The router rejected the login.', options: RouterErrorOptions = {}) {
		super(message, 'auth', options);
		this.name = 'RouterAuthError';
	}
}

export class RouterBusyError extends RouterError {
	constructor(message = 'Another session is using the router.', options: RouterErrorOptions = {}) {
		super(message, 'busy', options);
		this.name = 'RouterBusyError';
	}
}

export class RouterTimeoutError extends RouterError {
	constructor(message = 'The router did not respond in time.', options: RouterErrorOptions = {}) {
		super(message, 'timeout', options);
		this.name = 'RouterTimeoutError';
	}
}

export class RouterProtocolError extends RouterError {
	constructor(
		message = 'The router returned an unexpected response.',
		options: RouterErrorOptions = {},
	) {
		super(message, 'protocol', options);
		this.name = 'RouterProtocolError';
	}
}

export class RouterNetworkError extends RouterError {
	constructor(message = 'Could not reach the router.', options: RouterErrorOptions = {}) {
		super(message, 'network', options);
		this.name = 'RouterNetworkError';
	}
}

export function isRouterError(error: unknown): error is RouterError {
	return error instanceof RouterError;
}

export function toApiError(error: unknown): ApiError {
	if (error instanceof RouterError) {
		switch (error.code) {
			case 'config':
				return {
					code: 'config',
					message: 'The router is not configured.',
					hint: 'Check the router connection settings.',
				};
			case 'auth': {
				const attempts =
					typeof error.details?.currAuthTimes === 'number'
						? error.details.currAuthTimes
						: undefined;
				const forbid =
					typeof error.details?.currForbidTime === 'number'
						? error.details.currForbidTime
						: undefined;
				const attemptNote = attempts ? ` (attempt ${attempts})` : '';
				const lockNote =
					forbid && forbid > 0
						? ` The router is locked for about ${Math.ceil(forbid / 60)} more minutes.`
						: '';

				return {
					code: 'auth',
					message:
						error.ret === 71233
							? 'The router rejected the password.'
							: 'The router rejected the login.',
					ret: error.ret,
					hint:
						error.ret === 71233
							? `Check the router password. The router locks the account after repeated failures${attemptNote}.${lockNote}`
							: (error.hint ?? 'Check the router password and try again.'),
				};
			}
			case 'busy':
				return {
					code: 'busy',
					message: 'Another session is using the router.',
					hint: 'Close the router web UI and try again. The MB115 allows one management session.',
				};
			case 'timeout':
				return {
					code: 'timeout',
					message: 'The router did not respond in time.',
					hint: 'Check that the router is reachable and try again.',
				};
			case 'protocol':
				return {
					code: 'protocol',
					message: error.message || 'The router returned an unexpected response.',
					ret: error.ret,
					hint: error.hint ?? 'Try again; restart the router if the problem continues.',
				};
			case 'network':
				return {
					code: 'network',
					message: 'Could not reach the router.',
					hint: 'Check that the router is powered on and reachable.',
				};
			case 'unsupported':
				return {
					code: 'unsupported',
					message: error.message,
					hint: error.hint,
				};
			default:
				return {
					code: 'unknown',
					message: 'Unexpected router error.',
					hint: error.hint,
				};
		}
	}

	if (error instanceof DOMException && error.name === 'TimeoutError') {
		return {
			code: 'timeout',
			message: 'The router did not respond in time.',
			hint: 'Check that the router is reachable and try again.',
		};
	}

	if (error instanceof TypeError) {
		return {
			code: 'network',
			message: 'Could not reach the router.',
			hint: 'Check that the router is powered on and reachable.',
		};
	}

	return {
		code: 'unknown',
		message: 'Unexpected router error.',
		hint: 'Try again.',
	};
}
