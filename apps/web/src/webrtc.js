/**
 * Nobi WebRTC Engine - Peer-to-Peer Encrypted Voice & Video Calling
 * Uses DTLS-SRTP (mandated by WebRTC specification for end-to-end media encryption).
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

    this.onLocalStream = onLocalStream;
    this.onRemoteStream = onRemoteStream;
    this.onCallStateChange = onCallStateChange;
    this.sendSignal = sendSignal; // Callback to send WebSocket message through broker
  }

  /**
   * Acquire local camera and microphone stream
   */
  async acquireMedia(isVideo = true) {
    if (this.localStream) return this.localStream;
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        video: isVideo ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false,
        audio: true
      });
      if (this.onLocalStream) this.onLocalStream(this.localStream);
      return this.localStream;
    } catch (err) {
      console.error('[WebRTC] Media access denied or unavailable:', err);
      throw err;
    }
  }

  /**
   * Initialize a new RTCPeerConnection instance
   */
  createPeerConnection() {
    this.peerConnection = new RTCPeerConnection(RTC_CONFIG);

    // Attach local media tracks
    if (this.localStream) {
      this.localStream.getTracks().forEach(track => {
        this.peerConnection.addTrack(track, this.localStream);
      });
    }

    // Handle remote media track reception
    this.peerConnection.ontrack = (event) => {
      console.log('[WebRTC] Received remote stream track:', event.track.kind);
      this.remoteStream = event.streams[0];
      if (this.onRemoteStream) this.onRemoteStream(this.remoteStream);
    };

    // Relay local ICE candidates to peer through the Go broker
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
      offerToReceiveVideo: isVideo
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
    if (this.onCallStateChange) this.onCallStateChange('connected');
  }

  /**
   * Handle incoming ICE Candidate from peer
   */
  async handleIceCandidate(candidate) {
    if (!this.peerConnection) return;
    try {
      await this.peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
    } catch (err) {
      console.warn('[WebRTC] Error adding ICE candidate:', err);
    }
  }

  /**
   * Toggle audio mute
   */
  toggleAudio(enabled) {
    if (!this.localStream) return false;
    const audioTrack = this.localStream.getAudioTracks()[0];
    if (audioTrack) {
      audioTrack.enabled = enabled !== undefined ? enabled : !audioTrack.enabled;
      return audioTrack.enabled;
    }
    return false;
  }

  /**
   * Toggle video stream
   */
  toggleVideo(enabled) {
    if (!this.localStream) return false;
    const videoTrack = this.localStream.getVideoTracks()[0];
    if (videoTrack) {
      videoTrack.enabled = enabled !== undefined ? enabled : !videoTrack.enabled;
      return videoTrack.enabled;
    }
    return false;
  }

  /**
   * Terminate active call and free media devices
   */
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
    if (this.onCallStateChange) this.onCallStateChange('idle');
  }
}
