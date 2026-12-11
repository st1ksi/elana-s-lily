/**
 * Web Audio engine:
 * 1. Dreamy pentatonic glass-harp notes on petal touch (any sequence sounds harmonious!)
 * 2. Ethereal bloom chord when flame goes out + core transition shimmer
 * 3. Microphone blow detector tuned for mobile phones (noiseSuppression: false!)
 * 4. Voice message player + live frequency/level readout for dewdrop visualizer
 */

// Eb major pentatonic + 9th: dreamy nocturnal celestial harp
const PENTATONIC_FREQS = [
  523.25, // C5
  587.33, // D5
  622.25, // Eb5
  783.99, // G5
  932.33, // Bb5
  1046.5, // C6
];

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.reverbSend = null;

    // Mic blow state (adaptive per-bin room/laptop cancellation + broadband breath filter)
    this.micStream = null;
    this.micAnalyser = null;
    this.micBins = null;
    this.binFloor = null;
    this.micActive = false;
    this.micFailed = false;
    this.micStartTs = 0;
    this.micCalibrated = false;
    this.lastMicDebug = {
      state: 'idle',
      calibrating: false,
      surge: 0,
      purity: 0,
      activeFrac: 0,
      blow: 0,
    };

    // Voice message state
    this.voiceAudio = null;
    this.voiceSource = null;
    this.voiceAnalyser = null;
    this.voiceBins = null;
    this.isVoicePlaying = false;
    this.demoTimers = [];
    this.demoStartTime = 0;
    this.demoDuration = 12;
    this.hasRealAudio = false;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.master = this.ctx.createGain();
      this.master.gain.value = 0.96;
      this.master.connect(this.ctx.destination);

      // Lightweight algorithmic shimmer delay for poetic space
      const delayL = this.ctx.createDelay(1.0);
      const delayR = this.ctx.createDelay(1.0);
      delayL.delayTime.value = 0.24;
      delayR.delayTime.value = 0.37;

      const fbL = this.ctx.createGain();
      const fbR = this.ctx.createGain();
      fbL.gain.value = 0.34;
      fbR.gain.value = 0.30;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 2600;

      this.reverbSend = this.ctx.createGain();
      this.reverbSend.gain.value = 0.38;

      this.reverbSend.connect(filter);
      filter.connect(delayL);
      filter.connect(delayR);

      delayL.connect(fbL);
      fbL.connect(delayR);
      delayR.connect(fbR);
      fbR.connect(delayL);

      delayL.connect(this.master);
      delayR.connect(this.master);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * Plays a soft crystalline harp/celesta note for petal i (0..5).
   */
  playPetalNote(index, volume = 0.28) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const freq = PENTATONIC_FREQS[index % PENTATONIC_FREQS.length];

    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, now);
    out.gain.exponentialRampToValueAtTime(volume, now + 0.018);
    out.gain.exponentialRampToValueAtTime(volume * 0.35, now + 0.45);
    out.gain.exponentialRampToValueAtTime(0.0001, now + 2.45);
    out.connect(this.master);
    out.connect(this.reverbSend);

    // Warm fundamental sine
    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);

    // Ethereal octave glass overtone
    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2.0, now);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.16, now);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.9);

    // Whisper fifth shimmer
    const osc3 = ctx.createOscillator();
    osc3.type = 'sine';
    osc3.frequency.setValueAtTime(freq * 3.0, now);
    const g3 = ctx.createGain();
    g3.gain.setValueAtTime(0.045, now);
    g3.gain.exponentialRampToValueAtTime(0.0008, now + 0.42);

    osc1.connect(out);
    osc2.connect(g2);
    g2.connect(out);
    osc3.connect(g3);
    g3.connect(out);

    osc1.start(now);
    osc2.start(now);
    osc3.start(now);
    osc1.stop(now + 2.55);
    osc2.stop(now + 1.0);
    osc3.stop(now + 0.5);
  }

  /**
   * Soft breathy shimmer + blooming arpeggio when flame goes out and lily opens.
   */
  playBloomChord() {
    const ctx = this.ensureContext();
    if (!ctx) return;

    // Gentle cascading arpeggio
    const notes = [0, 2, 3, 4, 5];
    notes.forEach((n, idx) => {
      setTimeout(() => this.playPetalNote(n, 0.16), idx * 145);
    });
  }

  /**
   * Ascending celestial shimmer when all 6 petals are viewed & camera orbits to the dewdrop core.
   */
  playCoreReveal() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    [0, 1, 3, 4, 5].forEach((n, idx) => {
      setTimeout(() => this.playPetalNote(n, 0.14), idx * 190);
    });
  }

  /**
   * Requests microphone access immediately on page load (works on Chrome Android HTTPS
   * without waiting for a canvas tap!) with raw breath/airflow settings.
   */
  async startMicrophone() {
    if (this.micActive) return true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.micFailed = true;
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      });

      const ctx = this.ensureContext();
      if (!ctx) {
        stream.getTracks().forEach((t) => t.stop());
        this.micFailed = true;
        return false;
      }

      this.micStream = stream;
      const src = ctx.createMediaStreamSource(stream);
      this.micAnalyser = ctx.createAnalyser();
      this.micAnalyser.fftSize = 1024;
      this.micAnalyser.smoothingTimeConstant = 0.38;
      src.connect(this.micAnalyser);

      const binCount = this.micAnalyser.frequencyBinCount;
      this.micBins = new Uint8Array(binCount);
      this.binFloor = new Float32Array(binCount);
      this.micActive = true;
      this.micFailed = false;
      this.micStartTs = 0; // Starts counting once AudioContext is actually running
      this.micCalibrated = false;
      return true;
    } catch {
      this.micFailed = true;
      return false;
    }
  }

  /**
   * Resets room calibration (useful when jumping back to Intro in ?edit=1).
   */
  resetMicCalibration() {
    if (this.binFloor) this.binFloor.fill(0);
    this.micStartTs = 0;
    this.micCalibrated = false;
  }

  /**
   * Returns { blow: [0..1], visualWind: [0..1], calibrating: boolean }.
   *
   * Designed specifically so she can blow naturally AT THE FLAME ON THE SCREEN (~15-30cm)
   * while rejecting steady laptop fans, room hum, speech, music, and brief knocks:
   * 1. Per-bin adaptive spectrum floor calibrates over 0.75s to subtract the exact laptop/room hum.
   * 2. Dual-band excess (50-550 Hz turbulence + 550-3800 Hz airy screen-bounce breath).
   * 3. Broadband non-tonal smoothness gate (breath lights up many bins evenly; speech/music has narrow peaks).
   */
  sampleBlow() {
    if (!this.micActive || !this.micAnalyser || !this.micBins || !this.binFloor) {
      this.lastMicDebug.state = this.micFailed ? 'denied' : 'off';
      return { blow: 0, visualWind: 0, calibrating: false };
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
      this.lastMicDebug.state = 'suspended';
      return { blow: 0, visualWind: 0, calibrating: true };
    }

    const now = performance.now();
    if (this.micStartTs === 0) this.micStartTs = now;
    const ageSec = (now - this.micStartTs) / 1000;

    this.micAnalyser.getByteFrequencyData(this.micBins);

    // Discard first 0.20s of hardware startup click/AGC transient
    if (ageSec < 0.20) {
      this.lastMicDebug.state = 'warmup';
      this.lastMicDebug.calibrating = true;
      return { blow: 0, visualWind: 0, calibrating: true };
    }

    const sr = this.ctx ? this.ctx.sampleRate : 48000;
    const hzPerBin = sr / this.micAnalyser.fftSize;
    const n = this.micBins.length;

    const iLowStart = Math.max(1, Math.floor(50 / hzPerBin));
    const iLowEnd = Math.min(n - 1, Math.ceil(550 / hzPerBin));
    const iAirEnd = Math.min(n - 1, Math.ceil(3800 / hzPerBin));

    // Phase 1 (0.20s .. 0.85s): Fast per-bin room & laptop fan calibration
    if (ageSec < 0.85) {
      const alpha = ageSec < 0.35 ? 0.35 : 0.16;
      for (let i = iLowStart; i <= iAirEnd; i++) {
        const val = this.micBins[i] / 255;
        this.binFloor[i] = this.binFloor[i] === 0
          ? val
          : this.binFloor[i] * (1 - alpha) + val * alpha;
      }
      this.lastMicDebug.state = 'calibrating';
      this.lastMicDebug.calibrating = true;
      return { blow: 0, visualWind: 0, calibrating: true };
    }

    this.micCalibrated = true;

    // Phase 2: Measure per-bin excess above calibrated room/laptop spectrum
    let lowSum = 0;
    let lowCount = 0;
    let airSum = 0;
    let airCount = 0;
    let activeBins = 0;
    let totalBins = 0;
    let peakExcess = 0;

    for (let i = iLowStart; i <= iAirEnd; i++) {
      const val = this.micBins[i] / 255;
      const ex = Math.max(0, val - this.binFloor[i]);

      if (i < iLowEnd) {
        lowSum += ex;
        lowCount++;
      } else {
        airSum += ex;
        airCount++;
      }

      if (ex > 0.022) activeBins++;
      if (ex > peakExcess) peakExcess = ex;
      totalBins++;
    }

    const lowEx = lowCount > 0 ? lowSum / lowCount : 0;
    const airEx = airCount > 0 ? airSum / airCount : 0;
    const meanEx = totalBins > 0 ? (lowSum + airSum) / totalBins : 0;
    const activeFrac = totalBins > 0 ? activeBins / totalBins : 0;
    const crest = meanEx > 0.004 ? peakExcess / meanEx : 9.9;

    // Broadband breath purity:
    // Blowing at the screen produces smooth wide-spectrum noise (many bins active, low crest),
    // whereas speech, music, and beeps produce narrow harmonic spikes (low activeFrac, high crest).
    const smooth = (e0, e1, x) => {
      const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    };
    const broadbandGate = smooth(0.17, 0.48, activeFrac);
    const flatnessGate = smooth(5.8, 2.3, crest);
    const windPurity = broadbandGate * (0.35 + 0.65 * flatnessGate);

    // Combine low turbulence + airy screen-bounce hiss (responsive to blowing right at the flame!)
    const surge = Math.max(lowEx * 1.05, airEx * 1.10) * 0.55 + (lowEx * 0.50 + airEx * 0.50) * 0.45;
    const cleanSurge = surge * windPurity;

    // Visual flame flicker reacts gently even to softer breaths; extinguishing requires clear intentional blow
    const visualWind = Math.min(1, Math.max(0, (cleanSurge - 0.024) / 0.13));
    const blow = Math.min(1, Math.max(0, (cleanSurge - 0.058) / 0.125));

    // Continuous adaptive baseline (NO lockout bug! Slowly absorbs changing laptop fan speed)
    // Adapts very slowly during active blowing so sustained breath stays crisp, faster when calm.
    const adaptUp = blow > 0.12 ? 0.0025 : 0.022;
    const adaptDown = 0.055;
    for (let i = iLowStart; i <= iAirEnd; i++) {
      const val = this.micBins[i] / 255;
      const a = val < this.binFloor[i] ? adaptDown : adaptUp;
      this.binFloor[i] += (val - this.binFloor[i]) * a;
    }

    this.lastMicDebug = {
      state: 'ready',
      calibrating: false,
      surge: cleanSurge,
      purity: windPurity,
      activeFrac,
      blow,
    };

    return { blow, visualWind, calibrating: false };
  }

  stopMicrophone() {
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    this.micAnalyser = null;
    this.micActive = false;
  }

  // --- Voice Message / Core Dewdrop Audio ---

  initVoiceAudio(audioSrc, onEnded) {
    this.hasRealAudio = Boolean(audioSrc);
    this.onVoiceEnded = onEnded;

    if (!audioSrc) return;

    this.voiceAudio = new Audio();
    this.voiceAudio.src = audioSrc;
    this.voiceAudio.preload = 'auto';
    this.voiceAudio.crossOrigin = 'anonymous';
    this.voiceAudio.addEventListener('ended', () => {
      this.isVoicePlaying = false;
      if (this.onVoiceEnded) this.onVoiceEnded();
    });
  }

  toggleVoice() {
    const ctx = this.ensureContext();
    if (this.hasRealAudio && this.voiceAudio) {
      if (!this.voiceSource && ctx) {
        try {
          this.voiceSource = ctx.createMediaElementSource(this.voiceAudio);
          this.voiceAnalyser = ctx.createAnalyser();
          this.voiceAnalyser.fftSize = 128;
          this.voiceAnalyser.smoothingTimeConstant = 0.72;
          this.voiceSource.connect(this.voiceAnalyser);
          this.voiceAnalyser.connect(this.master);
          this.voiceBins = new Uint8Array(this.voiceAnalyser.frequencyBinCount);
        } catch {
          // Fallback if browser restricts MediaElementSource
        }
      }

      if (this.isVoicePlaying) {
        this.voiceAudio.pause();
        this.isVoicePlaying = false;
      } else {
        this.voiceAudio.play().catch(() => {});
        this.isVoicePlaying = true;
      }
      return this.isVoicePlaying;
    }

    // Gentle synthesized placeholder music-box phrase when no real voice file is linked yet
    if (this.isVoicePlaying) {
      this.stopVoice();
      return false;
    }
    this.isVoicePlaying = true;
    this.demoStartTime = performance.now();
    const melody = [
      [0, 0], [3, 650], [4, 1300], [5, 2000],
      [4, 2900], [3, 3550], [2, 4200], [0, 5000],
      [1, 6100], [3, 6800], [5, 7600], [4, 8600],
      [3, 9400], [2, 10200], [0, 11000],
    ];
    this.demoTimers = melody.map(([note, delay]) =>
      setTimeout(() => {
        if (this.isVoicePlaying) this.playPetalNote(note, 0.22);
      }, delay)
    );
    const endTimer = setTimeout(() => {
      this.isVoicePlaying = false;
      if (this.onVoiceEnded) this.onVoiceEnded();
    }, this.demoDuration * 1000);
    this.demoTimers.push(endTimer);
    return true;
  }

  stopVoice() {
    if (this.voiceAudio) {
      this.voiceAudio.pause();
      this.voiceAudio.currentTime = 0;
    }
    this.demoTimers.forEach((id) => clearTimeout(id));
    this.demoTimers = [];
    this.isVoicePlaying = false;
  }

  getVoicePlaybackState() {
    if (this.hasRealAudio && this.voiceAudio) {
      const cur = this.voiceAudio.currentTime || 0;
      const dur = Number.isFinite(this.voiceAudio.duration) ? this.voiceAudio.duration : 0;
      let level = 0;
      if (this.isVoicePlaying && this.voiceAnalyser && this.voiceBins) {
        this.voiceAnalyser.getByteFrequencyData(this.voiceBins);
        let sum = 0;
        for (let i = 0; i < this.voiceBins.length; i++) sum += this.voiceBins[i];
        level = Math.min(1, sum / (this.voiceBins.length * 145));
      }
      return { playing: this.isVoicePlaying, currentTime: cur, duration: dur, level, bins: this.voiceBins };
    }

    const cur = this.isVoicePlaying
      ? Math.min(this.demoDuration, (performance.now() - this.demoStartTime) / 1000)
      : 0;
    const level = this.isVoicePlaying
      ? 0.25 + 0.35 * Math.abs(Math.sin(cur * 2.9)) + 0.18 * Math.abs(Math.sin(cur * 6.2))
      : 0;
    return { playing: this.isVoicePlaying, currentTime: cur, duration: this.demoDuration, level, bins: null };
  }
}
