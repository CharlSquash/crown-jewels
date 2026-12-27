/**
 * Island-inspired Web Audio engine for Crown Jewels.
 * - Ascending crystalline marimba/kalimba gem pops & combo cascades
 * - Gentle ambient lagoon wave bed + warm tropical plucked chords
 * - Musical celebratory stingers for big combos (replaces harsh robotic TTS!)
 * - Optional Voice Announcer that automatically picks the best natural/neural browser voice,
 *   AND supports drop-in studio MP3 clips placed in `assets/voice/<slug>.mp3`.
 */

const CASCADE_SCALE = [
  523.25, // C5
  587.33, // D5
  659.25, // E5
  739.99, // F#5
  783.99, // G5
  987.77, // B5
  1046.5, // C6
  1174.66, // D6
  1318.51, // E6
  1479.98, // F#6
  1567.98, // G6
];

// Warm sunlit island chord progression (Cmaj9 -> Am9 -> Fmaj7 -> G6)
const AMBIENT_CHORDS = [
  [261.63, 329.63, 392.0, 493.88, 587.33],
  [220.0, 261.63, 329.63, 392.0, 493.88],
  [174.61, 220.0, 261.63, 329.63, 392.0],
  [196.0, 246.94, 293.66, 392.0, 493.88],
];

