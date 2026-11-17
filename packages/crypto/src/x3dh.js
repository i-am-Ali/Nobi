/**
 * Nobi Cryptographic Core - Extended Triple Diffie-Hellman (X3DH) Protocol
 * Implements asynchronous mutual agreement for E2EE session setup.
 */

import { generateKeyPair, exportPublicKey, importPublicKey, diffieHellman } from './keys.js';
import { hkdfDerive } from './kdf.js';
import { concatBuffers } from './utils.js';

/**
 * Alice initiates a secure cryptographic session with Bob using Bob's public pre-key bundle.
 */
export async function initiateSession(aliceIdentityKeyPair, bobPublicBundle) {
  // Alice generates an ephemeral key pair for this specific handshake
  const aliceEphemeralKeyPair = await generateKeyPair();

  // Import Bob's public keys
  const bobIdentityKey = await importPublicKey(bobPublicBundle.identityKey);
  const bobSignedPreKey = await importPublicKey(bobPublicBundle.signedPreKey);
  
  const opkEntry = bobPublicBundle.oneTimePreKeys && bobPublicBundle.oneTimePreKeys.length > 0
    ? bobPublicBundle.oneTimePreKeys[0]
    : null;
  const bobOneTimePreKey = opkEntry ? await importPublicKey(opkEntry.publicKey) : null;

  // Perform Triple (or Quadruple) Diffie-Hellman calculations
  // DH1 = DH(IK_Alice_priv, SPK_Bob_pub)
  const dh1 = await diffieHellman(aliceIdentityKeyPair.privateKey, bobSignedPreKey);
  // DH2 = DH(EK_Alice_priv, IK_Bob_pub)
  const dh2 = await diffieHellman(aliceEphemeralKeyPair.privateKey, bobIdentityKey);
  // DH3 = DH(EK_Alice_priv, SPK_Bob_pub)
  const dh3 = await diffieHellman(aliceEphemeralKeyPair.privateKey, bobSignedPreKey);

  let masterSecretInput;
  if (bobOneTimePreKey) {
    // DH4 = DH(EK_Alice_priv, OPK_Bob_pub)
    const dh4 = await diffieHellman(aliceEphemeralKeyPair.privateKey, bobOneTimePreKey);
    masterSecretInput = concatBuffers(dh1, dh2, dh3, dh4);
  } else {
    masterSecretInput = concatBuffers(dh1, dh2, dh3);
  }

  // Derive master root key (32 bytes)
  const rootKey = await hkdfDerive(masterSecretInput, null, 'nobi-x3dh-master-key', 32);

  const aliceEphemeralPublic = await exportPublicKey(aliceEphemeralKeyPair.publicKey);
  const aliceIdentityPublic = await exportPublicKey(aliceIdentityKeyPair.publicKey);

  return {
    rootKey,
    // Header transmitted with Alice's first message to Bob
    handshakeHeader: {
      senderIdentityKey: aliceIdentityPublic.base64,
      ephemeralKey: aliceEphemeralPublic.base64,
      usedOneTimePreKeyId: opkEntry ? opkEntry.keyId : null
    }
  };
}

/**
 * Bob receives Alice's handshake header and derives the identical master root key using his private keys.
 */
export async function receiveSession(bobLocalKeys, handshakeHeader) {
  // Import Alice's keys
  const aliceIdentityKey = await importPublicKey(handshakeHeader.senderIdentityKey);
  const aliceEphemeralKey = await importPublicKey(handshakeHeader.ephemeralKey);

  // DH1 = DH(SPK_Bob_priv, IK_Alice_pub)
  const dh1 = await diffieHellman(bobLocalKeys.signedPreKey.privateKey, aliceIdentityKey);
  // DH2 = DH(IK_Bob_priv, EK_Alice_pub)
  const dh2 = await diffieHellman(bobLocalKeys.identity.privateKey, aliceEphemeralKey);
  // DH3 = DH(SPK_Bob_priv, EK_Alice_pub)
  const dh3 = await diffieHellman(bobLocalKeys.signedPreKey.privateKey, aliceEphemeralKey);

  let masterSecretInput;
  if (handshakeHeader.usedOneTimePreKeyId != null) {
    // Locate the used one-time pre-key in Bob's local store
    const opkIndex = handshakeHeader.usedOneTimePreKeyId - 1;
    const opkPair = bobLocalKeys.oneTimePreKeys[opkIndex] || bobLocalKeys.oneTimePreKeys[0];
    const dh4 = await diffieHellman(opkPair.privateKey, aliceEphemeralKey);
    masterSecretInput = concatBuffers(dh1, dh2, dh3, dh4);
  } else {
    masterSecretInput = concatBuffers(dh1, dh2, dh3);
  }

  // Derive the identical master root key (32 bytes)
  const rootKey = await hkdfDerive(masterSecretInput, null, 'nobi-x3dh-master-key', 32);

  return {
    rootKey
  };
}
