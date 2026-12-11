// Copy for the entrance — change these to personalise it.
import { eveningOf, moonPhaseAngle, moonName } from '../story/moon.js';
// BRAND_WORD renders as the wordmark (loader + header); the last BRAND_ACCENT_LETTERS
// letters are tinted with --primary and bounce while the loader runs.
export const BRAND_WORD = 'rithu';
export const BRAND_ACCENT_LETTERS = 2;

/** Teaser under the loader wordmark. */
export const LOADER_TEASER = 'A little world made just for you, Rithu';

// Hero copy (not personalised yet; the next step after the loader + gate).
export const TAGLINE = 'Award-winning websites and digital products for the brands of tomorrow';
export const HERO_TITLE_LEAD = 'Where';
export const HERO_TITLE_REST = 'ambitious ideas become interfaces people remember';
export const PAGE_TITLE = 'Rithu — a little world made just for you';

/**
 * Gate question asked before the gift opens. Only the person it's for should know the answer.
 * Leave `answers` empty to skip the question. Matching ignores case, spaces and punctuation.
 * Note: the answer ships in the page's JavaScript, so it's a sweet ritual, not real security.
 */
export const GATE = {
  question: 'What’s my nickname for you?',
  answers: [], // e.g. ['ri', 'rithuuu']
  wrongHints: ['Hmm… not quite. Try again', 'Think harder, birthday star…', 'One more try'],
  giveUpAfter: 3, // after this many misses, let them in anyway
  giveUpText: 'Close enough. Come in, you',
  correctText: 'That’s you.',
};

/**
 * Background music. null → built-in music-box "Happy Birthday" (synthesised, no file needed).
 * Or your own song in /public/audio/: one path, or several formats (the first the browser
 * can play is used). MUSIC_VOLUME keeps it soft under the scene (0..1).
 */
export const MUSIC_SRC = ['/audio/our-song.webm', '/audio/our-song.mp3'];
export const MUSIC_VOLUME = 0.5;
/** false = only the background song (no chimes, whooshes, typing or boom effects). */
export const SOUND_EFFECTS = false;

/**
 * The particle story after "Open your gift". The glowing cloud forms the "r" during the
 * entrance; then each scroll (wheel / swipe / ↓) glides the camera around the figure to
 * the next pane, exactly like the original site's 5-pane hero, and the figure morphs:
 *   r → age → heart → the wish (cake or dandelion, see WISH_MODE) → heart that keeps beating.
 * The wish becomes a star in the sky. Three more panes follow (src/story/SecondStory.js):
 * the star drifts down and a butterfly comes out of it, a young man reaches for it, and it
 * turns into a young woman beside him. Then three night panes: the day turns to night as
 * she scrolls, the moon appears in the shape it had on MOON_NIGHT.date, and their talk
 * (NIGHT_TALK) appears line by line in the sky.
 * Captions are optional (null = none).
 */
export const BIRTHDAY = {
  name: 'Rithu',
  age: 25, // ← set the real age
  candles: 3, // thick candles read best as particles; 1–5 all work
  screens: [
    { shape: 'r', caption: 'It all starts with you' },
    { shape: 'age', caption: null }, // filled in below with the age
    { shape: 'heart', caption: 'and every one of them, loved' },
    { shape: 'wish', caption: null }, // the wish pane: shape + words come from WISH below
    { shape: 'heart', caption: 'Happy birthday, Rithu', sub: 'Your wish is on its way ✦' },
    // Second story: the heart becomes a butterfly, and the butterfly becomes her.
    { id: 'butterfly', caption: 'Then one day, a butterfly appeared' },
    { id: 'reach', caption: 'He reached out…' },
    { id: 'together', caption: 'A butterfly, gifted by the universe', sub: 'And it stayed ✦', captionDelay: 3.2 },
    // Night: the sky darkens with the scroll, the moon of her date appears, they talk.
    { id: 'night', caption: 'And the day turned into night', sub: 'They were still talking ✦' },
    { id: 'moon', caption: null }, // filled in below from MOON_NIGHT
    { id: 'talk', caption: null }, // the lines of NIGHT_TALK appear in the sky instead
  ],
  scrollHint: 'Scroll',
};

