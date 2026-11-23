/**
 * Verify the TypeScript crypto against the router's own browser code.
 *
 * Loads the router's encrypt.js, tpEncrypt.js and cryptoJS.min.js from
 * /tmp/router-* (downloaded during API discovery) and compares the AES data
 * and RSA signature for a fixed test input.
 *
 * Usage: NODE_TLS_REJECT_UNAUTHORIZED=0 bun scripts/verify-crypto.ts
 */
import { createCipheriv, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const host = (process.env.ROUTER_HOST ?? 'https://192.168.1.1').replace(/\/$/, '');
const headers = {
  Referer: `${host}/`,
  'User-Agent':
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
};
const tls = { rejectUnauthorized: false };

const testUser = 'admin';
const testPass = 'test-password-123';
const key = '0123456789abcdef';
const iv = 'fedcba9876543210';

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

function localCrypto(nn: string, ee: string, seq: string) {
  const hash = createHash('md5').update(testUser + testPass).digest('hex');
  const cipher = createCipheriv('aes-128-cbc', Buffer.from(key), Buffer.from(iv));
  const data = Buffer.concat([
    cipher.update(`${testUser}\n${testPass}`, 'utf8'),
    cipher.final(),
  ]).toString('base64');
  const sign = rawRsa(
    `key=${key}&iv=${iv}&h=${hash}&s=${Number(seq) + data.length}`,
    nn,
    ee,
  );
  return { data, sign, hash };
}

function routerCrypto(nn: string, ee: string, seq: string) {
  const cryptoJs = readFileSync('/tmp/router-cryptoJS.min.js', 'utf8');
  const encryptJs = readFileSync('/tmp/router-encrypt.js', 'utf8');
  const tpEncryptJs = readFileSync('/tmp/router-tpEncrypt.js', 'utf8');
  const factory = new Function(
    '$',
    'jQuery',
    'CryptoJS',
    'navigator',
    'alert',
    'window',
    'document',
    'localStorage',
    'btoa',
    'atob',
    `${cryptoJs}\n${encryptJs}\nvar __$ = $;\n${tpEncryptJs}\nreturn { $: __$, CryptoJS };`,
  );
  const jq: Record<string, unknown> = { extend: (a: object, b: object) => Object.assign(a, b) };
  const win = { navigator: { appName: 'Netscape' }, crypto: globalThis.crypto };
  const result = factory(
    jq,
    jq,
    undefined,
    { appName: 'Netscape' },
    () => {},
    win,
    {},
    { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    globalThis.btoa,
    globalThis.atob,
  ) as {
    $: {
      encrypt: {
        encryptor: new () => {
          setSeq: (v: string) => void;
          setRSAKey: (nn: string, ee: string) => void;
          setHash: (u: string, p: string) => void;
          setAESStringKey: (v: string) => void;
          AESEncrypt: (data: string, isLogin: number) => { data: string; sign: string };
          getHash: () => string;
        };
      };
    };
  };
  const enc = new result.$.encrypt.encryptor();
  enc.setSeq(seq);
  enc.setRSAKey(nn, ee);
  enc.setHash(testUser, testPass);
  enc.setAESStringKey(`key=${key}&iv=${iv}`);
  const out = enc.AESEncrypt(`${testUser}\n${testPass}`, 1);
  return { data: out.data, sign: out.sign, hash: enc.getHash() };
}

async function main() {
  const parmRes = await fetch(`${host}/cgi/getParm`, { method: 'POST', headers, tls });
  const parm = (await parmRes.json()) as { nn: string; ee: string; seq: string };
  const local = localCrypto(parm.nn, parm.ee, parm.seq);
  const router = routerCrypto(parm.nn, parm.ee, parm.seq);
  console.log('hash match:', local.hash === router.hash);
  console.log('data match:', local.data === router.data);
  console.log('sign match:', local.sign === router.sign);
  if (local.sign !== router.sign) {
    console.log('local sign len:', local.sign.length, 'router sign len:', router.sign.length);
    console.log('local data len:', local.data.length, 'router data len:', router.data.length);
  }
}

main().catch((err) => {
  console.error('verify failed:', err);
  process.exit(1);
});
