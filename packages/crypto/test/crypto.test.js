import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateKeyPair,
  exportPublicKey,
  importPublicKey,
  encryptSymmetric,
  decryptSymmetric,
  hkdfDerive,
  generatePreKeyBundle,
  initiateSession,
  receiveSession,
  DoubleRatchetSession,
  constantTimeEqual
} from '../src/index.js';

test('Nobi Cryptographic Core - AES-256-GCM authenticated cipher', async () => {
  const secretKey = globalThis.crypto.getRandomValues(new Uint8Array(32));
  const plaintext = 'Secret message from Nubian unit 73';

  // 1. Encrypt
  const envelope = await encryptSymmetric(secretKey, plaintext);
  assert.ok(envelope.ciphertext);
  assert.ok(envelope.iv);

  // 2. Decrypt
  const decrypted = await decryptSymmetric(secretKey, envelope);
  assert.equal(decrypted, plaintext);

  // 3. Tamper detection: modifying a byte in the ciphertext must trigger a cryptographic authentication failure
  const tamperedEnvelope = {
    ...envelope,
    ciphertext: envelope.ciphertext.slice(0, -2) + 'AA'
  };
  await assert.rejects(async () => {
    await decryptSymmetric(secretKey, tamperedEnvelope);
  }, /operation failed/i);
});

test('Nobi Cryptographic Core - HKDF-SHA256 key derivation', async () => {
  const ikm = new TextEncoder().encode('initial-key-material');
  const salt = new TextEncoder().encode('nobi-salt');
  const derivedKey1 = await hkdfDerive(ikm, salt, 'context-1', 32);
  const derivedKey2 = await hkdfDerive(ikm, salt, 'context-1', 32);
  const derivedKeyDifferent = await hkdfDerive(ikm, salt, 'context-2', 32);

  assert.equal(derivedKey1.length, 32);
  assert.ok(constantTimeEqual(derivedKey1, derivedKey2));
  assert.equal(constantTimeEqual(derivedKey1, derivedKeyDifferent), false);
});

test('Nobi Cryptographic Core - Full X3DH Asynchronous Handshake (Alice & Bob)', async () => {
  // 1. Bob generates his long-term Identity Key and publishes a Pre-key bundle to the broker
  const bobIdentityKeyPair = await generateKeyPair();
  const bobBundle = await generatePreKeyBundle(bobIdentityKeyPair, 3);

  assert.ok(bobBundle.publicBundle.identityKey);
  assert.ok(bobBundle.publicBundle.signedPreKey);
  assert.equal(bobBundle.publicBundle.oneTimePreKeys.length, 3);

  // 2. Alice generates her Identity Key and initiates a session with Bob's public bundle
  const aliceIdentityKeyPair = await generateKeyPair();
  const aliceHandshake = await initiateSession(aliceIdentityKeyPair, bobBundle.publicBundle);

  assert.ok(aliceHandshake.rootKey);
  assert.ok(aliceHandshake.handshakeHeader);

  // 3. Bob receives Alice's handshake header and derives the shared root key
  const bobSession = await receiveSession(bobBundle.localKeys, aliceHandshake.handshakeHeader);

  // Both Alice and Bob MUST arrive at the exact same root key without transmitting it!
  assert.ok(constantTimeEqual(aliceHandshake.rootKey, bobSession.rootKey));
});

test('Nobi Cryptographic Core - Double Ratchet End-to-End messaging', async () => {
  // Setup X3DH keys
  const bobIdentityKeyPair = await generateKeyPair();
  const bobBundle = await generatePreKeyBundle(bobIdentityKeyPair, 1);
  const aliceIdentityKeyPair = await generateKeyPair();
  const aliceHandshake = await initiateSession(aliceIdentityKeyPair, bobBundle.publicBundle);
  const bobSessionResult = await receiveSession(bobBundle.localKeys, aliceHandshake.handshakeHeader);

  // Initialize Double Ratchet sessions
  const bobSignedPreKeyPublic = await importPublicKey(bobBundle.publicBundle.signedPreKey);
  const aliceRatchet = await DoubleRatchetSession.initAlice(aliceHandshake.rootKey, bobSignedPreKeyPublic);
  const bobRatchet = await DoubleRatchetSession.initBob(bobSessionResult.rootKey, bobBundle.localKeys.signedPreKey);

  // Alice encrypts first message
  const msg1Text = 'The Nubian code was transmitted at 14:00 hours.';
  const packet1 = await aliceRatchet.encrypt(msg1Text);

  // Bob decrypts first message
  const decrypted1 = await bobRatchet.decrypt(packet1);
  assert.equal(decrypted1, msg1Text);

  // Alice encrypts second message (symmetric ratchet advances forward)
  const msg2Text = 'Air defense positions confirmed.';
  const packet2 = await aliceRatchet.encrypt(msg2Text);

  // Bob decrypts second message
  const decrypted2 = await bobRatchet.decrypt(packet2);
  assert.equal(decrypted2, msg2Text);
});