/**
 * How she makes her wish (pane 4). Both end the same way: the wish becomes a star in the
 * sky, and in the second story the butterfly comes out of that star.
 *   'hold'      — a birthday cake: press and hold; the flames grow, specks of light gather
 *                 from the meadow, and the three flames rise and become the star.
 *   'dandelion' — a dandelion: swipe across it (finger, mouse drag, or two-finger swipe on a
 *                 trackpad; Space also works); its seeds scatter on the meadow's wind and
 *                 one glowing seed floats up to become the star.
 * Try either without editing: add ?wish=hold or ?wish=dandelion to the address.
 */
export const WISH_MODE = 'hold'; // chosen: press and hold
export const WISH = {
  hold: {
    caption: 'Close your eyes and make a wish',
    sub: 'then press and hold ✦',
    action: 'Hold to wish', // label under the ring
    first: 'Make your wish first ✦', // if she tries to scroll on before wishing
  },
  dandelion: {
    caption: 'Make a wish…',
    sub: 'then swipe across the dandelion',
    action: 'Swipe across', // label on the hint
    first: 'Make your wish first ✦',
  },
};
BIRTHDAY.screens[1].caption = `${BIRTHDAY.age} years of you`;

/**
 * The moon in the night panes has the shape it really had on the evening of this date.
 *   date: 'YYYY-MM-DD'. Her date of birth → "the night you were born";
 *         this year's birthday → "your birthday night"; null → tonight's moon.
 *   hour / utcOffset: the local evening hour and time zone it is worked out for (India = 5.5).
 * Try any date without editing: add ?moon=2001-12-12 to the address.
 */
export const MOON_NIGHT = {
  date: null, // ← set her date, e.g. '2001-12-12'
  hour: 21,
  utcOffset: 5.5,
};
const moonQuery = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('moon') : null;
const moonEvening = eveningOf(moonQuery || MOON_NIGHT.date, MOON_NIGHT.hour, MOON_NIGHT.utcOffset);
/** Phase of that moon, radians: 0 = new, π = full (see src/story/moon.js). */
export const MOON_PHASE = moonPhaseAngle(moonEvening.date);
{
  const born = moonEvening.given && moonEvening.year < new Date().getFullYear();
  const moonPane = BIRTHDAY.screens.find((sc) => sc.id === 'moon');
  moonPane.caption = !moonEvening.given ? 'Tonight’s moon, just for you' : born ? 'The moon on the night you were born' : 'The moon on your birthday night';
  moonPane.sub = `${moonEvening.label} · ${moonName(MOON_PHASE)} ✦`;
}

/**
 * What they say under the moon (last pane). The lines appear in the night sky one by one
 * as she scrolls. who: 'he' | 'she'.
 */
export const NIGHT_TALK = [
  { who: 'he', text: 'Do you know how the moon looked on the night you were born?' },
  { who: 'she', text: 'No… tell me.' },
  { who: 'he', text: 'Exactly like this one.' },
  { who: 'she', text: 'You looked it up?' },
  { who: 'he', text: 'I wanted to see the first sky that saw you.' },
  { who: 'she', text: 'And what did it say?' },
  { who: 'he', text: 'That it had been waiting for you. Happy birthday, Rithu.' },
];

/** Fill every [data-brand-*] element with the copy above. */
export function renderWordmarks(root = document) {
  const split = BRAND_WORD.length - BRAND_ACCENT_LETTERS;
  for (const el of root.querySelectorAll('[data-brand-wordmark]')) {
    el.textContent = '';
    const head = document.createElement('span');
    head.className = 'wordmark__head';
    head.textContent = BRAND_WORD.slice(0, split);
    const tail = document.createElement('span');
    tail.className = 'wordmark__tail';
    tail.textContent = BRAND_WORD.slice(split);
    el.append(head, tail);
    el.setAttribute('aria-label', BRAND_WORD);
  }
  for (const el of root.querySelectorAll('[data-brand-tagline]')) el.textContent = TAGLINE;
  for (const el of root.querySelectorAll('[data-brand-teaser]')) el.textContent = LOADER_TEASER;
  const lead = root.querySelector('[data-brand-title-lead]');
  if (lead) lead.textContent = HERO_TITLE_LEAD;
  const rest = root.querySelector('[data-brand-title-rest]');
  if (rest) rest.textContent = HERO_TITLE_REST;
  document.title = PAGE_TITLE;
}

