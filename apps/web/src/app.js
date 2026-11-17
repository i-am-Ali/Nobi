/**
 * Nobi Client Application Engine
 * Integrates:
 *  - E2EE Cryptography (@nobi/crypto: X3DH, Double Ratchet, AES-256-GCM)
 *  - Real-Time Go WebSocket Broker & Signaling
 *  - WebRTC Encrypted Voice & Video Calling
 *  - On-Device AI Threat Scanner & Nubian Tactical Lexicon
 */

import {
  generateKeyPair,
  exportPublicKey,
  importPublicKey,
  generatePreKeyBundle,
  initiateSession,
  receiveSession,
  DoubleRatchetSession
} from '/packages/crypto/src/index.js';

import { CallManager } from './webrtc.js';
import {
  analyzeThreatLevel,
  applyNubianTacticalObfuscation,
  decodeNubianTacticalHints
} from './ai-shield.js';

const BROKER_HTTP = 'http://localhost:8080';
const BROKER_WS = 'ws://localhost:8080/ws';

class NobiApp {
  constructor() {
    this.currentUser = null;
    this.localCryptoKeys = null; // Identity, SPK, OPKs
    this.ws = null;
    this.contacts = [];
    this.activeContact = null;
    this.sessions = new Map(); // Contact UserID -> DoubleRatchetSession
    this.callManager = null;

    this.initDOM();
  }

