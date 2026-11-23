import { getRouterClient } from '../../../lib/server/router/client';

export const GET = async ({ request }: { request: Request }) => {
	const client = getRouterClient();
	const encoder = new TextEncoder();

	let closed = false;
	let sending = false;
	let timer: ReturnType<typeof setInterval> | undefined;

	const stream = new ReadableStream<Uint8Array>({
		async start(controller) {
			const send = async () => {
				if (closed || sending) return;
				sending = true;
				try {
					const result = await client.getSnapshotSafe();
					controller.enqueue(encoder.encode(`data: ${JSON.stringify(result)}\n\n`));
				} catch {
					closed = true;
				} finally {
					sending = false;
				}
			};

			controller.enqueue(encoder.encode(': connected\n\n'));
			await send();
			timer = setInterval(send, 3000);

			request.signal.addEventListener('abort', () => {
				closed = true;
				if (timer) clearInterval(timer);
				try {
					controller.close();
				} catch {
					// already closed
				}
			});
		},
		cancel() {
			closed = true;
			if (timer) clearInterval(timer);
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
