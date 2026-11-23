import { beforeEach, describe, expect, it } from 'vite-plus/test';
import {
	getMockSnapshot,
	mockDeleteSms,
	mockMarkSmsRead,
	mockReboot,
	mockSetWifi,
	resetMockState,
} from './mock';

beforeEach(() => resetMockState());

describe('mock router', () => {
	it('produces a serializable, consistent snapshot', () => {
		const snapshot = getMockSnapshot('https://192.168.1.1');

		expect(snapshot.mode).toBe('mock');
		expect(snapshot.routerHost).toBe('192.168.1.1');
		expect(snapshot.devices.length).toBeGreaterThan(0);
		expect(snapshot.wifi.length).toBeGreaterThan(0);
		expect(snapshot.sms.unread).toBeGreaterThan(0);
		expect(snapshot.lte.unreadSms).toBe(snapshot.sms.unread);
		expect(JSON.parse(JSON.stringify(snapshot))).toEqual(snapshot);
	});

	it('counts wifi clients from the device list', () => {
		const snapshot = getMockSnapshot();
		const host = snapshot.wifi.find((band) => band.id === 'host-2g');

		expect(host?.clients).toBe(
			snapshot.devices.filter((device) => device.connection === 'host-2g').length,
		);
	});

	it('marks a message as read', () => {
		const before = getMockSnapshot().sms.unread;
		mockMarkSmsRead(1);
		const after = getMockSnapshot();

		expect(after.sms.unread).toBe(before - 1);
		expect(after.sms.latest[0].unread).toBe(false);
	});

	it('deletes a message and renumbers the remaining ids', () => {
		const removed = getMockSnapshot().sms.latest[0];
		mockDeleteSms(removed.id);
		const messages = getMockSnapshot().sms.latest;

		expect(messages.some((message) => message.content === removed.content)).toBe(false);
		expect(messages[0].id).toBe(1);
	});

	it('toggles a wifi band', () => {
		mockSetWifi('guest-2g', true);
		const guest = getMockSnapshot().wifi.find((band) => band.id === 'guest-2g');

		expect(guest?.enabled).toBe(true);
	});

	it('resets uptime after a mock reboot', () => {
		mockReboot();
		const snapshot = getMockSnapshot();

		expect(snapshot.system.uptimeSeconds).toBeLessThan(5);
		expect(snapshot.wan.uptimeSeconds).toBeLessThan(5);
	});
});
