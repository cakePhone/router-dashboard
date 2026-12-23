import type { Handle, HandleServerError } from '@sveltejs/kit/hooks';
import { ensureRealtimeBridge } from './lib/server/realtime/bridge';
import { ensureTelemetryCollector } from './lib/server/telemetry/collector';

// The dashboard is local-only and uses SvelteKit's inline hydration script. A
// strict CSP would need a nonce wired through it, so the app ships the other
// hardening headers without a CSP for now.
export const handle: Handle = async ({ event, resolve }) => {
	// Start the background telemetry sampler lazily on the first request so
	// imports during builds and tests never start timers.
	ensureTelemetryCollector();
	ensureRealtimeBridge();

	const response = await resolve(event);

	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'no-referrer');
	response.headers.set('X-Frame-Options', 'DENY');
	response.headers.set('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');

	return response;
};

export const handleError: HandleServerError = ({ error, event }) => {
	console.error(`[router-dashboard] ${event.url.pathname}`, error);
	return { message: 'Something went wrong on the server.' };
};
