/**
 * Nobi Cryptographic Core - Authenticated Symmetric Cipher (AES-256-GCM)
 * Provides both confidentiality (encryption) and authenticity (integrity tag).
 */

import { toUint8Array, fromUint8Array, bytesToBase64, base64ToBytes, concatBuffers } from './utils.js';

const IV_LENGTH = 12; // 96-bit IV recommended by NIST for GCM mode

/**
 * Import raw 32-byte key material as a CryptoKey for AES-GCM
 */
export async function importSymmetricKey(rawKey) {
  const bytes = toUint8Array(rawKey);
  if (bytes.length !== 32) {
    throw new Error(`AES-256 requires 32-byte key, received ${bytes.length} bytes`);
  }
  return await globalThis.crypto.subtle.importKey(
    'raw',
    bytes,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypt plaintext using AES-256-GCM with a freshly generated random 96-bit IV.
 * Returns an envelope containing ciphertext and base64-encoded IV.
 */
export async function encryptSymmetric(key, plaintext, associatedData = null) {
  const subtleKey = key instanceof CryptoKey ? key : await importSymmetricKey(key);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const encodedPlaintext = toUint8Array(plaintext);

  const algorithm = {
    name: 'AES-GCM',
    iv: iv,
    tagLength: 128, // 128-bit authentication tag
  };

  if (associatedData) {
    algorithm.additionalData = toUint8Array(associatedData);
  }

  const encryptedBuffer = await globalThis.crypto.subtle.encrypt(
    algorithm,
    subtleKey,
    encodedPlaintext
  );

  return {
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encryptedBuffer))
  };
}

/**
 * Decrypt an AES-256-GCM ciphertext envelope.
 * Fails cryptographically if the data was tampered with in transit.
 */
export async function decryptSymmetric(key, envelope, associatedData = null) {
  const subtleKey = key instanceof CryptoKey ? key : await importSymmetricKey(key);
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.ciphertext);

  const algorithm = {
    name: 'AES-GCM',
    iv: iv,
    tagLength: 128
  };

  if (associatedData) {
    algorithm.additionalData = toUint8Array(associatedData);
  }

  const decryptedBuffer = await globalThis.crypto.subtle.decrypt(
    algorithm,
    subtleKey,
    ciphertext
  );

  return fromUint8Array(new Uint8Array(decryptedBuffer));
}
