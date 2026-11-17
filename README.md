# Nobi (نوبي) 🛡️

> **"Unbreakable by design, rooted in history."**  
> A zero-knowledge, end-to-end encrypted (E2EE) cross-platform communication ecosystem with voice/video calling and client-side privacy-preserving AI.

---

## 📜 Historical Inspiration

In the 1973 October War, the Egyptian Armed Forces deployed Nubian signalmen who transmitted strategic battlefield communications in the unwritten, tonal Nubian language (*Nobiin*). Because the language lacked a published modern script and was virtually unknown to foreign intelligence intercepts, it created an unbreakable, natural tactical cipher that played a decisive role in military operational security.

**Project Nobi** honors this legacy by building a modern digital equivalent: an uncompromising communication platform engineered from first principles for zero-knowledge privacy, cryptographic resilience, and cross-platform independence.

---

## 🏛️ System Architecture

```
┌────────────────────────────────────────────────────────────────────────┐
│                          CLIENT LAYER (E2EE)                           │
│  React 19 / TypeScript / Tauri 2.0 (Web, Desktop & Mobile Native)     │
│                                                                        │
│  ┌─────────────────────────┐           ┌─────────────────────────────┐ │
│  │   The Nubian Crypto Core│           │     Nobi AI Shield          │ │
│  │   • Double Ratchet (E2EE│           │     • Local ONNX / WebGPU   │ │
│  │   • X3DH Key Exchange   │           │     • Zero-Knowledge Assist │ │
│  │   • SQLCipher Storage   │           │     • Offline Transcription │ │
│  └────────────┬────────────┘           └──────────────┬──────────────┘ │
└───────────────┼───────────────────────────────────────┼────────────────┘
                │ TLS 1.3 / WSS                         │ Direct P2P Media
                ▼                                       ▼
┌───────────────────────────────┐       ┌────────────────────────────────┐
│   BACKEND BROKER (Go Engine)  │       │       PEER-TO-PEER WEBRTC      │
│   • Blind Message Relay       │       │   • DTLS-SRTP Audio/Video      │
│   • WebRTC Signaling          │       │   • Coturn STUN/TURN Traversal │
│   • Pre-key Identity Registry │       └────────────────────────────────┘
└───────────────┬───────────────┘
                │
        ┌───────┴───────┐
        ▼               ▼
┌──────────────┐ ┌──────────────┐
│  PostgreSQL  │ │    Redis     │
│  (Accounts & │ │ (Ephemeral   │
│   Pre-keys)  │ │   Presence)  │
└──────────────┘ └──────────────┘
```

---

## ⚡ Core Pillars

1. **Zero-Knowledge Architecture:** The backend server never possesses private keys, encryption secrets, or plaintext communication. The server acts strictly as an untrusted blind broker.
2. **Double Ratchet & Forward Secrecy:** Every message uses a unique ephemeral key. Compromising a single key never compromises past or future messages.
3. **Encrypted Multimedia & Calling:** End-to-end encrypted files, images, and peer-to-peer WebRTC voice/video calls.
4. **Client-Side AI (Privacy Shield):** AI features (transcription, scam/phishing detection, and smart replies) execute **on-device** using WebGPU/ONNX Runtime without unencrypted data leaving the client.
5. **Universal Portability:** Works natively across the Web, Windows, macOS, Linux, Android, and iOS.

---

## 🛠️ Technology Stack

| Layer | Technology | Purpose |
|---|---|---|
| **Frontend Client** | React 19, TypeScript, Tailwind CSS | Modular, high-speed user interface |
| **Cross-Platform Shell** | Tauri 2.0 (Rust) | Native desktop and mobile compilation |
| **Cryptography** | WebCrypto API, libsignal protocol logic | X3DH, Double Ratchet, Curve25519, AES-256-GCM |
| **Backend Broker** | Go (Golang) | High-concurrency WebSocket & REST broker |
| **Data Persistence** | PostgreSQL | Cryptographic identity bundles & accounts |
| **Cache & State** | Redis | Ephemeral session presence & Pub/Sub messaging |
| **Voice & Video** | WebRTC + Coturn | P2P encrypted media with NAT traversal |
| **On-Device AI** | ONNX Runtime Web / Transformers.js | Client-side machine learning inference |

---

## 🗺️ Monorepo Structure

```text
nobi/
├── apps/
│   └── web/              # React + Tauri cross-platform client
├── services/
│   └── broker/           # Go backend (WebSocket, Auth, Signaling)
├── packages/
│   └── crypto/           # Shared cryptographic protocol primitives
├── deploy/
│   └── docker-compose.yml# Local & production orchestration
└── docs/                 # Architecture Decision Records (ADRs)
```

---

## 📜 Development Guidelines & Git Flow

We strictly adhere to [Conventional Commits](https://www.conventionalcommits.org/):

- `feat(scope): ...` for new features
- `fix(scope): ...` for bug fixes
- `chore(scope): ...` for build, configs, and repository hygiene
- `docs(scope): ...` for documentation additions or changes
- `test(scope): ...` for automated test suites

---

## 📄 License

MIT License. Designed and engineered for educational, open-source, and security research purposes.