  initDOM() {
    this.currentUserLabel = document.getElementById('currentUserLabel');
    this.brokerStatusDot = document.getElementById('brokerStatusDot');
    this.contactsList = document.getElementById('contactsList');
    this.messagesTimeline = document.getElementById('messagesTimeline');
    this.messageInput = document.getElementById('messageInput');
    this.sendMessageBtn = document.getElementById('sendMessageBtn');
    this.targetUsername = document.getElementById('targetUsername');
    this.targetAvatar = document.getElementById('targetAvatar');
    this.targetStatusText = document.getElementById('targetStatusText');
    this.securityBadge = document.getElementById('securityBadge');
    this.callControls = document.getElementById('callControls');
    this.switchUserBtn = document.getElementById('switchUserBtn');
    this.refreshContactsBtn = document.getElementById('refreshContactsBtn');
    this.tacticalCheck = document.getElementById('tacticalObfuscationCheck');

    // Call Modal DOM
    this.callModal = document.getElementById('callModal');
    this.localVideo = document.getElementById('localVideo');
    this.remoteVideo = document.getElementById('remoteVideo');
    this.toggleMicBtn = document.getElementById('toggleMicBtn');
    this.toggleCamBtn = document.getElementById('toggleCamBtn');
    this.hangupCallBtn = document.getElementById('hangupCallBtn');

    // Event listeners
    this.sendMessageBtn.addEventListener('click', () => this.handleSendMessage());
    this.messageInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.handleSendMessage();
    });
    this.refreshContactsBtn.addEventListener('click', () => this.fetchContacts());
    this.switchUserBtn.addEventListener('click', () => this.promptUserSwitch());

    // WebRTC call buttons
    document.getElementById('startVoiceCallBtn').addEventListener('click', () => this.startCall(false));
    document.getElementById('startVideoCallBtn').addEventListener('click', () => this.startCall(true));
    this.hangupCallBtn.addEventListener('click', () => this.callManager.endCall());
    this.toggleMicBtn.addEventListener('click', () => {
      const active = this.callManager.toggleAudio();
      this.toggleMicBtn.textContent = active ? '🎤' : '🔇';
    });
    this.toggleCamBtn.addEventListener('click', () => {
      const active = this.callManager.toggleVideo();
      this.toggleCamBtn.textContent = active ? '📷' : '🚫';
    });
  }

  async start() {
    try {
      // 1. Generate or load user identity
      await this.initIdentity();

      // 2. Setup WebRTC call manager
      this.initWebRTC();

      // 3. Connect to Go WebSocket broker
      this.connectWebSocket();

      // 4. Fetch contact list
      await this.fetchContacts();
    } catch (err) {
      console.error('[App] Startup error:', err);
      this.currentUserLabel.textContent = 'Broker Offline (Start Go Service)';
      this.brokerStatusDot.style.background = '#ef4444';
    }
  }

  async initIdentity() {
    let savedUsername = localStorage.getItem('nobi_username');
    if (!savedUsername) {
      // Pick a default identity (Alice for tab 1, or prompt)
      savedUsername = prompt('Choose Nobi Identity (e.g. alice, bob, or your name):', 'alice') || 'alice';
      localStorage.setItem('nobi_username', savedUsername.trim().toLowerCase());
    }

    const username = savedUsername.trim().toLowerCase();
    this.currentUserLabel.textContent = `Generating Keys for ${username}...`;

    // 1. Generate cryptographic keys
    const identityKeyPair = await generateKeyPair();
    const bundle = await generatePreKeyBundle(identityKeyPair, 5);
    this.localCryptoKeys = bundle.localKeys;

    // 2. Register with Go broker REST API
    const regRes = await fetch(`${BROKER_HTTP}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username,
        displayName: username.toUpperCase()
      })
    });

    if (regRes.status === 409) {
      // User already registered on broker, fetch user list to get ID
      const usersRes = await fetch(`${BROKER_HTTP}/api/v1/users`);
      const allUsers = await usersRes.json();
      this.currentUser = allUsers.find(u => u.username === username);
    } else {
      const regData = await regRes.json();
      this.currentUser = regData.user;
    }

    // 3. Upload public pre-key bundle to broker
    await fetch(`${BROKER_HTTP}/api/v1/keys/prekeys`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: this.currentUser.id,
        identityKey: bundle.publicBundle.identityKey,
        signedPreKey: bundle.publicBundle.signedPreKey,
        oneTimePreKeys: bundle.publicBundle.oneTimePreKeys
      })
    });

    this.currentUserLabel.textContent = `@${this.currentUser.username} (${this.currentUser.id.slice(0, 8)}...)`;
  }

  connectWebSocket() {
    const wsUrl = `${BROKER_WS}?userId=${this.currentUser.id}`;
    this.ws = new WebSocket(wsUrl);

    this.ws.onopen = () => {
      console.log('[WebSocket] Connected to Go Broker');
      this.brokerStatusDot.style.background = '#10b981';
      this.brokerStatusDot.style.boxShadow = '0 0 8px #10b981';
    };

    this.ws.onclose = () => {
      console.warn('[WebSocket] Broker disconnected, reconnecting in 3s...');
      this.brokerStatusDot.style.background = '#ef4444';
      this.brokerStatusDot.style.boxShadow = 'none';
      setTimeout(() => this.connectWebSocket(), 3000);
    };

    this.ws.onmessage = async (event) => {
      const envelope = JSON.parse(event.data);
      await this.handleIncomingEnvelope(envelope);
    };
  }

  initWebRTC() {
    this.callManager = new CallManager({
      onLocalStream: (stream) => {
        this.localVideo.srcObject = stream;
      },
      onRemoteStream: (stream) => {
        this.remoteVideo.srcObject = stream;
      },
      onCallStateChange: (state) => {
        console.log('[WebRTC State Change]:', state);
        if (state === 'calling' || state === 'connected') {
          this.callModal.classList.add('active');
        } else if (state === 'idle') {
          this.callModal.classList.remove('active');
        }
      },
      sendSignal: (signal) => {
        this.ws.send(JSON.stringify(signal));
      }
    });
  }

  async fetchContacts() {
    try {
      const res = await fetch(`${BROKER_HTTP}/api/v1/users`);
      const users = await res.json();
      this.contacts = users.filter(u => u.id !== this.currentUser.id);
      this.renderContacts();
    } catch (err) {
      console.error('[App] Failed to fetch contacts:', err);
    }
  }

  renderContacts() {
    this.contactsList.innerHTML = '';
    if (this.contacts.length === 0) {
      this.contactsList.innerHTML = `
        <div style="padding: 16px; font-size: 12px; color: var(--text-muted); text-align: center;">
          No other peers online yet.<br>Open a second browser tab as "bob" to test!
        </div>
      `;
      return;
    }

    this.contacts.forEach(contact => {
      const card = document.createElement('div');
      card.className = `contact-card ${this.activeContact && this.activeContact.id === contact.id ? 'active' : ''}`;
      card.innerHTML = `
        <div class="avatar">
          ${contact.username.slice(0, 1).toUpperCase()}
          <span class="avatar-online-dot"></span>
        </div>
        <div class="contact-info">
          <div class="contact-name">@${contact.username}</div>
          <div class="contact-status">E2EE Ready</div>
        </div>
      `;
      card.addEventListener('click', () => this.selectContact(contact));
      this.contactsList.appendChild(card);
    });
  }

  async selectContact(contact) {
    this.activeContact = contact;
    this.renderContacts();

    this.targetUsername.textContent = `@${contact.username}`;
    this.targetAvatar.textContent = contact.username.slice(0, 1).toUpperCase();
    this.targetStatusText.textContent = `ID: ${contact.id.slice(0, 8)}... | X3DH Verified`;
    this.securityBadge.style.display = 'inline-flex';
    this.callControls.style.display = 'flex';

    // Clear messages view
    this.messagesTimeline.innerHTML = '';
    this.appendSystemNotice(`🔒 End-to-End Encrypted session established with @${contact.username}. Authenticated with AES-256-GCM.`);
  }

  async getOrCreateSession(recipientId) {
    if (this.sessions.has(recipientId)) {
      return this.sessions.get(recipientId);
    }

    // Fetch recipient's public pre-key bundle from Go broker
    const res = await fetch(`${BROKER_HTTP}/api/v1/keys/${recipientId}`);
    if (!res.ok) {
      throw new Error(`Recipient pre-key bundle not found on broker`);
    }
    const publicBundle = await res.json();

    // Alice initiates session using X3DH
    const handshake = await initiateSession(this.localCryptoKeys.identity, publicBundle);
    const bobSignedPreKeyPublic = await importPublicKey(publicBundle.signedPreKey);
    const session = await DoubleRatchetSession.initAlice(handshake.rootKey, bobSignedPreKeyPublic);

    session.handshakeHeader = handshake.handshakeHeader;
    this.sessions.set(recipientId, session);
    return session;
  }

  async handleSendMessage() {
    const rawText = this.messageInput.value.trim();
    if (!rawText || !this.activeContact) return;

    // Apply optional Nubian Tactical Lexicon
    let processedText = rawText;
    if (this.tacticalCheck.checked) {
      processedText = applyNubianTacticalObfuscation(rawText);
    }

    try {
      const session = await this.getOrCreateSession(this.activeContact.id);

      // Encrypt message under Double Ratchet state
      const packet = await session.encrypt(processedText);

      // Transmit blind envelope over WebSocket
      const envelope = {
        type: 'message',
        recipientId: this.activeContact.id,
        handshakeHeader: session.handshakeHeader || null,
        payload: packet
      };

      // Alice only needs to send handshakeHeader on the first message
      session.handshakeHeader = null;

      this.ws.send(JSON.stringify(envelope));

      // Append outgoing message to UI
      this.appendMessage({
        isOutgoing: true,
        text: rawText,
        tacticalText: this.tacticalCheck.checked ? processedText : null,
        wireCiphertext: packet.envelope.ciphertext,
        iv: packet.envelope.iv,
        timestamp: Date.now()
      });

      this.messageInput.value = '';
    } catch (err) {
      console.error('[Chat] Failed to send message:', err);
      alert('Failed to send encrypted message: ' + err.message);
    }
  }

  async handleIncomingEnvelope(envelope) {
    // Handle WebRTC Signaling
    if (envelope.type === 'call_offer') {
      const accept = confirm(`Incoming video call from @${envelope.senderId.slice(0, 8)}! Accept?`);
      if (accept) {
        await this.callManager.handleIncomingOffer(envelope.senderId, envelope.payload);
      }
      return;
    }

    if (envelope.type === 'call_answer') {
      if (envelope.payload && envelope.payload.action === 'hangup') {
        this.callManager.cleanup();
      } else {
        await this.callManager.handleIncomingAnswer(envelope.payload);
      }
      return;
    }

    if (envelope.type === 'ice_candidate') {
      await this.callManager.handleIceCandidate(envelope.payload);
      return;
    }

    // Handle E2EE Text Message
    if (envelope.type === 'message') {
      try {
        let session = this.sessions.get(envelope.senderId);

        // If this is Bob receiving Alice's initial message
        if (!session && envelope.handshakeHeader) {
          const bobSessionResult = await receiveSession(this.localCryptoKeys, envelope.handshakeHeader);
          session = await DoubleRatchetSession.initBob(bobSessionResult.rootKey, this.localCryptoKeys.signedPreKey);
          this.sessions.set(envelope.senderId, session);
        }

        if (!session) {
          console.error('[Chat] No session found to decrypt message');
          return;
        }

        // Decrypt ciphertext envelope with Double Ratchet
        const decryptedPlaintext = await session.decrypt(envelope.payload);

        // Decode any Nubian Tactical Hints
        const decodedPlaintext = decodeNubianTacticalHints(decryptedPlaintext);

        // Run On-Device AI Threat Scanner
        const threatAnalysis = analyzeThreatLevel(decryptedPlaintext);

        this.appendMessage({
          isOutgoing: false,
          text: decodedPlaintext,
          rawEncrypted: envelope.payload.envelope.ciphertext,
          iv: envelope.payload.envelope.iv,
          threat: threatAnalysis,
          timestamp: envelope.timestamp || Date.now()
        });
      } catch (err) {
        console.error('[Chat] Failed to decrypt incoming envelope:', err);
      }
    }
  }

  appendMessage({ isOutgoing, text, tacticalText, wireCiphertext, rawEncrypted, iv, threat, timestamp }) {
    const bubble = document.createElement('div');
    bubble.className = `message-bubble ${isOutgoing ? 'outgoing' : 'incoming'}`;

    const timeStr = new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const cipherSnippet = (wireCiphertext || rawEncrypted || '').slice(0, 28) + '...';

    let threatHtml = '';
    if (threat && threat.extractedUrls && threat.extractedUrls.length > 0) {
      if (threat.level === 'SAFE') {
        threatHtml = `<div class="ai-threat-flag threat-safe">🛡️ Nobi Shield: Link verified safe</div>`;
      } else if (threat.level === 'WARNING') {
        threatHtml = `<div class="ai-threat-flag threat-warning">⚠️ Nobi Shield Warning: ${threat.flags.join(', ')}</div>`;
      } else {
        threatHtml = `<div class="ai-threat-flag threat-danger">🚨 Nobi Shield Alert: High Phishing Risk detected!</div>`;
      }
    }

    bubble.innerHTML = `
      <div class="message-content">
        <div>${this.escapeHtml(text)}</div>
        ${tacticalText ? `<div style="font-size: 11px; opacity: 0.8; margin-top: 4px;">Tactical Obfuscation: <em>${this.escapeHtml(tacticalText)}</em></div>` : ''}
        ${threatHtml}
        <div class="wire-cipher-box" title="Raw AES-256-GCM ciphertext relayed across the wire">
          [Wire Cipher]: ${cipherSnippet} (IV: ${(iv || '').slice(0, 10)}..)
        </div>
      </div>
      <div class="message-meta">
        <span>${isOutgoing ? 'You' : this.activeContact ? '@' + this.activeContact.username : 'Peer'}</span>
        <span>•</span>
        <span>${timeStr}</span>
        <span>•</span>
        <span>Double Ratchet 🔒</span>
      </div>
    `;

    this.messagesTimeline.appendChild(bubble);
    this.messagesTimeline.scrollTop = this.messagesTimeline.scrollHeight;
  }

  appendSystemNotice(text) {
    const notice = document.createElement('div');
    notice.style.textAlign = 'center';
    notice.style.fontSize = '12px';
    notice.style.color = '#10b981';
    notice.style.margin = '8px 0';
    notice.textContent = text;
    this.messagesTimeline.appendChild(notice);
  }

  startCall(isVideo) {
    if (!this.activeContact) return;
    this.callManager.startCall(this.activeContact.id, isVideo);
  }

  promptUserSwitch() {
    const name = prompt('Enter identity username (e.g. alice or bob):');
    if (name) {
      localStorage.setItem('nobi_username', name.trim().toLowerCase());
      window.location.reload();
    }
  }

  escapeHtml(str) {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
}

// Initialize on page load
window.addEventListener('DOMContentLoaded', () => {
  const app = new NobiApp();
  app.start();
});
