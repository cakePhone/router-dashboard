import type { RealtimeEnvelope } from '../../../lib/realtime/protocol';
import { getRealtimeHub } from '../../../lib/server/realtime/hub';

const HEARTBEAT_MS = 15_000;

function parseTopics(raw: string | null): string[] | null {
	if (!raw) return null;
	const topics = raw
		.split(',')
		.map((topic) => topic.trim())
		.filter(Boolean);
	return topics.length > 0 ? topics : null;
}

export const GET = ({ request, url }: { request: Request; url: URL }) => {
	const hub = getRealtimeHub();
	const topics = parseTopics(url.searchParams.get('topics'));
	const encoder = new TextEncoder();
	let closeStream: (() => void) | null = null;

	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			let closed = false;
			let unsubscribe: (() => void) | null = null;
			let heartbeat: ReturnType<typeof setInterval> | undefined;

			const close = () => {
				if (closed) return;
				closed = true;
				if (heartbeat) {
					clearInterval(heartbeat);
					heartbeat = undefined;
				}
				request.signal.removeEventListener('abort', onAbort);
				unsubscribe?.();
				unsubscribe = null;
				try {
					controller.close();
				} catch {
					// stream already closed
				}
			};
			const onAbort = () => close();
			const write = (chunk: string) => {
				if (closed) return;
				try {
					controller.enqueue(encoder.encode(chunk));
				} catch {
					close();
				}
			};

			closeStream = close;
			write(': connected\n\n');
			unsubscribe = hub.subscribe(
				(envelope: RealtimeEnvelope) => {
					write(`data: ${JSON.stringify(envelope)}\n\n`);
				},
				{ topics },
			);
			heartbeat = setInterval(() => write(': ping\n\n'), HEARTBEAT_MS);
			heartbeat.unref?.();
			request.signal.addEventListener('abort', onAbort, { once: true });
			if (request.signal.aborted) close();
		},
		cancel() {
			closeStream?.();
			closeStream = null;
		},
	});

	return new Response(stream, {
		headers: {
			'Content-Type': 'text/event-stream',
			'Cache-Control': 'no-store',
			Connection: 'keep-alive',
			'X-Accel-Buffering': 'no',
		},
	});
};
