/**
 * Nobi WebRTC Engine - Peer-to-Peer Encrypted Voice & Video Calling
 * Features:
 *  - DTLS-SRTP mandated media encryption
 *  - Automatic ICE Candidate Queueing (solves race conditions)
 *  - Multi-window webcam lock fallback (generates tactical video stream when webcam is busy)
 */

const RTC_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

export class CallManager {
  constructor({ onLocalStream, onRemoteStream, onCallStateChange, sendSignal }) {
    this.peerConnection = null;
    this.localStream = null;
    this.remoteStream = null;
    this.activeCallTarget = null;
    this.isInitiator = false;
    this.pendingCandidates = [];

    this.onLocalStream = onLocalStream;
    this.onRemoteStream = onRemoteStream;
    this.onCallStateChange = onCallStateChange;
    this.sendSignal = sendSignal;
  }

  /**
   * Acquire local camera and microphone stream.
   * If physical webcam is locked by another window, gracefully falls back to synthetic video.
   */
  async acquireMedia(isVideo = true) {
    if (this.localStream) return this.localStream;
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        video: isVideo ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false,
        audio: true
      });
    } catch (err) {
      console.warn('[WebRTC] Physical webcam busy or denied, falling back to tactical stream:', err.message);
      this.localStream = this.createTacticalVideoStream('LOCAL UNIT');
    }

    if (this.onLocalStream) this.onLocalStream(this.localStream);
    return this.localStream;
  }

  /**
   * Creates a synthetic tactical video stream for multi-window testing on 1 webcam laptop
   */
  createTacticalVideoStream(label = 'TACTICAL STREAM') {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 480;
    const ctx = canvas.getContext('2d');
    let angle = 0;

    const draw = () => {
      ctx.fillStyle = '#070a12';
      ctx.fillRect(0, 0, 640, 480);

      // Cyber Grid
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1;
      for (let x = 0; x < 640; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 480);
        ctx.stroke();
      }
      for (let y = 0; y < 480; y += 40) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(640, y);
        ctx.stroke();
      }

      // Radar circles
      ctx.strokeStyle = '#06b6d4';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(320, 240, 140, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(320, 240, 70, 0, Math.PI * 2);
      ctx.stroke();

      // Radar Sweep
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(320, 240);
      ctx.lineTo(320 + Math.cos(angle) * 140, 240 + Math.sin(angle) * 140);
      ctx.stroke();
      angle += 0.06;

      // Text Overlay
      ctx.fillStyle = '#10b981';
      ctx.font = 'bold 16px monospace';
      ctx.fillText(`🛡️ NOBI P2P DTLS-SRTP CALL`, 190, 420);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '13px monospace';
      ctx.fillText(`FEED: ${label}`, 250, 445);

      requestAnimationFrame(draw);
    };

    requestAnimationFrame(draw);
    const stream = canvas.captureStream(25);

    // Add silent audio track
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const dst = osc.connect(audioCtx.createMediaStreamDestination());
    osc.start();
    const silentTrack = dst.stream.getAudioTracks()[0];
    silentTrack.enabled = false;
    stream.addTrack(silentTrack);

    return stream;
  }

  /**
   * Initialize a new RTCPeerConnection instance
   */
  createPeerConnection() {
    this.peerConnection = new RTCPeerConnection(RTC_CONFIG);
    this.pendingCandidates = [];

    // Attach local media tracks
    if (this.localStream) {
      this.localStream.getTracks().forEach(track => {
        this.peerConnection.addTrack(track, this.localStream);
      });
    }

    // Handle remote media track reception
    this.peerConnection.ontrack = (event) => {
      console.log('[WebRTC] Received remote stream track:', event.track.kind);
      
      // If streams array is provided by browser, use it directly
      if (event.streams && event.streams[0]) {
        this.remoteStream = event.streams[0];
      } else {
        if (!this.remoteStream) {
          this.remoteStream = new MediaStream();
        }
        this.remoteStream.addTrack(event.track);
      }

      if (this.onRemoteStream) {
        this.onRemoteStream(this.remoteStream);
      }
    };

    // Relay local ICE candidates to peer through Go broker
    this.peerConnection.onicecandidate = (event) => {
      if (event.candidate && this.activeCallTarget) {
        this.sendSignal({
          type: 'ice_candidate',
          recipientId: this.activeCallTarget,
          payload: event.candidate
        });
      }
    };

    this.peerConnection.onconnectionstatechange = () => {
      console.log('[WebRTC] Connection state:', this.peerConnection.connectionState);
      if (this.onCallStateChange) {
        this.onCallStateChange(this.peerConnection.connectionState);
      }
      if (this.peerConnection.connectionState === 'disconnected' ||
          this.peerConnection.connectionState === 'failed' ||
          this.peerConnection.connectionState === 'closed') {
        this.cleanup();
      }
    };

    return this.peerConnection;
  }

  /**
   * Start an outgoing call (Alice calls Bob)
   */
  async startCall(targetUserId, isVideo = true) {
    this.activeCallTarget = targetUserId;
    this.isInitiator = true;

    await this.acquireMedia(isVideo);
    this.createPeerConnection();

    // Create SDP Offer
    const offer = await this.peerConnection.createOffer({
      offerToReceiveAudio: true,
      offerToReceiveVideo: true
    });
    await this.peerConnection.setLocalDescription(offer);

    // Relay offer through Go broker
    this.sendSignal({
      type: 'call_offer',
      recipientId: targetUserId,
      payload: {
        sdp: offer,
        isVideo
      }
    });

    if (this.onCallStateChange) this.onCallStateChange('calling');
  }

  /**
   * Handle incoming call offer (Bob accepts Alice's call)
   */
  async handleIncomingOffer(senderId, payload) {
    this.activeCallTarget = senderId;
    this.isInitiator = false;

    await this.acquireMedia(payload.isVideo !== false);
    this.createPeerConnection();

    // Set remote offer
    await this.peerConnection.setRemoteDescription(new RTCSessionDescription(payload.sdp));

    // Drain any pending early ICE candidates
    await this.drainPendingCandidates();

    // Create and send SDP Answer
    const answer = await this.peerConnection.createAnswer();
    await this.peerConnection.setLocalDescription(answer);

    this.sendSignal({
      type: 'call_answer',
      recipientId: senderId,
      payload: answer
    });

    if (this.onCallStateChange) this.onCallStateChange('connected');
  }

  /**
   * Handle incoming SDP Answer (Alice receives Bob's answer)
   */
  async handleIncomingAnswer(payload) {
    if (!this.peerConnection) return;
    await this.peerConnection.setRemoteDescription(new RTCSessionDescription(payload));
    await this.drainPendingCandidates();
    if (this.onCallStateChange) this.onCallStateChange('connected');
  }

  /**
   * Handle incoming ICE Candidate from peer with queueing
   */
  async handleIceCandidate(candidate) {
    if (!this.peerConnection || !this.peerConnection.remoteDescription) {
      // Queue candidate until remote description is set
      this.pendingCandidates.push(candidate);
      return;
    }
    try {
      await this.peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
    } catch (err) {
      console.warn('[WebRTC] Error adding ICE candidate:', err);
    }
  }

  async drainPendingCandidates() {
    if (!this.peerConnection) return;
    for (const cand of this.pendingCandidates) {
      try {
        await this.peerConnection.addIceCandidate(new RTCIceCandidate(cand));
      } catch (err) {
        console.warn('[WebRTC] Error draining ICE candidate:', err);
      }
    }
    this.pendingCandidates = [];
  }

  toggleAudio(enabled) {
    if (!this.localStream) return false;
    const audioTrack = this.localStream.getAudioTracks()[0];
    if (audioTrack) {
      audioTrack.enabled = enabled !== undefined ? enabled : !audioTrack.enabled;
      return audioTrack.enabled;
    }
    return false;
  }

  toggleVideo(enabled) {
    if (!this.localStream) return false;
    const videoTrack = this.localStream.getVideoTracks()[0];
    if (videoTrack) {
      videoTrack.enabled = enabled !== undefined ? enabled : !videoTrack.enabled;
      return videoTrack.enabled;
    }
    return false;
  }

  endCall() {
    if (this.activeCallTarget) {
      this.sendSignal({
        type: 'call_answer',
        recipientId: this.activeCallTarget,
        payload: { action: 'hangup' }
      });
    }
    this.cleanup();
  }

  cleanup() {
    if (this.localStream) {
      this.localStream.getTracks().forEach(track => track.stop());
      this.localStream = null;
    }
    if (this.peerConnection) {
      this.peerConnection.close();
      this.peerConnection = null;
    }
    this.remoteStream = null;
    this.activeCallTarget = null;
    this.pendingCandidates = [];
    if (this.onCallStateChange) this.onCallStateChange('idle');
  }
}
