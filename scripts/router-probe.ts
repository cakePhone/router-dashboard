/**
 * Router API probe.
 *
 * Logs in to the Mercusys MB115-4G and prints the authenticated UI surface.
 * Reads credentials from the environment (Bun loads .env automatically) and
 * never prints secrets.
 *
 * Usage: NODE_TLS_REJECT_UNAUTHORIZED=0 bun scripts/router-probe.ts
 */
import { createCipheriv, createHash, randomBytes } from 'node:crypto';

const host = process.env.ROUTER_HOST ?? 'https://192.168.1.1';
const user = process.env.ROUTER_USER ?? 'admin';
const pass = process.env.ROUTER_PASSWORD;

if (!pass) {
  console.error('ROUTER_PASSWORD is not set');
  process.exit(1);
}

const base = host.replace(/\/$/, '');
const headers = {
  Referer: `${base}/`,
  'User-Agent':
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
};
const tls = { rejectUnauthorized: false };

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

function rawRsa(text: string, nn: string, ee: string): string {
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
    out += modPow(m, e, n).toString(16).padStart(blockBytes * 2, '0');
  }
  return out;
}

async function main() {
  const parmRes = await fetch(`${base}/cgi/getParm`, { method: 'POST', headers, tls });
  const parm = (await parmRes.json()) as { nn: string; ee: string; seq: string };
  console.log('parm:', parmRes.status, 'nn bits:', parm.nn.length * 4, 'seq:', parm.seq);

  const key = randomBytes(16).toString('hex').slice(0, 16);
  const iv = randomBytes(16).toString('hex').slice(0, 16);
  const hash = createHash('md5').update(user + pass).digest('hex');
  const cipher = createCipheriv('aes-128-cbc', Buffer.from(key), Buffer.from(iv));
  const data = Buffer.concat([cipher.update(`${user}\n${pass}`, 'utf8'), cipher.final()]).toString(
    'base64',
  );
  const keyString = `key=${key}&iv=${iv}`;
  const signature = rawRsa(
    `${keyString}&h=${hash}&s=${Number(parm.seq) + data.length}`,
    parm.nn,
    parm.ee,
  );

  const loginUrl = `${base}/cgi/login?data=${encodeURIComponent(data)}&sign=${signature}&Action=1&LoginStatus=0`;
  const loginRes = await fetch(loginUrl, { method: 'POST', headers, tls });
  const loginBody = await loginRes.text();
  const setCookies = loginRes.headers.getSetCookie();
  console.log('login:', loginRes.status, 'cookies:', setCookies.map((c) => c.split('=')[0]));
  console.log('login body:', loginBody.slice(0, 500));

  const cookie = setCookies.map((c) => c.split(';')[0]).join('; ');
  const authed = { ...headers, Cookie: cookie };

  const busy = await (
    await fetch(`${base}/cgi/getBusy`, { method: 'POST', headers: authed, tls })
  ).text();
  console.log('busy:', busy);

  const root = await fetch(`${base}/`, { headers: authed, tls });
  const html = await root.text();
  console.log('root:', root.status, 'bytes:', html.length);
  console.log('title:', html.match(/<title>([^<]*)<\/title>/i)?.[1]);
  const scripts = [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]);
  console.log('scripts:', [...new Set(scripts)].join('\n  '));
  const links = [...html.matchAll(/href="([^"]+\.htm[l]?)"/g)].map((m) => m[1]);
  console.log('links:', [...new Set(links)].slice(0, 40).join('\n  '));
}

main().catch((err) => {
  console.error('probe failed:', err);
  process.exit(1);
});