/**
 * Realistic characters for the second story: rigged humanoid .glb files in T-pose
 * (e.g. Avaturn "Avatar (T-Pose)" exports) placed in /public/models. null = use the
 * built-in stylised figure for that role.
 */
export const AVATARS = {
  man: '/models/me.glb',
  // "Sophia Animated 003" by Renderpeople, CC BY 4.0 (credit shown on the site):
  // https://sketchfab.com/3d-models/sophia-animated-003-animated-3d-woman-dc448c3be0e74f96a55fb475a13433cf
  woman: '/models/sophia.glb',
};

/**
 * How the young woman looks:
 * 'photo'  = a real woman (photo or video in WOMAN_PHOTO) turned into white light, like an
 *            over-exposed photograph (src/story/figures/PhotoFigure.js)
 * 'light'  = an illustration made of light, drawn in code (no 3D model): a white glowing
 *            silhouette seen from behind, head in profile turned to him, long hair
 *            streaming in the wind (src/story/figures/LightFigure.js)
 * 'spirit' = the 3D model in AVATARS.woman, rendered as white light
 * 'toon'   = the cel-shaded stylised figure
 */
export const WOMAN_LOOK = 'photo';

/**
 * Her picture for WOMAN_LOOK 'photo' (see PHOTO_FIGURE in src/story/figures/PhotoFigure.js
 * for every setting). Try one without editing: ?photo=/her/her.mp4
 */
// A young woman made of soft light, sitting, seen from behind: made for this scene with
// Google Gemini from our prompt (Gemini's sparkle mark painted out). She looked to the
// right in the picture, so she is mirrored to face him. Her hair sways in the breeze.
// (Tried before: bench-girl.jpg from Pinterest looked flat; hair-behind.mp4 read as a
// ghost; sitting-sunset.mp4 was a real silhouette but a stranger on a rock.)
export const WOMAN_PHOTO = {
  SRC: '/her/her-light.png',
  KEY: 'light', // a bright figure on a pure black background
  THRESHOLD: 0.17, // background 0 %, her 55–95 %; most of the picture's haze around her (5–20 %) is left out
  SOFT: 0.11, // a wide soft edge, so her hair fades out gently instead of cutting off
  COLOR: 'image', // keep her own shading: hair, shoulders, the folds of the dress
  TINT: 0.45, // her skin was a little pink: turn it towards lilac white
  BRIGHT: 1.05,
  HAIR: [0.19, 0.4, 0.47, 0.82], // her hair, down her back (picture u0, v0, u1, v1)
  // Her head, so it can turn up towards the moon: neck pivot (u, v), head centre (u, v), radius
  HEAD: [0.457, 0.605, 0.446, 0.731, 0.13],
  HEAD_TURN: 0.22, // how far it turns (radians)
  HEAD_LIFT: 0.008, // how far it lifts
  SWAY: 0.005,
  CROP: [0.185, 0.089, 0.87, 0.83], // all of her, from her hand on the ground to above her hair
  HEIGHT: 1.12, // sized to him: her head a little smaller than his, as a woman's is
  ANCHOR: [0.406, 0.075], // under her hips, on the picture as it is
  MIRROR: true, // she faces him
  SEAT: 0.06,
  RIGHT: 0.64, // right beside him, her folded legs just by his knee
  GLOW: 0.35, // she already glows in the picture: only a soft bloom, no extra light
  GLOW_ABOVE: 0.4, // nothing glows up through the grass (it hides her up to about here)
  DEPTH: 0.12, // she is rounded, not a flat card
  ROUND: 0.12,
  SHADE: 0.3, // the scene's light (sun by day, moon by night) shapes her
  TURN: 0.6, // she turns only part of the way to the camera, so her volume shows as it moves
};
