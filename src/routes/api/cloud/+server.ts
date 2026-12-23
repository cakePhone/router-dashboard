import { json } from '@sveltejs/kit';
import { toApiError } from '../../../lib/server/router/errors';
import { getRouterClient } from '../../../lib/server/router/client';
import { publishState } from '../../../lib/server/realtime/hub';
import { REALTIME_TOPICS } from '../../../lib/realtime/protocol';
import type { CloudAccountStatus } from '../../../lib/types';

const NO_STORE = { 'Cache-Control': 'no-store' };

async function readAndPublishStatus(
	client: ReturnType<typeof getRouterClient>,
): Promise<CloudAccountStatus | null> {
	try {
		const status = await client.getCloudStatus();
		publishState(REALTIME_TOPICS.settingsCloud, status);
		return status;
	} catch {
		return null;
	}
}

function readCredential(body: unknown): { email: string; token: string } | null {
	if (!body || typeof body !== 'object') return null;
	const record = body as Record<string, unknown>;
	if (typeof record.email !== 'string' || typeof record.token !== 'string') return null;
	const email = record.email.trim();
	const token = record.token.trim();
	if (
		!email ||
		email.length > 254 ||
		!/^[^\s&@]+@[^\s&@]+$/.test(email) ||
		!token ||
		token.length > 4096 ||
		/[\s\0]/.test(token)
	) {
		return null;
	}
	return { email, token };
}

export const GET = async () => {
	const client = getRouterClient();
	try {
		const status = await client.getCloudStatus();
		publishState(REALTIME_TOPICS.settingsCloud, status);
		let bootstrap = null;
		let error = null;
		if (client.mode !== 'mock') {
			try {
				bootstrap = await client.getCloudBootstrap();
			} catch (cause) {
				error = toApiError(cause);
			}
		}
		return json({ status, bootstrap, error }, { headers: NO_STORE });
	} catch (error) {
		return json(
			{ status: null, bootstrap: null, error: toApiError(error) },
			{ status: 502, headers: NO_STORE },
		);
	}
};

export const POST = async ({ request }: { request: Request }) => {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return json(
			{ error: { code: 'unsupported', message: 'Invalid JSON request body.' } },
			{ status: 400, headers: NO_STORE },
		);
	}
	if (!body || typeof body !== 'object') {
		return json(
			{ error: { code: 'unsupported', message: 'Invalid request body.' } },
			{ status: 400, headers: NO_STORE },
		);
	}
	const record = body as Record<string, unknown>;
	const action = typeof record.action === 'string' ? record.action : '';

	if (action === 'unbind') {
		try {
			const client = getRouterClient();
			await client.unbindCloudAccount();
			const status = await readAndPublishStatus(client);
			return json({ ok: true, ...(status ? { status } : {}) }, { headers: NO_STORE });
		} catch (error) {
			return json({ error: toApiError(error) }, { status: 400, headers: NO_STORE });
		}
	}

	const credentials = readCredential(body);
	if (!credentials) {
		return json(
			{ error: { code: 'unsupported', message: 'Missing Mercusys ID email or token.' } },
			{ status: 400, headers: NO_STORE },
		);
	}

	const client = getRouterClient();
	try {
		if (action === 'verify') {
			const result = await client.verifyCloudBind(credentials.email, credentials.token);
			return json(result, { headers: NO_STORE });
		}
		if (action === 'bind') {
			await client.bindCloudAccount(credentials.email, credentials.token);
			const status = await readAndPublishStatus(client);
			return json(
				{ ok: true, email: credentials.email, ...(status ? { status } : {}) },
				{ headers: NO_STORE },
			);
		}
		if (action === 'login') {
			await client.activateCloudLogin(credentials.email, credentials.token);
			const status = await readAndPublishStatus(client);
			return json(
				{ ok: true, email: credentials.email, ...(status ? { status } : {}) },
				{ headers: NO_STORE },
			);
		}
		return json(
			{ error: { code: 'unsupported', message: 'Unknown cloud action.' } },
			{ status: 400, headers: NO_STORE },
		);
	} catch (error) {
		return json({ error: toApiError(error) }, { status: 400, headers: NO_STORE });
	}
};
