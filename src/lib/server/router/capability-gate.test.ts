import { describe, expect, it } from 'vite-plus/test';
import { CapabilityGate } from './capability-gate';

function makeGate(retryAfterMs = 1000) {
	let time = 0;
	const gate = new CapabilityGate({ retryAfterMs, now: () => time });
	return {
		gate,
		advance: (ms: number) => {
			time += ms;
		},
	};
}

describe('CapabilityGate', () => {
	it('allows attempts by default', () => {
		const { gate } = makeGate();

		expect(gate.canAttempt('servingCell')).toBe(true);
		expect(gate.isCoolingDown('servingCell')).toBe(false);
	});

	it('cools down after a failure and retries after the retry window', () => {
		const { gate, advance } = makeGate(1000);

		gate.markUnsupported('servingCell');
		expect(gate.canAttempt('servingCell')).toBe(false);
		expect(gate.isCoolingDown('servingCell')).toBe(true);
		// Other capabilities are unaffected.
		expect(gate.canAttempt('ipv6')).toBe(true);

		advance(999);
		expect(gate.canAttempt('servingCell')).toBe(false);

		advance(1);
		expect(gate.isCoolingDown('servingCell')).toBe(false);
		expect(gate.canAttempt('servingCell')).toBe(true);
	});

	it('clears the cooldown on success', () => {
		const { gate } = makeGate();

		gate.markUnsupported('ipv6');
		expect(gate.canAttempt('ipv6')).toBe(false);

		gate.markSupported('ipv6');
		expect(gate.canAttempt('ipv6')).toBe(true);
		expect(gate.isCoolingDown('ipv6')).toBe(false);
	});

	it('resets a single capability or all capabilities', () => {
		const { gate } = makeGate();

		gate.markUnsupported('deviceStats');
		gate.markUnsupported('systemStats');

		gate.reset('deviceStats');
		expect(gate.canAttempt('deviceStats')).toBe(true);
		expect(gate.canAttempt('systemStats')).toBe(false);

		gate.reset();
		expect(gate.canAttempt('systemStats')).toBe(true);
	});

	it('uses a five minute default cooldown', () => {
		let time = 0;
		const gate = new CapabilityGate({ now: () => time });

		gate.markUnsupported('cellIdentity');
		time += 5 * 60_000 - 1;
		expect(gate.canAttempt('cellIdentity')).toBe(false);
		time += 1;
		expect(gate.canAttempt('cellIdentity')).toBe(true);
	});
});
