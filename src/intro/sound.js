// Minimal sound manager mirroring the site's sound slots (the site uses Howler).
// Audio files are NOT shipped: drop your own files at these paths. Missing files
// fail silently — nothing throws and the experience runs without audio.
// "main" is the birthday music: the synthesised music box unless MUSIC_SRC points at a file.
import { MUSIC_SRC, MUSIC_VOLUME, SOUND_EFFECTS } from './brand.js';
import { MusicBox } from './musicBox.js';

// The music box also renders the synthesised sound effects (blow-out, tings).
const musicBox = new MusicBox({ volume: 0.55 });
const useMusicBox = !MUSIC_SRC;

const SOUNDS = {
  main: { src: [MUSIC_SRC ?? ''].flat(), loop: true, volume: MUSIC_VOLUME ?? 0.5, fadeIn: 2.5 },
  transition: { src: ['/audio/effects/webm/transition.webm', '/audio/effects/mp3/transition.mp3'], rate: 0.5 },
  typing: { src: ['/audio/effects/webm/typing.webm', '/audio/effects/mp3/typing.mp3'], loop: true, volume: 0.2 },
  boom: { src: ['/audio/effects/webm/boom.webm', '/audio/effects/mp3/boom.mp3'] },
};

function pickSource(srcs) {
  const probe = document.createElement('audio');
  for (const s of srcs) {
    const ext = s.split('.').pop();
    const type = ext === 'mp3' ? 'audio/mpeg' : ext === 'webm' ? 'audio/webm; codecs=opus' : `audio/${ext}`;
    if (probe.canPlayType(type)) return s;
  }
  return srcs[srcs.length - 1];
}

/** Ease an audio element's volume to `to` over `seconds`. */
function fadeVolume(el, to, seconds) {
  cancelAnimationFrame(el._fade);
  const from = el.volume, t0 = performance.now();
  const step = () => {
    const k = Math.min(1, (performance.now() - t0) / (seconds * 1000));
    el.volume = from + (to - from) * k * k * (3 - 2 * k);
    if (k < 1) el._fade = requestAnimationFrame(step);
  };
  step();
}

class SoundManager {
  constructor() {
    this.muted = true;
    this.elements = new Map();
    this.listeners = new Set();
  }

  _get(id) {
    const def = SOUNDS[id];
    if (!def) return null;
    let el = this.elements.get(id);
    if (!el) {
      el = new Audio();
      el.preload = 'auto';
      el.loop = !!def.loop;
      el.volume = def.volume ?? 1;
      el.playbackRate = def.rate ?? 1;
      el.addEventListener('error', () => { el.dataset.failed = '1'; }, { once: true });
      el.src = pickSource(def.src);
      this.elements.set(id, el);
    }
    return el;
  }

  play(id) {
    if (id !== 'main' && !SOUND_EFFECTS) return; // only the background song
    if (id === 'main' && useMusicBox) {
      musicBox.setMuted(this.muted);
      musicBox.start();
      return;
    }
    musicBox.setMuted(this.muted);
    musicBox.wake();
    const el = this._get(id);
    if (!el || el.dataset.failed) return;
    el.muted = this.muted;
    if (!el.loop) el.currentTime = 0;
    const def = SOUNDS[id];
    el.playbackRate = def.rate ?? 1;
    if (def.fadeIn && el.paused) {
      el.volume = 0;
      fadeVolume(el, def.volume ?? 1, def.fadeIn);
    }
    el.play().catch(() => {});
  }

  stop(id) {
    if (id === 'main' && useMusicBox) { musicBox.stop(); return; }
    const el = this.elements.get(id);
    if (!el) return;
    el.pause();
    el.currentTime = 0;
  }

  setMuted(muted) {
    this.muted = muted;
    for (const [id, el] of this.elements) {
      // Fade the music back in when sound is switched on, rather than jumping in.
      if (!muted && el.muted && SOUNDS[id].fadeIn) { el.volume = 0; fadeVolume(el, SOUNDS[id].volume ?? 1, 1.5); }
      el.muted = muted;
    }
    musicBox.setMuted(muted);
    for (const fn of this.listeners) fn(muted);
  }

  /** Synthesised effects: 'blowout' | 'magic' (same whoosh + sparkle) | 'ting' */
  sfx(name, arg) {
    if (!SOUND_EFFECTS) return;
    musicBox.setMuted(this.muted);
    if (name === 'blowout' || name === 'magic') musicBox.blowout();
    else if (name === 'ting') musicBox.ting(arg);
  }

  toggleMuted() { this.setMuted(!this.muted); }


  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
}

export const sound = new SoundManager();
