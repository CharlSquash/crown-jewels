/**
 * High-craft acoustic Web Audio engine for Crown Jewels.
 * Features:
 *  - Procedural stereo convolution reverb (gives every chime & explosion real room depth)
 *  - Layered crystalline gem pops, wooden marimba bodies, punchy foley explosions
 *  - Mauritian-inspired relaxed island groove (soft ravanne frame drum, brushed kayamb shaker,
 *    nylon-string style guitar chords, warm wooden marimba 8-bar melody, gentle ocean surf)
 *  - Preloaded studio-mastered neural announcer MP3 clips (`assets/voice/*.mp3`)
 *    decoded directly into Web Audio buffers for zero-lag playback on TVs & browsers.
 */

const VOICE_CLIPS = [
  'good',
  'great',
  'excellent',
  'amazing',
  'spectacular',
  'unbelievable',
  'legendary',
  'cataclysm',
  'starstorm',
  'inferno',
  'go',
  'last-chance',
  'new-high-score',
  'level-up',
];

// Lush D-major / Lydian-leaning scale for sparkling cascades
const CASCADE_SCALE = [
  587.33, // D5
  659.25, // E5
  739.99, // F#5
  880.0,  // A5
  987.77, // B5
  1174.66, // D6
  1318.51, // E6
  1479.98, // F#6
  1760.0, // A6
  1975.53, // B6
];

// Warm 8-bar island chord progression (Dmaj9 -> Bm7 -> Gmaj9 -> A13sus4, repeated with lift)
const PROGRESSION = [
  { root: 146.83, notes: [293.66, 369.99, 440.0, 554.37, 659.25] }, // Dmaj9
  { root: 123.47, notes: [246.94, 293.66, 369.99, 440.0, 554.37] }, // Bm9
  { root: 196.0,  notes: [246.94, 293.66, 369.99, 440.0, 587.33] }, // Gmaj7
  { root: 110.0,  notes: [220.0,  293.66, 369.99, 440.0, 554.37] }, // A6/9
];

