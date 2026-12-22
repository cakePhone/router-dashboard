import { describe, expect, it } from 'vite-plus/test';
import {
	cleanIpv6,
	formatLeaseTime,
	isCgnatAddress,
	isPrivateAddress,
	mergeDevices,
	normalizeDate,
	normalizeMac,
	normalizeSnr,
	parseAuthTimes,
	parseDnsList,
	parseIpv6List,
	parseParm,
	parseRet,
	validatePhoneNumber,
	validateSmsMessage,
} from './protocol';

describe('protocol parsers', () => {
	it('parses both JSON and JS-variable return codes', () => {
		expect(parseRet('{"ret":0}')).toBe(0);
		expect(parseRet('$.ret=71233;')).toBe(71233);
		expect(parseRet('[cgi]0\n{"ret":0}[error]0\n')).toBe(0);
		expect(parseRet('nothing here')).toBeUndefined();
	});

	it('parses RSA parameters from JSON and legacy JS variables', () => {
		expect(parseParm('{"nn":"aa","ee":"010001","seq":"42","ret":0}')).toEqual({
			nn: 'aa',
			ee: '010001',
			seq: 42,
		});
		expect(parseParm('var nn="bb";\nvar ee="010001";\nvar seq="99";')).toEqual({
			nn: 'bb',
			ee: '010001',
			seq: 99,
		});
		expect(parseParm('{"ret":1}')).toBeUndefined();
	});

	it('extracts auth retry counters', () => {
		expect(parseAuthTimes('var currAuthTimes=3;\nvar currForbidTime=120;')).toEqual({
			currAuthTimes: 3,
			currForbidTime: 120,
		});
	});

	it('normalizes MAC addresses and dates', () => {
		expect(normalizeMac('aa-bb-cc-dd-ee-ff')).toBe('AA:BB:CC:DD:EE:FF');
		expect(normalizeDate('2026-12-20 10:30:00')).toBe(
			new Date('2026-12-20T10:30:00').toISOString(),
		);
		expect(normalizeDate('not a date')).toBe('not a date');
	});

	it('formats lease durations', () => {
		expect(formatLeaseTime('86400')).toBe('1d 0h 0m');
		expect(formatLeaseTime('3661')).toBe('1h 1m');
		expect(formatLeaseTime('')).toBe('Permanent');
		expect(formatLeaseTime('0')).toBe('Permanent');
	});

	it('parses DNS lists and classifies WAN address space', () => {
		expect(parseDnsList('8.8.8.8, 1.1.1.1,0.0.0.0')).toEqual(['8.8.8.8', '1.1.1.1']);
		expect(parseIpv6List('2001:db8::53,::, ::,0:0:0:0:0:0:0:0')).toEqual(['2001:db8::53']);
		expect(cleanIpv6('::')).toBeUndefined();
		expect(cleanIpv6('2001:db8::1')).toBe('2001:db8::1');
		expect(normalizeSnr(150)).toBe(15);
		expect(normalizeSnr(145)).toBe(14.5);
		expect(normalizeSnr(18)).toBe(18);
		expect(normalizeSnr(undefined)).toBeUndefined();
		expect(isCgnatAddress('100.64.0.1')).toBe(true);
		expect(isCgnatAddress('100.127.255.254')).toBe(true);
		expect(isCgnatAddress('100.128.0.1')).toBe(false);
		expect(isPrivateAddress('10.42.18.73')).toBe(true);
		expect(isPrivateAddress('192.168.1.1')).toBe(true);
		expect(isPrivateAddress('8.8.8.8')).toBe(false);
	});

	it('validates phone numbers and SMS bodies', () => {
		expect(validatePhoneNumber('+351 912-345-678')).toBe('+351912345678');
		expect(() => validatePhoneNumber('abc')).toThrow();
		expect(validateSmsMessage('hello')).toBe('hello');
		expect(() => validateSmsMessage('')).toThrow();
		expect(() => validateSmsMessage('x'.repeat(481))).toThrow();
	});

	it('merges host and associated-device records by normalized MAC', () => {
		const attr = (record: Record<string, string> | undefined, key: string, fallback = ''): string =>
			record?.[key] ?? fallback;
		const num = (record: Record<string, string> | undefined, key: string) =>
			record?.[key] === undefined ? undefined : Number(record[key]);

		const devices = mergeDevices(
			[
				{
					MACAddress: 'aa-bb-cc-dd-ee-01',
					IPAddress: '192.168.1.10',
					hostName: 'laptop',
					X_TP_ConnType: '1',
					active: '1',
				},
				{
					MACAddress: 'aa-bb-cc-dd-ee-02',
					IPAddress: '192.168.1.11',
					hostName: 'offline',
					X_TP_ConnType: '0',
					active: '0',
				},
			],
			[
				{
					associatedDeviceMACAddress: 'AA:BB:CC:DD:EE:01',
					X_TP_TotalPacketsSent: '12',
					X_TP_TotalPacketsReceived: '34',
				},
				{
					associatedDeviceMACAddress: 'AA:BB:CC:DD:EE:03',
					X_TP_TotalPacketsSent: '1',
					X_TP_TotalPacketsReceived: '2',
				},
			],
			attr,
			num,
		);

		expect(devices).toHaveLength(2);
		const laptop = devices.find((device) => device.mac === 'AA:BB:CC:DD:EE:01');
		expect(laptop?.connection).toBe('host-2g');
		expect(laptop?.packetsSent).toBe(12);
		expect(laptop?.packetsReceived).toBe(34);
		expect(devices.some((device) => device.mac === 'AA:BB:CC:DD:EE:02')).toBe(false);
	});
});
