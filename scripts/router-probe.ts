/**
 * Router API probe (corrected login + act layer).
 *
 * Implements the TPLinkMRClient flow:
 *   getParm -> login (AES-CBC + raw RSA signature) -> GET / for TokenID
 *   -> POST /cgi_gdpr with an encrypted act batch.
 *
 * Reads credentials from the environment (Bun loads .env automatically) and
 * never prints secrets or the session token.
 *
 * Usage: NODE_TLS_REJECT_UNAUTHORIZED=0 bun scripts/router-probe.ts
 */
import { createCipheriv, createDecipheriv, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

function rawEnv(key: string): string | undefined {
	try {
		const line = readFileSync('.env', 'utf8')
			.split(/\r?\n/)
			.find((l) => l.startsWith(`${key}=`));
		if (!line) return undefined;
		let value = line.slice(key.length + 1);
		if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
		return value;
	} catch {
		return undefined;
	}
}

const host = (rawEnv('ROUTER_HOST') ?? process.env.ROUTER_HOST ?? 'https://192.168.1.1').replace(
	/\/$/,
	'',
);
const user = rawEnv('ROUTER_USER') ?? process.env.ROUTER_USER ?? 'admin';
const pass = rawEnv('ROUTER_PASSWORD') ?? process.env.ROUTER_PASSWORD;

if (!pass) {
	console.error('ROUTER_PASSWORD is not set');
	process.exit(1);
}

const headers = {
	Referer: `${host}/`,
	'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:90.0) Gecko/20100101 Firefox/90.0',
};
const tls = { rejectUnauthorized: false };

const ACT = { GET: 1, SET: 2, ADD: 3, DEL: 4, GL: 5, GS: 6, OP: 7, CGI: 8 } as const;
type Act = {
	type: number;
	oid: string;
	stack?: string;
	pstack?: string;
	attrs?: string[];
};

function sessionKey(): string {
	return `${Date.now()}${Math.floor(Math.random() * 900_000_000) + 100_000_000}`.slice(0, 16);
}

const key = sessionKey();
const iv = sessionKey();
const hash = createHash('md5')
	.update(user + pass)
	.digest('hex');

let seq = 0;
let nn = '';
let ee = '';
let cookie = '';
let token = '';

function aesEncrypt(raw: string): string {
	const cipher = createCipheriv('aes-128-cbc', Buffer.from(key), Buffer.from(iv));
	return Buffer.concat([cipher.update(raw, 'utf8'), cipher.final()]).toString('base64');
}

function aesDecrypt(raw: string): string {
	const decipher = createDecipheriv('aes-128-cbc', Buffer.from(key), Buffer.from(iv));
	return Buffer.concat([decipher.update(Buffer.from(raw, 'base64')), decipher.final()]).toString(
		'utf8',
	);
}

function modPow(baseValue: bigint, exp: bigint, mod: bigint): bigint {
	let result = 1n;
	let b = baseValue % mod;
	let e = exp;
	while (e > 0n) {
		if (e & 1n) result = (result * b) % mod;
		b = (b * b) % mod;
		e >>= 1n;
	}
	return result;
}

function rawRsa(text: string): string {
	const n = BigInt(`0x${nn}`);
	const e = BigInt(`0x${ee}`);
	const blockBytes = nn.length / 2;
	const bytes = Buffer.from(text, 'utf8');
	let out = '';
	for (let i = 0; i < bytes.length; i += blockBytes) {
		const padded = Buffer.alloc(blockBytes);
		bytes.copy(padded, 0, i, i + blockBytes);
		let m = 0n;
		for (const byte of padded) m = (m << 8n) | BigInt(byte);
		out += modPow(m, e, n)
			.toString(16)
			.padStart(blockBytes * 2, '0');
	}
	return out;
}

function signature(data: string, isLogin: boolean): string {
	const signData = isLogin
		? `key=${key}&iv=${iv}&h=${hash}&s=${seq + data.length}`
		: `h=${hash}&s=${seq + data.length}`;
	return rawRsa(signData);
}

function updateCookies(response: Response) {
	const set = response.headers.getSetCookie();
	if (set.length) {
		cookie = set.map((c) => c.split(';')[0]).join('; ');
	}
}

async function post(path: string, body?: string, useToken = false) {
	const res = await fetch(`${host}/${path}`, {
		method: 'POST',
		headers: {
			...headers,
			...(cookie ? { Cookie: cookie } : {}),
			...(useToken && token ? { TokenID: token } : {}),
		},
		body,
		tls,
	});
	updateCookies(res);
	return res;
}

function buildActBody(acts: Act[]): string {
	const types: string[] = [];
	const data: string[] = [];
	for (const act of acts) {
		types.push(String(act.type));
		const stack = act.stack ?? '0,0,0,0,0,0';
		const pstack = act.pstack ?? '0,0,0,0,0,0';
		const attrs = act.attrs ?? [];
		data.push(
			`[${act.oid}#${stack}#${pstack}]${types.length - 1},${attrs.length}\r\n${attrs.join('\r\n')}\r\n`,
		);
	}
	return `${types.join('&')}\r\n${data.join('')}`;
}

function mergeResponse(text: string): Record<string, unknown> {
	const result: Record<string, unknown> = {};
	let obj: Record<string, string> = {};
	for (const line of text.split('\n')) {
		if (line.startsWith('[')) {
			const match = line.match(/\[\d+,\d+,\d+,\d+,\d+,\d+\](\d+)/);
			if (match) {
				obj = {};
				const index = match[1];
				const item = result[index];
				if (item !== undefined) {
					if (!Array.isArray(item)) result[index] = [item];
					(result[index] as Record<string, string>[]).push(obj);
				} else {
					result[index] = obj;
				}
			}
			continue;
		}
		if (line.includes('=')) {
			const eq = line.indexOf('=');
			obj[line.slice(0, eq)] = line.slice(eq + 1);
		}
	}
	return result;
}

async function act(acts: Act[]) {
	const payload = buildActBody(acts);
	const data = aesEncrypt(payload);
	const sign = signature(data, false);
	const res = await post('cgi_gdpr', `sign=${sign}\r\ndata=${data}\r\n`, true);
	const text = await res.text();
	if (res.status !== 200) {
		throw new Error(`act HTTP ${res.status}: ${text.slice(0, 200)}`);
	}
	const decrypted = aesDecrypt(text);
	return { raw: decrypted, values: mergeResponse(decrypted) };
}

async function main() {
	const parmRes = await post('cgi/getParm');
	const parm = (await parmRes.json()) as { nn: string; ee: string; seq: string };
	nn = parm.nn;
	ee = parm.ee;
	seq = Number(parm.seq);
	console.log('parm:', parmRes.status, 'nn bits:', nn.length * 4, 'seq:', seq);

	const data = aesEncrypt(`${user}\n${pass}`);
	const sign = signature(data, true);
	const loginParams = new URLSearchParams({
		data,
		sign,
		Action: '1',
		LoginStatus: '0',
		isMobile: '0',
		_: String(Date.now()),
	});
	const loginRes = await post(`cgi/login?${loginParams}`);
	const loginBody = await loginRes.text();
	console.log('login:', loginRes.status, 'cookies:', cookie.split('=')[0] || 'none');
	console.log('login body:', loginBody.slice(0, 300));

	const root = await fetch(`${host}/?_=${Date.now()}`, {
		headers: { ...headers, ...(cookie ? { Cookie: cookie } : {}) },
		tls,
	});
	const html = await root.text();
	const tokenMatch = html.match(/var token="([^"]+)";/);
	token = tokenMatch?.[1] ?? '';
	console.log('root:', root.status, 'bytes:', html.length, 'token:', token ? 'present' : 'missing');
	if (!token) return;

	const firmware = await act([
		{
			type: ACT.GET,
			oid: 'IGD_DEV_INFO',
			attrs: ['hardwareVersion', 'modelName', 'softwareVersion'],
		},
	]);
	console.log('firmware:', JSON.stringify(firmware.values));

	const lte = await act([
		{
			type: ACT.GET,
			oid: 'WAN_LTE_LINK_CFG',
			stack: '2,1,0,0,0,0',
			attrs: ['enable', 'connectStatus', 'networkType', 'roamingStatus', 'simStatus'],
		},
		{
			type: ACT.GET,
			oid: 'WAN_LTE_INTF_CFG',
			stack: '2,0,0,0,0,0',
			attrs: [
				'dataLimit',
				'enablePaymentDay',
				'curStatistics',
				'totalStatistics',
				'enableDataLimit',
				'limitation',
				'curRxSpeed',
				'curTxSpeed',
			],
		},
		{
			type: ACT.GET,
			oid: 'LTE_NET_STATUS',
			stack: '2,1,0,0,0,0',
			attrs: [
				'smsUnreadCount',
				'ussdStatus',
				'smsSendResult',
				'sigLevel',
				'rfInfoRsrp',
				'rfInfoRsrq',
				'rfInfoSnr',
			],
		},
		{
			type: ACT.GET,
			oid: 'LTE_PROF_STAT',
			stack: '2,1,0,0,0,0',
			attrs: ['spn', 'ispName'],
		},
	]);
	console.log('lte:', JSON.stringify(lte.values));

	const sms = await act([
		{ type: ACT.SET, oid: 'LTE_SMS_RECVMSGBOX', attrs: ['PageNumber=1'] },
		{
			type: ACT.GL,
			oid: 'LTE_SMS_RECVMSGENTRY',
			attrs: ['index', 'from', 'content', 'receivedTime', 'unread'],
		},
	]);
	const smsSlot = sms.values['1'];
	const smsRecords = Array.isArray(smsSlot) ? smsSlot : smsSlot ? [smsSlot] : [];
	const unreadSms = smsRecords.filter(
		(record) =>
			record && typeof record === 'object' && (record as Record<string, string>).unread === '1',
	).length;
	console.log(`sms: ${smsRecords.length} messages, ${unreadSms} unread`);

	await post('cgi/logout');
	console.log('logged out');
}

main().catch((err) => {
	console.error('probe failed:', err);
	process.exit(1);
});