const PREFERRED_VOICE_PATTERNS = [
  /neural/i,
  /natural/i,
  /online.*english/i,
  /google.*uk.*female/i,
  /google.*us.*english/i,
  /samantha/i,
  /karen/i,
  /serena/i,
  /daniel/i,
  /moira/i,
  /aria/i,
  /libby/i,
  /sonia/i,
];

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.sfxEnabled = true;
    this.musicEnabled = true;
    this.voiceEnabled = false;
    this.unlocked = false;

    this._musicTimer = null;
    this._chordIndex = 0;
    this._arpStep = 0;
    this._noiseBuffer = null;
    this._waveNode = null;
    this._waveGain = null;
    this._cachedVoice = null;

    if ('speechSynthesis' in window) {
      this._pickBestVoice();
      window.speechSynthesis.addEventListener?.('voiceschanged', () => this._pickBestVoice());
    }
  }

  _pickBestVoice() {
    try {
      const voices = window.speechSynthesis.getVoices() || [];
      if (!voices.length) return;
      for (const pattern of PREFERRED_VOICE_PATTERNS) {
        const match = voices.find((v) => pattern.test(v.name) && /^en/i.test(v.lang));
        if (match) {
          this._cachedVoice = match;
          return;
        }
      }
      this._cachedVoice = voices.find((v) => /^en/i.test(v.lang)) || voices[0];
    } catch {
      this._cachedVoice = null;
    }
  }

  configure({ sfxEnabled, musicEnabled, voiceEnabled }) {
    if (typeof sfxEnabled === 'boolean') this.sfxEnabled = sfxEnabled;
    if (typeof musicEnabled === 'boolean') {
      this.musicEnabled = musicEnabled;
      this._updateMusicState();
    }
    if (typeof voiceEnabled === 'boolean') this.voiceEnabled = voiceEnabled;
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxEnabled ? 0.72 : 0, this.ctx.currentTime, 0.04);
    }
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;
      this.masterGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxEnabled ? 0.72 : 0;
      this.sfxGain.connect(this.masterGain);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0;
      this.musicGain.connect(this.masterGain);

      this._createNoiseBuffer();
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.unlocked = true;
    this._updateMusicState();
  }

  _createNoiseBuffer() {
    const length = this.ctx.sampleRate * 2.0;
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Soft pink-ish noise for natural ocean waves & warm flame bursts
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 3.0;
    }
    this._noiseBuffer = buffer;
  }

  _updateMusicState() {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    if (this.musicEnabled) {
      this.musicGain.gain.setTargetAtTime(0.22, now, 0.6);
      this._startOceanBed();
      if (!this._musicTimer) {
        this._playIslandStep();
        this._musicTimer = setInterval(() => this._playIslandStep(), 1250);
      }
    } else {
      this.musicGain.gain.setTargetAtTime(0, now, 0.4);
      if (this._musicTimer) {
        clearInterval(this._musicTimer);
        this._musicTimer = null;
      }
    }
  }

  _startOceanBed() {
    if (this._waveNode || !this._noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 360;

    // Slow gentle swell mimicking lagoon surf
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.11; // ~9 second wave cycle
    lfoGain.gain.value = 210;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    const gain = this.ctx.createGain();
    gain.gain.value = 0.18;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    src.start();

    this._waveNode = src;
    this._waveGain = gain;
  }

  _playIslandStep() {
    if (!this.ctx || !this.musicEnabled || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const chord = AMBIENT_CHORDS[this._chordIndex];

    // Warm soft marimba/pad bed every 4 beats
    if (this._arpStep === 0) {
      chord.slice(0, 4).forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const filter = this.ctx.createBiquadFilter();
        osc.type = i === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq * 0.5, now);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(480, now);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.055, now + 1.2);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 5.2);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.musicGain);
        osc.start(now);
        osc.stop(now + 5.4);
      });
    }

    // Gentle kalimba / steel-pan pluck
    const pickOrder = [0, 2, 4, 3];
    const note = chord[pickOrder[this._arpStep] % chord.length];
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const octave = this._arpStep % 2 === 1 ? 2 : 1;
    osc.frequency.setValueAtTime(note * octave, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.085, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.45);

    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + 1.5);

    this._arpStep = (this._arpStep + 1) % 4;
    if (this._arpStep === 0) {
      this._chordIndex = (this._chordIndex + 1) % AMBIENT_CHORDS.length;
    }
  }

  _canPlay() {
    return this.ctx && this.sfxEnabled && this.ctx.state === 'running';
  }

  playSelect() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(940, now + 0.055);
    gain.gain.setValueAtTime(0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playChainTick(length) {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const freq = CASCADE_SCALE[Math.min(length - 1, CASCADE_SCALE.length - 1)];
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.02, now + 0.075);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  playSwap() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(300, now);
    osc.frequency.exponentialRampToValueAtTime(490, now + 0.075);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playInvalid() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(215, now);
    osc.frequency.linearRampToValueAtTime(150, now + 0.14);
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  playMatch(combo = 1, count = 3) {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const baseIdx = Math.min(Math.max(0, combo - 1), CASCADE_SCALE.length - 1);
    const root = CASCADE_SCALE[baseIdx];
    const ratios = count >= 5 ? [1, 1.25, 1.5, 2] : count >= 4 ? [1, 1.25, 1.5] : [1, 1.5];

    ratios.forEach((ratio, i) => {
      const start = now + i * 0.032;
      const osc = this.ctx.createOscillator();
      const harmonic = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const hGain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(root * ratio, start);
      harmonic.type = 'triangle';
      harmonic.frequency.setValueAtTime(root * ratio * 2, start);
      hGain.gain.value = 0.2;

      const vol = Math.min(0.24, 0.13 + combo * 0.015);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(vol, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.36 + i * 0.06);

      osc.connect(gain);
      harmonic.connect(hGain);
      hGain.connect(gain);
      gain.connect(this.sfxGain);

      osc.start(start);
      harmonic.start(start);
      osc.stop(start + 0.56);
      harmonic.stop(start + 0.56);
    });
  }

  /**
   * Warm musical stinger for big combos (always sounds rich & arcade-grade on any TV).
   */
  playCelebration(tier = 1) {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const chords = [
      [523.25, 659.25, 783.99], // C major shimmer
      [587.33, 739.99, 880.0, 1174.66], // D major spark
      [659.25, 830.61, 987.77, 1318.51], // E major glory
    ];
    const notes = chords[Math.min(tier, chords.length - 1)];
    notes.forEach((f, i) => {
      const start = now + i * 0.055;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.65);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.68);
    });
  }

  playFlame() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.36);
    gain.gain.setValueAtTime(0.4, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.42);

    if (this._noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this._noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1600, now);
      filter.frequency.exponentialRampToValueAtTime(220, now + 0.32);
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.42, now);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.sfxGain);
      noise.start(now);
      noise.stop(now + 0.38);
    }
  }

  playStar() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(1680, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.36);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1200, now);
    filter.Q.value = 1.4;

    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.42);
  }

  playHypercube() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98, 2093.0];
    notes.forEach((f, i) => {
      const start = now + i * 0.045;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.2, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.52);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.56);
    });
  }

  playPowerCreate() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    [880, 1174.66, 1567.98].forEach((f, i) => {
      const start = now + i * 0.04;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.14, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.35);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.38);
    });
  }

  playLevelUp() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) => {
      const start = now + i * 0.085;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.22, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.72);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.76);
    });
  }

  playTimeBonus() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    [783.99, 1046.5].forEach((f, i) => {
      const start = now + i * 0.07;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }

  playGameOver() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    [392.0, 349.23, 329.63, 261.63].forEach((f, i) => {
      const start = now + i * 0.16;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.18, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.52);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.55);
    });
  }

  playClickTick() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  /**
   * Upgraded announcer:
   * 1. Always plays a warm musical celebratory stinger when enabled.
   * 2. If Voice is turned on, first tries a studio MP3 clip in `assets/voice/<slug>.mp3`.
   * 3. Falls back gracefully to the best natural/neural browser voice available.
   */
  speak(phrase) {
    if (!phrase) return;
    this.playCelebration(phrase.length > 10 ? 2 : 1);
    if (!this.voiceEnabled) return;

    const slug = phrase.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const audio = new Audio(`assets/voice/${slug}.mp3`);
    audio.volume = 0.85;
    audio.play().catch(() => {
      // No studio MP3 present -> use best natural browser voice
      if (!('speechSynthesis' in window)) return;
      try {
        window.speechSynthesis.cancel();
        if (!this._cachedVoice) this._pickBestVoice();
        const utter = new SpeechSynthesisUtterance(phrase);
        if (this._cachedVoice) utter.voice = this._cachedVoice;
        utter.rate = 0.94;
        utter.pitch = 1.02;
        utter.volume = 0.8;
        window.speechSynthesis.speak(utter);
      } catch {
        // Ignore if TTS unavailable
      }
    });
  }
}
