/**
 * Login candidate probe.
 *
 * The router password in .env is wrapped in double quotes but contains inner
 * quote characters, which some dotenv parsers truncate. This script derives a
 * few plausible raw interpretations and tries them in order, printing only
 * labels and lengths (never the password).
 *
 * Usage: NODE_TLS_REJECT_UNAUTHORIZED=0 bun scripts/login-candidates.ts
 */
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';

const host = (process.env.ROUTER_HOST ?? 'https://192.168.1.1').replace(/\/$/, '');
const user = process.env.ROUTER_USER ?? 'admin';
const headers = {
  Referer: `${host}/`,
  'User-Agent':
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
};
const tls = { rejectUnauthorized: false };

function rawEnvValue(key: string): string | undefined {
  try {
    const line = readFileSync('.env', 'utf8')
      .split(/\r?\n/)
      .find((l) => l.startsWith(`${key}=`));
    return line?.slice(key.length + 1);
  } catch {
    return undefined;
  }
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

async function attempt(pass: string) {
  const parmRes = await fetch(`${host}/cgi/getParm`, { method: 'POST', headers, tls });
  const parm = (await parmRes.json()) as { nn: string; ee: string; seq: string };
  const key = randomBytes(16).toString('hex').slice(0, 16);
  const iv = randomBytes(16).toString('hex').slice(0, 16);
  const hash = createHash('md5').update(user + pass).digest('hex');
  const cipher = createCipheriv('aes-128-cbc', Buffer.from(key), Buffer.from(iv));
  const data = Buffer.concat([cipher.update(`${user}\n${pass}`, 'utf8'), cipher.final()]).toString(
    'base64',
  );
  const signature = rawRsa(
    `key=${key}&iv=${iv}&h=${hash}&s=${Number(parm.seq) + data.length}`,
    parm.nn,
    parm.ee,
  );
  const res = await fetch(
    `${host}/cgi/login?data=${encodeURIComponent(data)}&sign=${signature}&Action=1&LoginStatus=0`,
    { method: 'POST', headers, tls },
  );
  const body = await res.text();
  const cookies = res.headers.getSetCookie().map((c) => c.split(';')[0]);
  let ret: number | undefined;
  try {
    ret = (JSON.parse(body) as { ret?: number }).ret;
  } catch {
    // ignore
  }
  return { ret, body, cookie: cookies.join('; '), cookieNames: cookies.map((c) => c.split('=')[0]) };
}

async function main() {
  const raw = rawEnvValue('ROUTER_PASSWORD');
  if (!raw) throw new Error('ROUTER_PASSWORD not found in .env');

  const inner = raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw;
  const seen = new Set<string>();
  const candidates: Array<[string, string]> = [];
  for (const [label, value] of [
    ['strip-outer', inner],
    ['unescape', inner.replace(/\\(["\\])/g, '$1')],
    ['raw', raw],
    ['no-quotes', raw.replace(/"/g, '')],
  ] as Array<[string, string]>) {
    if (!seen.has(value)) {
      seen.add(value);
      candidates.push([label, value]);
    }
  }

  for (const [label, value] of candidates) {
    const result = await attempt(value);
    console.log(`${label}: len=${value.length} ret=${result.ret} cookies=${result.cookieNames.join(',')}`);
    if (result.ret === 0) {
      console.log('success body:', result.body.slice(0, 300));
      const root = await fetch(`${host}/`, { headers: { ...headers, Cookie: result.cookie }, tls });
      const html = await root.text();
      console.log('root:', root.status, 'bytes:', html.length);
      const scripts = [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]);
      console.log('scripts:', [...new Set(scripts)].join('\n  '));
      const busy = await (
        await fetch(`${host}/cgi/getBusy`, { method: 'POST', headers: { ...headers, Cookie: result.cookie }, tls })
      ).text();
      console.log('busy:', busy);
      return;
    }
  }
  console.log('no candidate succeeded');
}

main().catch((err) => {
  console.error('probe failed:', err);
  process.exit(1);
});
