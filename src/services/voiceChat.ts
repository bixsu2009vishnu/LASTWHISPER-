export class PreMatchVoiceManager {
  private stream: MediaStream | null = null;
  private peers = new Map<string, RTCPeerConnection>();
  private remoteAudios = new Map<string, HTMLAudioElement>();
  private analyser: AnalyserNode | null = null;
  private meterTimer: number | null = null;
  private muted = true;

  async requestAndStart(
    onSignal: (targetUserId: string, signal: unknown) => void,
    onSpeakingChange: (speaking: boolean) => void
  ): Promise<{ granted: boolean; error?: string }> {
    if (!navigator.mediaDevices?.getUserMedia) {
      return { granted: false, error: 'Microphone capture is not supported in this browser.' };
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      this.muted = false;
      this.stream.getAudioTracks().forEach((t) => {
        t.enabled = true;
      });

      // Voice activity meter (never records or stores audio)
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const src = ctx.createMediaStreamSource(this.stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        this.analyser = analyser;
        const buf = new Uint8Array(analyser.frequencyBinCount);
        let prevSpeaking = false;
        this.meterTimer = window.setInterval(() => {
          if (!this.analyser || this.muted) {
            if (prevSpeaking) {
              prevSpeaking = false;
              onSpeakingChange(false);
            }
            return;
          }
          this.analyser.getByteFrequencyData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) sum += buf[i];
          const avg = sum / buf.length;
          const speaking = avg > 16;
          if (speaking !== prevSpeaking) {
            prevSpeaking = speaking;
            onSpeakingChange(speaking);
          }
        }, 180);
      }

      void onSignal;
      return { granted: true };
    } catch {
      return { granted: false, error: 'Microphone permission was denied.' };
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.stream) {
      this.stream.getAudioTracks().forEach((t) => {
        t.enabled = !muted;
      });
    }
  }

  isActive(): boolean {
    return this.stream !== null;
  }

  async connectPeer(
    targetUserId: string,
    initiator: boolean,
    onSignal: (targetUserId: string, signal: unknown) => void
  ): Promise<void> {
    if (!this.stream || this.peers.has(targetUserId)) return;
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    this.peers.set(targetUserId, pc);
    this.stream.getTracks().forEach((track) => pc.addTrack(track, this.stream!));

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        onSignal(targetUserId, { candidate: e.candidate });
      }
    };

    pc.ontrack = (e) => {
      let audio = this.remoteAudios.get(targetUserId);
      if (!audio) {
        audio = new Audio();
        audio.autoplay = true;
        this.remoteAudios.set(targetUserId, audio);
      }
      audio.srcObject = e.streams[0];
    };

    if (initiator) {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      onSignal(targetUserId, { sdp: pc.localDescription });
    }
  }

  async handleSignal(
    fromUserId: string,
    signal: { sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit },
    onSignal: (targetUserId: string, signal: unknown) => void
  ): Promise<void> {
    if (!this.stream) return;
    let pc = this.peers.get(fromUserId);
    if (!pc) {
      await this.connectPeer(fromUserId, false, onSignal);
      pc = this.peers.get(fromUserId);
    }
    if (!pc) return;

    if (signal.sdp) {
      await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
      if (signal.sdp.type === 'offer') {
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        onSignal(fromUserId, { sdp: pc.localDescription });
      }
    } else if (signal.candidate) {
      await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
    }
  }

  stopAll(): void {
    if (this.meterTimer !== null) {
      clearInterval(this.meterTimer);
      this.meterTimer = null;
    }
    this.analyser = null;
    for (const pc of this.peers.values()) {
      pc.close();
    }
    this.peers.clear();
    for (const a of this.remoteAudios.values()) {
      a.srcObject = null;
    }
    this.remoteAudios.clear();
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
  }
}
