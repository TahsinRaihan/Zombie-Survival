// Phase 4: Audio, screen shake, damage numbers, colorblind mode and quality
(function () {
  'use strict';

  const $ = id => document.getElementById(id);

  // ------------------------------------------------------------------
  // Audio (WebAudio synth — no external files needed)
  // ------------------------------------------------------------------
  const AudioSystem = {
    context: null,
    master: null,
    volume: 80,

    init() {
      if (this.context) {
        if (this.context.state === 'suspended') this.context.resume();
        return;
      }
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        this.context = new Ctx();
        this.master = this.context.createGain();
        this.master.gain.value = (this.volume / 100) * 0.35;
        this.master.connect(this.context.destination);
        if (this.context.state === 'suspended') this.context.resume();
      } catch (e) {
        console.warn('WebAudio unavailable:', e);
      }
    },

    setVolume(value) {
      this.volume = Math.max(0, Math.min(100, Number(value) || 0));
      if (this.master) this.master.gain.value = (this.volume / 100) * 0.35;
    },

    tone(type, from, to, duration, gain) {
      if (!this.context || !this.master) return;
      try {
        const now = this.context.currentTime;
        const osc = this.context.createOscillator();
        const g = this.context.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(Math.max(20, from), now);
        if (to && to !== from) {
          osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), now + duration);
        }
        g.gain.setValueAtTime(gain, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        osc.connect(g);
        g.connect(this.master);
        osc.start(now);
        osc.stop(now + duration + 0.02);
      } catch (e) { /* ignore */ }
    },

    noise(duration, gain) {
      if (!this.context || !this.master) return;
      try {
        const rate = this.context.sampleRate;
        const buffer = this.context.createBuffer(1, rate * duration, rate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        const src = this.context.createBufferSource();
        src.buffer = buffer;
        const g = this.context.createGain();
        g.gain.value = gain;
        src.connect(g);
        g.connect(this.master);
        src.start();
      } catch (e) { /* ignore */ }
    },

    play(name) {
      if (!this.context) return;
      if (this.context.state === 'suspended') this.context.resume();
      switch (name) {
        case 'shoot': this.tone('square', 220, 70, 0.07, 0.12); break;
        case 'pistol': this.tone('square', 330, 90, 0.08, 0.13); this.noise(0.03, 0.05); break;
        case 'shotgun': this.noise(0.12, 0.18); this.tone('sawtooth', 150, 55, 0.14, 0.12); break;
        case 'smg': this.tone('square', 260, 120, 0.045, 0.09); break;
        case 'rifle': this.tone('sawtooth', 300, 110, 0.07, 0.11); this.noise(0.04, 0.05); break;
        case 'sniper': this.tone('sawtooth', 180, 40, 0.22, 0.2); this.noise(0.1, 0.12); break;
        case 'rocket': this.noise(0.2, 0.2); this.tone('sawtooth', 90, 40, 0.26, 0.16); break;
        case 'flame': this.noise(0.12, 0.07); break;
        case 'laser': this.tone('sine', 1200, 300, 0.12, 0.12); break;
        case 'beam': this.tone('sine', 900, 380, 0.1, 0.1); break;
        case 'hit': this.noise(0.05, 0.1); break;
        case 'kill': this.tone('sawtooth', 160, 50, 0.14, 0.12); break;
        case 'hurt': this.tone('square', 110, 55, 0.22, 0.18); break;
        case 'playerHurt':
          this.tone('sawtooth', 165, 38, 0.34, 0.26);
          this.tone('square', 90, 40, 0.22, 0.16);
          this.noise(0.09, 0.11);
          break;
        case 'pickup': this.tone('sine', 660, 990, 0.16, 0.14); break;
        case 'wave': this.tone('sawtooth', 300, 460, 0.22, 0.1); break;
        case 'boss': this.tone('sawtooth', 70, 45, 0.7, 0.22); break;
        case 'bossdown': this.tone('sawtooth', 140, 40, 0.9, 0.22); break;
        case 'levelup': this.tone('sine', 440, 880, 0.4, 0.16); break;
        case 'gameover': this.tone('sine', 220, 55, 0.9, 0.2); break;
        case 'victory': this.tone('sine', 523, 1046, 0.8, 0.18); break;
        case 'explosion': this.noise(0.4, 0.28); this.tone('sawtooth', 120, 30, 0.5, 0.22); break;
        case 'shield': this.tone('sine', 500, 1000, 0.25, 0.14); break;
        case 'spit': this.tone('sine', 300, 120, 0.12, 0.1); break;
        case 'scream': this.tone('sawtooth', 700, 300, 0.35, 0.12); break;
        case 'switch': this.tone('square', 500, 700, 0.05, 0.08); break;
        default: break;
      }
    }
  };

  // ------------------------------------------------------------------
  // Screen shake
  // ------------------------------------------------------------------
  const ScreenShake = {
    intensity: 0,
    timer: 0,

    shake(intensity, duration) {
      this.intensity = Math.max(this.intensity, Math.min(intensity || 3, 7));
      this.timer = Math.max(this.timer, Math.min(duration || 0.2, 0.35));
    },

    update(dt) {
      if (this.timer > 0) {
        this.timer -= dt;
        if (this.timer <= 0) {
          this.timer = 0;
          this.intensity = 0;
        }
      }
    },

    getOffset() {
      if (this.timer <= 0) return { x: 0, y: 0 };
      const amount = this.intensity * (this.timer * 3);
      return {
        x: (Math.random() - 0.5) * amount,
        y: (Math.random() - 0.5) * amount
      };
    }
  };

  // ------------------------------------------------------------------
  // Damage numbers
  // ------------------------------------------------------------------
  const DamageNumberSystem = {
    show(x, y, damage, isCrit, isPlayer) {
      const container = $('damage-numbers');
      if (!container) return;
      const el = document.createElement('div');
      el.className = 'damage-number' + (isPlayer ? ' player-hit' : '');
      el.textContent = (isPlayer ? '\u2212' : (isCrit ? '\u2605 ' : '')) + Math.round(damage);
      if (isCrit) el.style.color = '#ff6b6b';
      el.style.left = (x + (Math.random() - 0.5) * 24) + 'px';
      el.style.top = y + 'px';
      el.style.opacity = '1';
      container.appendChild(el);

      requestAnimationFrame(function () {
        el.style.transition = 'transform .7s ease-out, opacity .7s ease-out';
        el.style.transform = 'translate(-50%, -160%)';
        el.style.opacity = '0';
      });

      setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 750);
    }
  };

  // ------------------------------------------------------------------
  // Quality presets
  // ------------------------------------------------------------------
  const QualityPresets = {
    presets: {
      low: { particles: 10, pixelRatio: 1 },
      medium: { particles: 25, pixelRatio: 1.5 },
      high: { particles: 40, pixelRatio: 2 }
    },
    current: 'medium',

    setQuality(quality) {
      if (!this.presets[quality]) return;
      this.current = quality;
      if (window.Game) window.Game.setQuality(quality);
    }
  };

  // ------------------------------------------------------------------
  // Colorblind mode
  // ------------------------------------------------------------------
  const ColorblindMode = {
    enabled: false,

    set(enabled) {
      this.enabled = !!enabled;
      document.body.classList.toggle('colorblind-mode', this.enabled);
      const btn = $('colorblind-btn');
      if (btn) btn.textContent = 'Colorblind: ' + (this.enabled ? 'On' : 'Off');
      try { localStorage.setItem('zs_colorblind', this.enabled ? '1' : '0'); } catch (e) { /* ignore */ }
    },

    toggle() {
      this.set(!this.enabled);
    },

    adjustColor(color) {
      if (!this.enabled) return color;
      const c = parseInt(String(color).replace('#', ''), 16);
      if (isNaN(c)) return color;
      const r = (c >> 16) & 255;
      const g = (c >> 8) & 255;
      const b = c & 255;
      const nr = Math.round(0.567 * r + 0.433 * g);
      const ng = Math.round(0.272 * r + 0.733 * g);
      return '#' + nr.toString(16).padStart(2, '0') + ng.toString(16).padStart(2, '0') + b.toString(16).padStart(2, '0');
    }
  };

  // ------------------------------------------------------------------
  // Wire up
  // ------------------------------------------------------------------
  window.AudioSystem = AudioSystem;
  window.ScreenShake = ScreenShake;
  window.DamageNumberSystem = DamageNumberSystem;
  window.QualityPresets = QualityPresets;
  window.ColorblindMode = ColorblindMode;

  document.addEventListener('DOMContentLoaded', function () {
    let saved = false;
    try { saved = localStorage.getItem('zs_colorblind') === '1'; } catch (e) { /* ignore */ }
    ColorblindMode.set(saved);

    const save = window.SaveSystem ? window.SaveSystem.load('game') : null;
    if (save && save.settings) AudioSystem.setVolume(save.settings.volume);

    // First user gesture unlocks WebAudio.
    const unlock = function () {
      AudioSystem.init();
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
    };
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', unlock);
  });
})();