// Relaxed memorable 8-beat wooden marimba motif per chord (null = rest)
const MELODY_BARS = [
  [587.33, null, 739.99, 880.0, null, 659.25, null, 587.33],
  [554.37, null, 587.33, 659.25, null, 440.0, null, null],
  [739.99, null, 880.0, 987.77, null, 880.0, 739.99, null],
  [659.25, null, 587.33, null, 554.37, null, 440.0, null],
];

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.sfxBus = null;
    this.musicBus = null;
    this.reverbSend = null;
    this.reverbNode = null;
    this.voiceBus = null;

    this.sfxEnabled = true;
    this.musicEnabled = true;
    this.voiceEnabled = true;
    this.unlocked = false;

    this._noiseBuffer = null;
    this._waveNode = null;
    this._voiceBuffers = new Map();
    this._voicesLoaded = false;

    this._seqTimer = null;
    this._step = 0; // 8th-note steps (8 per bar)
    this._bar = 0;
  }

  configure({ sfxEnabled, musicEnabled, voiceEnabled }) {
    if (typeof sfxEnabled === 'boolean') this.sfxEnabled = sfxEnabled;
    if (typeof musicEnabled === 'boolean') {
      this.musicEnabled = musicEnabled;
      this._updateMusicState();
    }
    if (typeof voiceEnabled === 'boolean') this.voiceEnabled = voiceEnabled;
    if (this.sfxBus && this.ctx) {
      this.sfxBus.gain.setTargetAtTime(this.sfxEnabled ? 0.85 : 0, this.ctx.currentTime, 0.04);
    }
    if (this.voiceBus && this.ctx) {
      this.voiceBus.gain.setTargetAtTime(this.voiceEnabled ? 0.92 : 0, this.ctx.currentTime, 0.04);
    }
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      // Master limiter/compressor so big combos never clip on TV speakers
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.006;
      comp.release.value = 0.16;
      comp.connect(this.ctx.destination);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.92;
      this.masterGain.connect(comp);

      // Stereo convolution reverb bus (warm sunlit terrace acoustics)
      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = this._createReverbImpulse(1.9, 2.8);
      const reverbOut = this.ctx.createGain();
      reverbOut.gain.value = 0.38;
      const reverbFilter = this.ctx.createBiquadFilter();
      reverbFilter.type = 'lowpass';
      reverbFilter.frequency.value = 3400;
      this.reverbNode.connect(reverbFilter);
      reverbFilter.connect(reverbOut);
      reverbOut.connect(this.masterGain);

      this.reverbSend = this.ctx.createGain();
      this.reverbSend.gain.value = 0.55;
      this.reverbSend.connect(this.reverbNode);

      // Dedicated buses
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = this.sfxEnabled ? 0.85 : 0;
      this.sfxBus.connect(this.masterGain);
      this.sfxBus.connect(this.reverbSend);

      this.voiceBus = this.ctx.createGain();
      this.voiceBus.gain.value = this.voiceEnabled ? 0.92 : 0;
      this.voiceBus.connect(this.masterGain);

      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 0;
      this.musicBus.connect(this.masterGain);

      const musicRev = this.ctx.createGain();
      musicRev.gain.value = 0.4;
      this.musicBus.connect(musicRev);
      musicRev.connect(this.reverbNode);

      this._noiseBuffer = this._createPinkNoise(2.4);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    if (!this._voicesLoaded) {
      this._preloadVoiceClips();
    }

    this.unlocked = true;
    this._updateMusicState();
  }

  _createReverbImpulse(seconds, decay) {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const impulse = this.ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, decay);
        data[i] = (Math.random() * 2 - 1) * env;
      }
    }
    return impulse;
  }

  _createPinkNoise(seconds) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.029;
      b1 = 0.985 * b1 + w * 0.032;
      b2 = 0.950 * b2 + w * 0.048;
      data[i] = (b0 + b1 + b2 + w * 0.18) * 0.65;
    }
    return buf;
  }

  async _preloadVoiceClips() {
    this._voicesLoaded = true;
    await Promise.all(
      VOICE_CLIPS.map(async (slug) => {
        try {
          const res = await fetch(`assets/voice/${slug}.mp3?v=3`);
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          const buf = await this.ctx.decodeAudioData(arr);
          this._voiceBuffers.set(slug, buf);
        } catch {
          // Silently skip if clip fails to load
        }
      })
    );
  }

  // =====================================
  // Mauritian Island Groove Sequencer
  // =====================================
  _updateMusicState() {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    if (this.musicEnabled) {
      this.musicBus.gain.setTargetAtTime(0.32, now, 0.55);
      this._startOceanSurf();
      if (!this._seqTimer) {
        this._step = 0;
        this._tickGroove();
        // ~86 BPM 8th-note grid (~348ms per step)
        this._seqTimer = setInterval(() => this._tickGroove(), 348);
      }
    } else {
      this.musicBus.gain.setTargetAtTime(0, now, 0.35);
      if (this._seqTimer) {
        clearInterval(this._seqTimer);
        this._seqTimer = null;
      }
    }
  }

  _startOceanSurf() {
    if (this._waveNode || !this._noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 280;

    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.095;
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    const g = this.ctx.createGain();
    g.gain.value = 0.16;

    src.connect(filter);
    filter.connect(g);
    g.connect(this.musicBus);
    src.start();
    this._waveNode = src;
  }

  _tickGroove() {
    if (!this.ctx || !this.musicEnabled || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    // Gentle human swing on odd 8th notes
    const swing = this._step % 2 === 1 ? 0.028 : 0;
    const t = now + swing;
    const barIdx = this._bar % PROGRESSION.length;
    const chord = PROGRESSION[barIdx];

    // 1. Soft Ravanne-inspired frame drum (warm syncopated heartbeat)
    if (this._step === 0 || this._step === 3 || this._step === 6) {
      this._playRavanne(t, this._step === 0 ? 0.28 : 0.16);
    }

    // 2. Soft brushed Kayamb shaker on offbeats
    if (this._step === 1 || this._step === 2 || this._step === 5 || this._step === 7) {
      this._playShaker(t, this._step === 2 || this._step === 7 ? 0.065 : 0.04);
    }

    // 3. Warm acoustic bass note on beat 1 and gentle bounce on beat 5
    if (this._step === 0) {
      this._playWarmBass(t, chord.root, 1.35, 0.22);
    } else if (this._step === 4) {
      this._playWarmBass(t, chord.root * 1.498, 0.7, 0.11); // soft 5th
    }

    // 4. Nylon-guitar fingerpicked strum on beat 1 and soft upbeat chord on step 4
    if (this._step === 0) {
      this._playNylonChord(t, chord.notes.slice(0, 4), 0.11, 2.2);
    } else if (this._step === 5) {
      this._playNylonChord(t, chord.notes.slice(1, 4), 0.06, 0.9);
    }

    // 5. Expressive wooden marimba melody
    const note = MELODY_BARS[barIdx][this._step];
    if (note) {
      this._playMarimba(t, note, 0.13);
    }

    this._step++;
    if (this._step >= 8) {
      this._step = 0;
      this._bar++;
    }
  }

  _playRavanne(t, vol) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, t);
    osc.frequency.exponentialRampToValueAtTime(58, t + 0.18);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    osc.connect(g);
    g.connect(this.musicBus);
    osc.start(t);
    osc.stop(t + 0.28);
  }

  _playShaker(t, vol) {
    if (!this._noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = 5400;
    hp.Q.value = 1.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.musicBus);
    src.start(t, Math.random() * 1.2, 0.12);
  }

  _playWarmBass(t, freq, dur, vol) {
    const osc = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(340, t);
    lp.frequency.exponentialRampToValueAtTime(140, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.musicBus);
    osc.start(t);
    osc.stop(t + dur + 0.04);
  }

  _playNylonChord(t, notes, vol, dur) {
    notes.forEach((f, idx) => {
      const start = t + idx * 0.028; // natural guitar finger-roll
      const osc = this.ctx.createOscillator();
      const over = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      over.type = 'sine';
      over.frequency.setValueAtTime(f * 2, start);

      const og = this.ctx.createGain();
      og.gain.value = 0.25;

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2100, start);
      lp.frequency.exponentialRampToValueAtTime(420, start + dur * 0.65);

      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(vol * (1 - idx * 0.08), start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      osc.connect(lp);
      over.connect(og);
      og.connect(lp);
      lp.connect(g);
      g.connect(this.musicBus);

      osc.start(start);
      over.start(start);
      osc.stop(start + dur + 0.05);
      over.stop(start + dur + 0.05);
    });
  }

  _playMarimba(t, freq, vol) {
    const osc = this.ctx.createOscillator();
    const click = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const cg = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    // Classic wooden marimba 4x harmonic attack transient
    click.type = 'sine';
    click.frequency.setValueAtTime(freq * 4, t);
    cg.gain.setValueAtTime(vol * 0.35, t);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.52);

    osc.connect(g);
    click.connect(cg);
    cg.connect(this.musicBus);
    g.connect(this.musicBus);

    osc.start(t);
    click.start(t);
    osc.stop(t + 0.55);
    click.stop(t + 0.06);
  }

  // =====================================
  // Tactile, Layered Sound Effects
  // =====================================
  _canPlay() {
    return this.ctx && this.sfxEnabled && this.ctx.state === 'running';
  }

  _playCrystalNote(t, freq, vol = 0.2, dur = 0.45) {
    // Warm fundamental + glistening bell overtone + tiny diamond click
    const fOsc = this.ctx.createOscillator();
    const oOsc = this.ctx.createOscillator();
    const tOsc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const og = this.ctx.createGain();
    const tg = this.ctx.createGain();

    fOsc.type = 'sine';
    fOsc.frequency.setValueAtTime(freq, t);

    oOsc.type = 'triangle';
    oOsc.frequency.setValueAtTime(freq * 2.0, t);
    og.gain.setValueAtTime(0.28, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.55);

    tOsc.type = 'sine';
    tOsc.frequency.setValueAtTime(freq * 3.01, t);
    tg.gain.setValueAtTime(0.14, t);
    tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    fOsc.connect(g);
    oOsc.connect(og);
    og.connect(g);
    tOsc.connect(tg);
    tg.connect(g);
    g.connect(this.sfxBus);

    fOsc.start(t);
    oOsc.start(t);
    tOsc.start(t);
    fOsc.stop(t + dur + 0.04);
    oOsc.stop(t + dur + 0.04);
    tOsc.stop(t + 0.12);
  }

  playSelect() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    this._playCrystalNote(t, 1174.66, 0.12, 0.14);
  }

  playChainTick(length) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const freq = CASCADE_SCALE[Math.min(Math.max(0, length - 1), CASCADE_SCALE.length - 1)];
    this._playCrystalNote(t, freq, 0.16, 0.24);
  }

  playSwap() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    if (this._noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(480, t);
      bp.frequency.exponentialRampToValueAtTime(1400, t + 0.08);
      bp.Q.value = 1.6;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.24, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.sfxBus);
      src.start(t, 0.1, 0.14);
    }
  }

  playInvalid() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    [0, 0.09].forEach((offset, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(i === 0 ? 195 : 155, t + offset);
      osc.frequency.exponentialRampToValueAtTime(110, t + offset + 0.075);
      g.gain.setValueAtTime(0.2, t + offset);
      g.gain.exponentialRampToValueAtTime(0.0001, t + offset + 0.09);
      osc.connect(g);
      g.connect(this.sfxBus);
      osc.start(t + offset);
      osc.stop(t + offset + 0.1);
    });
  }

  playMatch(combo = 1, count = 3) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const idx = Math.min(Math.max(0, combo - 1), CASCADE_SCALE.length - 1);
    const root = CASCADE_SCALE[idx];
    const intervals = count >= 5 ? [1, 1.25, 1.5, 2] : count >= 4 ? [1, 1.25, 1.5] : [1, 1.5];

    intervals.forEach((ratio, i) => {
      const start = t + i * 0.028;
      const human = 1 + (Math.random() - 0.5) * 0.006;
      const vol = Math.min(0.22, 0.13 + combo * 0.012);
      this._playCrystalNote(start, root * ratio * human, vol, 0.48 + i * 0.08);
    });

    // Subtle crisp glass pop transient
    if (this._noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 3200;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
      src.connect(hp);
      hp.connect(g);
      g.connect(this.sfxBus);
      src.start(t, Math.random(), 0.07);
    }
  }

  playCelebration(tier = 1) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const chords = [
      [587.33, 739.99, 880.0],
      [659.25, 880.0, 1174.66, 1479.98],
      [739.99, 987.77, 1174.66, 1479.98, 1760.0],
    ];
    const notes = chords[Math.min(tier, chords.length - 1)];
    notes.forEach((f, i) => {
      this._playCrystalNote(t + i * 0.045, f, 0.16, 0.72);
    });
  }

  playFlame() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    // Punchy sub-boom
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(145, t);
    sub.frequency.exponentialRampToValueAtTime(34, t + 0.42);
    sg.gain.setValueAtTime(0.5, t);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.46);
    sub.connect(sg);
    sg.connect(this.sfxBus);
    sub.start(t);
    sub.stop(t + 0.48);

    // Warm rolling fire whoosh
    if (this._noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuffer;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1800, t);
      lp.frequency.exponentialRampToValueAtTime(180, t + 0.44);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.65, t);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.48);
      src.connect(lp);
      lp.connect(ng);
      ng.connect(this.sfxBus);
      src.start(t, 0, 0.5);
    }
  }

  playStar() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    // Dual-detuned electric shimmer beam
    [-6, 6].forEach((detune) => {
      const osc = this.ctx.createOscillator();
      const bp = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.detune.value = detune;
      osc.frequency.setValueAtTime(240, t);
      osc.frequency.exponentialRampToValueAtTime(1850, t + 0.14);
      osc.frequency.exponentialRampToValueAtTime(360, t + 0.42);
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, t);
      bp.Q.value = 1.6;
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.46);
      osc.connect(bp);
      bp.connect(g);
      g.connect(this.sfxBus);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  playHypercube() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const notes = [587.33, 739.99, 880.0, 1174.66, 1479.98, 1760.0, 2349.32];
    notes.forEach((f, i) => {
      this._playCrystalNote(t + i * 0.04, f, 0.16, 0.65);
    });
  }

  playPowerCreate() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    [880, 1174.66, 1479.98, 1760].forEach((f, i) => {
      this._playCrystalNote(t + i * 0.036, f, 0.13, 0.42);
    });
  }

  playLevelUp() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    [587.33, 739.99, 880.0, 1174.66, 1479.98].forEach((f, i) => {
      this._playCrystalNote(t + i * 0.075, f, 0.19, 0.85);
    });
  }

  playTimeBonus() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    this._playCrystalNote(t, 880, 0.18, 0.25);
    this._playCrystalNote(t + 0.07, 1318.51, 0.2, 0.35);
  }

  playGameOver() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    [440.0, 392.0, 369.99, 293.66].forEach((f, i) => {
      this._playCrystalNote(t + i * 0.17, f, 0.16, 0.72);
    });
  }

  playClickTick() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    this._playCrystalNote(t, 1318.51, 0.11, 0.08);
  }

  /**
   * Plays studio-mastered neural MP3 voice clip via Web Audio (zero robotic TTS!).
   */
  speak(phrase) {
    if (!phrase) return;
    const rawSlug = phrase.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const slug = rawSlug.startsWith('level-') ? 'level-up' : rawSlug;

    if (this.sfxEnabled) {
      this.playCelebration(slug === 'legendary' || slug === 'cataclysm' ? 2 : 0);
    }

    if (!this.voiceEnabled || !this.ctx) return;
    const buf = this._voiceBuffers.get(slug);
    if (buf) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.voiceBus);
      src.start(this.ctx.currentTime);
    }
  }
}
