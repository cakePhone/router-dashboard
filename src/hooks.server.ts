import type { Handle, HandleServerError } from '@sveltejs/kit/hooks';

// The dashboard is local-only and uses inline hydration scripts plus liquidGL's
// dynamically loaded WebGL bundle. A strict CSP would need nonces wired through
// both, so the app ships the other hardening headers without a CSP for now.
export const handle: Handle = async ({ event, resolve }) => {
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
