import { describe, expect, it } from 'vite-plus/test';
import {
	ACT,
	actErrorCode,
	buildActBody,
	escapeActAttr,
	firstRecord,
	parseActResponse,
	recordsOf,
	unescapeActAttr,
} from './act';

describe('act protocol', () => {
	it('builds the exact batch body', () => {
		const body = buildActBody([
			{ type: ACT.GET, oid: 'IGD_DEV_INFO', attrs: ['modelName', 'softwareVersion'] },
			{ type: ACT.GL, oid: 'LAN_HOST_ENTRY' },
		]);

		expect(body).toBe(
			'1&5\r\n' +
				'[IGD_DEV_INFO#0,0,0,0,0,0#0,0,0,0,0,0]0,2\r\nmodelName\r\nsoftwareVersion\r\n' +
				'[LAN_HOST_ENTRY#0,0,0,0,0,0#0,0,0,0,0,0]1,0\r\n',
		);
	});

	it('parses slots and repeated slots', () => {
		const text =
			'[0,0,0,0,0,0]0\r\nmodelName=MB115-4G\r\nsoftwareVersion=1.0.4\r\n' +
			'[0,0,0,0,0,0]1\r\nSSID=one\r\n' +
			'[0,0,0,0,0,0]1\r\nSSID=two\r\n';

		const parsed = parseActResponse(text);
		expect(firstRecord(parsed, '0')?.modelName).toBe('MB115-4G');
		expect(recordsOf(parsed, '1').map((record) => record.SSID)).toEqual(['one', 'two']);
	});

	it('escapes and unescapes CR and LF', () => {
		const value = 'line 1\r\nline 2\nline 3';
		const escaped = escapeActAttr(value);

		expect(escaped).not.toContain('\r');
		expect(escaped).not.toContain('\n');
		expect(unescapeActAttr(escaped)).toBe(value);
	});

	it('ignores malformed lines', () => {
		const parsed = parseActResponse('not a slot\r\nkey=value\r\n[0,0,0,0,0,0]0\r\na=b\r\n');
		expect(firstRecord(parsed, '0')).toEqual({ a: 'b' });
	});

	it('optionally preserves response stacks for SMS row operations', () => {
		const text = '[1,0,0,0,0,0]0\r\nindex=3\r\nunread=1\r\n[2,0,0,0,0,0]0\r\nindex=4\r\n';
		const parsed = parseActResponse(text, { stacks: true });
		const records = recordsOf(parsed, '0');
		expect(records[0]).toMatchObject({ __stack: '1,0,0,0,0,0', index: '3' });
		expect(records[1]).toMatchObject({ __stack: '2,0,0,0,0,0', index: '4' });
	});

	it('extracts non-zero act error codes', () => {
		expect(actErrorCode('[error]0\r\n')).toBeUndefined();
		expect(actErrorCode('data=1\r\n[error]0\r\n')).toBeUndefined();
		expect(actErrorCode('[error]9805\r\n')).toBe(9805);
		expect(actErrorCode('[error]9003')).toBe(9003);
	});
});
