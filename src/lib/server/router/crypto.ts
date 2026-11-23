import { createCipheriv, createDecipheriv, createHash } from 'node:crypto';

export interface SessionKeys {
	key: string;
	iv: string;
}

const RSA_BLOCK_BYTES = 64;

export function createSessionKeys(): SessionKeys {
	// The router's genKey builds 16 digit keys from the current timestamp and a
	// random numeric suffix. The login handler treats them as numeric session
	// keys, so hex values containing letters are rejected even with the correct
	// password.
	const timestamp = String(Date.now());
	const suffix = () => String(Math.floor(Math.random() * 900_000_000) + 100_000_000);

	return {
		key: `${timestamp}${suffix()}`.slice(0, 16),
		iv: `${timestamp}${suffix()}`.slice(0, 16),
	};
}

export function md5Hex(value: string): string {
	return createHash('md5').update(value, 'utf8').digest('hex');
}

export function aesEncrypt(keys: SessionKeys, plaintext: string): string {
	const cipher = createCipheriv(
		'aes-128-cbc',
		Buffer.from(keys.key, 'utf8'),
		Buffer.from(keys.iv, 'utf8'),
	);
	return Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]).toString('base64');
}

export function aesDecrypt(keys: SessionKeys, ciphertext: string): string {
	const decipher = createDecipheriv(
		'aes-128-cbc',
		Buffer.from(keys.key, 'utf8'),
		Buffer.from(keys.iv, 'utf8'),
	);
	return Buffer.concat([
		decipher.update(Buffer.from(ciphertext.trim(), 'base64')),
		decipher.final(),
	]).toString('utf8');
}

export function modPow(baseValue: bigint, exponent: bigint, modulus: bigint): bigint {
	let result = 1n;
	let base = baseValue % modulus;
	let exp = exponent;

	while (exp > 0n) {
		if (exp & 1n) result = (result * base) % modulus;
		base = (base * base) % modulus;
		exp >>= 1n;
	}

	return result;
}

/**
 * The router's RSA signature is not PKCS#1. It splits the input into 64-byte
 * blocks and runs raw RSA on each one. The last block is zero-padded on the
 * right (least-significant bytes), matching the browser's nopadding() helper.
 */
export function rawRsaEncrypt(text: string, nn: string, ee: string): string {
	if (!/^[0-9a-f]+$/i.test(nn) || nn.length % 2 !== 0) {
		throw new Error('Invalid RSA modulus');
	}
	if (!/^[0-9a-f]+$/i.test(ee)) {
		throw new Error('Invalid RSA exponent');
	}

	const modulus = BigInt(`0x${nn}`);
	const exponent = BigInt(`0x${ee}`);
	const blockBytes = nn.length / 2 || RSA_BLOCK_BYTES;
	const bytes = Buffer.from(text, 'utf8');
	let signature = '';

	for (let offset = 0; offset < bytes.length; offset += blockBytes) {
		const block = Buffer.alloc(blockBytes);
		bytes.copy(block, 0, offset, Math.min(offset + blockBytes, bytes.length));

		let message = 0n;
		for (const byte of block) message = (message << 8n) | BigInt(byte);

		signature += modPow(message, exponent, modulus)
			.toString(16)
			.padStart(blockBytes * 2, '0');
	}

	return signature;
}

export function loginSignature(
	keys: SessionKeys,
	hash: string,
	seq: number,
	dataLength: number,
	nn: string,
	ee: string,
): string {
	const input = `key=${keys.key}&iv=${keys.iv}&h=${hash}&s=${seq + dataLength}`;
	return rawRsaEncrypt(input, nn, ee);
}

export function requestSignature(
	hash: string,
	seq: number,
	dataLength: number,
	nn: string,
	ee: string,
): string {
	return rawRsaEncrypt(`h=${hash}&s=${seq + dataLength}`, nn, ee);
}
