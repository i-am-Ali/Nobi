/**
 * Nobi Cryptographic Core - Asymmetric Keys & Pre-Key Bundle Generation
 * Implements Elliptic Curve Diffie-Hellman (ECDH) on P-256 / Curve25519 equivalent
 */

import { toUint8Array, bytesToBase64, base64ToBytes } from './utils.js';

/**
 * Generate an asymmetric Diffie-Hellman key pair
 */
export async function generateKeyPair() {
  return await globalThis.crypto.subtle.generateKey(
    {
      name: 'ECDH',
      namedCurve: 'P-256'
    },
    true,
    ['deriveBits', 'deriveKey']
  );
}

/**
 * Export a public key as raw bytes and base64
 */
export async function exportPublicKey(keyPairOrKey) {
  const publicKey = keyPairOrKey.publicKey || keyPairOrKey;
  const raw = await globalThis.crypto.subtle.exportKey('raw', publicKey);
  return {
    raw: new Uint8Array(raw),
    base64: bytesToBase64(new Uint8Array(raw))
  };
}

/**
 * Export a private key (for local secure storage in encrypted SQLCipher/IndexedDB)
 */
export async function exportPrivateKey(keyPairOrKey) {
  const privateKey = keyPairOrKey.privateKey || keyPairOrKey;
  const jwk = await globalThis.crypto.subtle.exportKey('jwk', privateKey);
  return jwk;
}

/**
 * Import a raw base64 or Uint8Array public key
 */
export async function importPublicKey(rawOrBase64) {
  const bytes = typeof rawOrBase64 === 'string' ? base64ToBytes(rawOrBase64) : toUint8Array(rawOrBase64);
  return await globalThis.crypto.subtle.importKey(
    'raw',
    bytes,
    {
      name: 'ECDH',
      namedCurve: 'P-256'
    },
    true,
    []
  );
}

/**
 * Import a private key from JWK
 */
export async function importPrivateKey(jwk) {
  return await globalThis.crypto.subtle.importKey(
    'jwk',
    jwk,
    {
      name: 'ECDH',
      namedCurve: 'P-256'
    },
    true,
    ['deriveBits', 'deriveKey']
  );
}

/**
 * Compute raw shared secret (Diffie-Hellman exchange)
 */
export async function diffieHellman(privateKey, peerPublicKey) {
  const sharedBits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'ECDH',
      public: peerPublicKey
    },
    privateKey,
    256 // 256 bits = 32 bytes
  );
  return new Uint8Array(sharedBits);
}

/**
 * Generate a complete Pre-Key Bundle for a user to upload to the Nobi broker
 */
export async function generatePreKeyBundle(identityKeyPair, oneTimePreKeysCount = 5) {
  const identityPublic = await exportPublicKey(identityKeyPair.publicKey);

  // Signed Pre-Key (medium-term key)
  const signedPreKeyPair = await generateKeyPair();
  const signedPreKeyPublic = await exportPublicKey(signedPreKeyPair.publicKey);

  // Pool of One-Time Pre-Keys
  const opkPairs = [];
  const opkPublics = [];

  for (let i = 0; i < oneTimePreKeysCount; i++) {
    const pair = await generateKeyPair();
    const pub = await exportPublicKey(pair.publicKey);
    opkPairs.push(pair);
    opkPublics.push({
      keyId: i + 1,
      publicKey: pub.base64
    });
  }

  return {
    // Public bundle uploaded to server
    publicBundle: {
      identityKey: identityPublic.base64,
      signedPreKey: signedPreKeyPublic.base64,
      oneTimePreKeys: opkPublics
    },
    // Private keys saved ONLY on the user's local device
    localKeys: {
      identity: identityKeyPair,
      signedPreKey: signedPreKeyPair,
      oneTimePreKeys: opkPairs
    }
  };
}
