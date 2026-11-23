import { describe, expect, it } from 'vite-plus/test';
import {
	aesDecrypt,
	aesEncrypt,
	createSessionKeys,
	loginSignature,
	md5Hex,
	modPow,
	rawRsaEncrypt,
	requestSignature,
	type SessionKeys,
} from './crypto';

const VECTOR = {
	nn: '9BC605FB16DED8BEED276A77A98FCB12C5D5C5A2D5368207CA1ABF259992C0529FC48D598C27CC137D8657032D702FD5C4B66FA05FFE982C2A08C4A8B6FF9E49',
	ee: '010001',
	seq: 500917512,
	keys: { key: '0123456789abcdef', iv: 'fedcba9876543210' } satisfies SessionKeys,
	user: 'admin',
	pass: 'test-password-123',
	hash: 'f662c07b034f10b9eb7d03bc497e3199',
	data: 'uIvWlQ93J49GfGZXx+TaLtIQQSF3CauWcCidQXf60wM=',
	loginSign:
		'4e11de0af56a5a2e348226f987e94d2083a8ff66ef38c42aa9e6b6054568bb92689e8ff386bce15cca7e1795b9960c701dded21cc79984b5f189576d2bbe2165000704ade27a9d7139c402f5afe6f53ed136ed6798fc2b2801f7c4920d1735951f83225b81d4ffefbb4a7eae130c3033bf2e2519473e01d072c13db793cc99a1',
	actSign:
		'6704bf0d1cb4e53e8fd4f7372f6b5651086a87079acb3965e412d5bdf78aedc0320444a430b559fb6d1158c4270efe64ffa1a9e3aa71c6b40f52e896c15f1965',
};

describe('router crypto', () => {
	it('matches a known MD5 vector', () => {
		expect(md5Hex('abc')).toBe('900150983cd24fb0d6963f7d28e17f72');
	});

	it('generates 16 digit session keys like the router', () => {
		const keys = createSessionKeys();

		expect(keys.key).toMatch(/^\d{16}$/);
		expect(keys.iv).toMatch(/^\d{16}$/);
	});

	it('matches the router hash for the test credentials', () => {
		expect(md5Hex(VECTOR.user + VECTOR.pass)).toBe(VECTOR.hash);
	});

	it('matches the router AES ciphertext', () => {
		expect(aesEncrypt(VECTOR.keys, `${VECTOR.user}\n${VECTOR.pass}`)).toBe(VECTOR.data);
	});

	it('round-trips AES', () => {
		const plaintext = 'a value with accents: olá, ação, 日本語';
		expect(aesDecrypt(VECTOR.keys, aesEncrypt(VECTOR.keys, plaintext))).toBe(plaintext);
	});

	it('matches the router login signature', () => {
		expect(
			loginSignature(
				VECTOR.keys,
				VECTOR.hash,
				VECTOR.seq,
				VECTOR.data.length,
				VECTOR.nn,
				VECTOR.ee,
			),
		).toBe(VECTOR.loginSign);
	});

	it('matches the router act signature', () => {
		expect(
			requestSignature(VECTOR.hash, VECTOR.seq, VECTOR.data.length, VECTOR.nn, VECTOR.ee),
		).toBe(VECTOR.actSign);
	});

	it('zero-pads the final RSA block on the right', () => {
		const signature = rawRsaEncrypt('A'.repeat(65), VECTOR.nn, VECTOR.ee);
		expect(signature).toHaveLength(256);

		const modulus = BigInt(`0x${VECTOR.nn}`);
		const exponent = BigInt(`0x${VECTOR.ee}`);
		const block = new Uint8Array(64);
		block[0] = 65;

		let message = 0n;
		for (const byte of block) message = (message << 8n) | BigInt(byte);

		const expected = modPow(message, exponent, modulus).toString(16).padStart(128, '0');
		expect(signature.slice(128)).toBe(expected);
	});
});
