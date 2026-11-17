/**
 * Nobi Cryptographic Core - The Double Ratchet Algorithm
 * Provides Forward Secrecy & Break-in Recovery (Post-Compromise Security)
 */

import { generateKeyPair, exportPublicKey, importPublicKey, diffieHellman } from './keys.js';
import { hkdfDerive, ratchetChainStep } from './kdf.js';
import { encryptSymmetric, decryptSymmetric } from './cipher.js';

export class DoubleRatchetSession {
  /**
   * Initialize a new Double Ratchet state.
   */
  constructor({ isAlice, rootKey, peerDHKey = null, ourDHKeyPair = null }) {
    this.isAlice = isAlice;
    this.rootKey = rootKey;
    this.ourDHKeyPair = ourDHKeyPair;
    this.peerDHPublicKey = peerDHKey;

    // Symmetric chain keys
    this.sendChainKey = null;
    this.recvChainKey = null;

    // Counters
    this.sendCount = 0;
    this.recvCount = 0;
  }

  /**
   * Factory method to initialize Alice's ratchet session after X3DH
   */
  static async initAlice(rootKey, bobPublicDHKey) {
    const ourDHKeyPair = await generateKeyPair();
    const session = new DoubleRatchetSession({
      isAlice: true,
      rootKey,
      peerDHKey: bobPublicDHKey,
      ourDHKeyPair
    });

    // Alice performs initial DH step with Bob's DH key
    const dhSecret = await diffieHellman(ourDHKeyPair.privateKey, bobPublicDHKey);
    const derived = await hkdfDerive(dhSecret, session.rootKey, 'nobi-ratchet-root', 64);
    session.rootKey = derived.slice(0, 32);
    session.sendChainKey = derived.slice(32, 64);

    return session;
  }

  /**
   * Factory method to initialize Bob's ratchet session after X3DH
   */
  static async initBob(rootKey, ourDHKeyPair) {
    return new DoubleRatchetSession({
      isAlice: false,
      rootKey,
      peerDHKey: null,
      ourDHKeyPair
    });
  }

  /**
   * Encrypt a message under the current ratchet state.
   */
  async encrypt(plaintext) {
    if (!this.sendChainKey) {
      throw new Error('Send chain key is not initialized');
    }

    // Step symmetric send ratchet
    const { nextChainKey, messageKey } = await ratchetChainStep(this.sendChainKey);
    this.sendChainKey = nextChainKey;

    // Encrypt payload with derived message key
    const envelope = await encryptSymmetric(messageKey, plaintext);
    const ourPublicKey = await exportPublicKey(this.ourDHKeyPair.publicKey);

    const messageIndex = this.sendCount++;

    return {
      header: {
        dhPublicKey: ourPublicKey.base64,
        sequenceNumber: messageIndex
      },
      envelope
    };
  }

  /**
   * Decrypt an incoming message and perform DH ratchet if a new public key is presented.
   */
  async decrypt(packet) {
    const { header, envelope } = packet;
    const incomingPeerDHPublicKey = await importPublicKey(header.dhPublicKey);

    // Check if peer sent a new DH public key (triggers asymmetric DH Ratchet step)
    if (!this.peerDHPublicKey || !this.recvChainKey) {
      await this.dhRatchetStep(incomingPeerDHPublicKey);
    }

    // Step symmetric receive ratchet
    const { nextChainKey, messageKey } = await ratchetChainStep(this.recvChainKey);
    this.recvChainKey = nextChainKey;
    this.recvCount++;

    // Decrypt payload
    const plaintext = await decryptSymmetric(messageKey, envelope);
    return plaintext;
  }

  /**
   * Perform an asymmetric Diffie-Hellman ratchet step
   */
  async dhRatchetStep(newPeerPublicKey) {
    this.peerDHPublicKey = newPeerPublicKey;

    // 1. Derive receiving chain from (ourDHKeyPair.privateKey, newPeerPublicKey)
    const dhRecvSecret = await diffieHellman(this.ourDHKeyPair.privateKey, newPeerPublicKey);
    const recvDerived = await hkdfDerive(dhRecvSecret, this.rootKey, 'nobi-ratchet-root', 64);
    this.rootKey = recvDerived.slice(0, 32);
    this.recvChainKey = recvDerived.slice(32, 64);

    // 2. Generate a fresh new DH key pair for our future transmissions
    this.ourDHKeyPair = await generateKeyPair();

    // 3. Derive sending chain from (new ourDHKeyPair.privateKey, newPeerPublicKey)
    const dhSendSecret = await diffieHellman(this.ourDHKeyPair.privateKey, newPeerPublicKey);
    const sendDerived = await hkdfDerive(dhSendSecret, this.rootKey, 'nobi-ratchet-root', 64);
    this.rootKey = sendDerived.slice(0, 32);
    this.sendChainKey = sendDerived.slice(32, 64);
  }
}
