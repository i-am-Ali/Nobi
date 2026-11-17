/**
 * Nobi Cryptographic Core - HKDF (HMAC-based Extract-and-Expand Key Derivation Function)
 * Conforms to RFC 5869 using SHA-256.
 */

import { toUint8Array } from './utils.js';

/**
 * Derive output key material (OKM) from input key material (IKM)
 * @param {Uint8Array|ArrayBuffer} ikm - Input Key Material
 * @param {Uint8Array|ArrayBuffer} salt - Salt value (optional, zero-filled if omitted)
 * @param {string|Uint8Array} info - Context / application info tag
 * @param {number} length - Desired output byte length (e.g., 32 for AES-256 or 64 for Double Ratchet steps)
 */
export async function hkdfDerive(ikm, salt = null, info = 'nobi-kdf', length = 64) {
  const ikmBytes = toUint8Array(ikm);
  const saltBytes = salt ? toUint8Array(salt) : new Uint8Array(32);
  const infoBytes = toUint8Array(info);

  // Import raw IKM as HKDF key material
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    ikmBytes,
    { name: 'HKDF' },
    false,
    ['deriveBits']
  );

  const derivedBits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: saltBytes,
      info: infoBytes
    },
    baseKey,
    length * 8 // bits
  );

  return new Uint8Array(derivedBits);
}

/**
 * Perform a single step of the Symmetric KDF Ratchet:
 * Takes a chain key, derives (newChainKey, messageKey).
 */
export async function ratchetChainStep(chainKey) {
  // Derive 64 bytes: first 32 bytes = next chain key, second 32 bytes = message encryption key
  const derived = await hkdfDerive(chainKey, null, 'nobi-ratchet-step', 64);
  const nextChainKey = derived.slice(0, 32);
  const messageKey = derived.slice(32, 64);
  return { nextChainKey, messageKey };
}
