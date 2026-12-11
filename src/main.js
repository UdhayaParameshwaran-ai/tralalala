// Entry point: renderer → world → camera rig → post pipeline → hero text → loader gate → intro.
// Frame order mirrors the site: camera composer → world (reflection + sims) → text → composer.
import gsap from 'gsap';
import * as THREE from 'three';
import { createRenderer, Pipeline } from './post/Pipeline.js';
import { CameraRig } from './world/CameraRig.js';
import { World } from './world/World.js';
import { setLoaderRenderer } from './loaders.js';
import { HeroText } from './intro/HeroText.js';
import { IntroSequence } from './intro/IntroSequence.js';
import { Loader, attachButtonGradient } from './intro/Loader.js';
import { renderWordmarks } from './intro/brand.js';
import { sound } from './intro/sound.js';
import { BirthdayStory } from './story/BirthdayStory.js';
import { Betta } from './world/Betta.js';
import { NIGHT } from './config.js';

async function boot() {
  renderWordmarks();
  const loader = new Loader(document.querySelector('.loader'));
  for (const c of document.querySelectorAll('.ui .button__gradient')) attachButtonGradient(c);

  const container = document.getElementById('scene');
  const renderer = createRenderer(container);
  setLoaderRenderer(renderer);

  const world = new World(renderer);
  await world.init((p) => loader.setProgress(p));

  const rig = new CameraRig(world.camera, world.particles.points, world.scene);
  let betta = null;
  const pipeline = new Pipeline(renderer, world.scene, world.camera, [world.glow.effect]);
  // Night (the last panes): darker corners, and the fish dims with the lake.
  world.onNight = (v) => {
    pipeline.vignetteEffect.darkness = 0.5 + (NIGHT.vignette - 0.5) * v;
    betta?.setNight(v);
  };

  // Text is rasterised from the DOM, so fonts must be ready first.
  await document.fonts.ready;
  const heroText = new HeroText(world.camera, world.scene, document.querySelector('[data-text-screen="hero-1"]'));
  for (const m of heroText.meshes) world.addReflectionHidden?.(m);
  // The agency headline isn't part of the gift: keep the object (the intro timeline drives
  // its uniforms) but never show it.
  heroText.hidden = true;

  // Birthday morph story (cloud → r → age → heart → cake → heart). Builds its shapes now
  // and turns the figure into the loose cloud while the loader is still up.
  const story = new BirthdayStory(world, document.querySelector('.ui'));
  await story.prepare();
  window.__story = story; // handy for testing from the console

  // One betta fish swimming in the lake.
  betta = new Betta({ height: world.grassField.heightSampler(renderer), waterY: world.grassField.getWaterMesh().position.y });
  world.scene.add(betta.group);
  world.addReflectionHidden(betta.group);
  window.__betta = betta;

  // Warm shaders before the first visible frame.
  try { await renderer.compileAsync(world.scene, world.camera); } catch { renderer.compile(world.scene, world.camera); }

  // ---- input / resize ---------------------------------------------------
  window.addEventListener('pointermove', (e) => {
    rig.onPointerMove((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    world.onPointerMove(e);
  });
  window.addEventListener('resize', () => {
    world.camera.aspect = window.innerWidth / window.innerHeight;
    world.camera.updateProjectionMatrix();
    world.onResize?.();
    rig.onResize();
    pipeline.resize();
    world.glow.resize(); // after the renderer has its new size
    heroText.resize();
    story.onResize();
  });

  world.onBurst = () => sound.play('boom');

  const soundBtn =document.querySelector('[data-sound-toggle]');
  const syncSoundBtn = (muted) => soundBtn?.classList.toggle('is-on', !muted);
  sound.onChange(syncSoundBtn);
  soundBtn?.addEventListener('click', () => {
    sound.toggleMuted();
    if (!sound.muted) sound.play('main');
  });

  // ---- test only: look at the couple from another side --------------------
  // ?view=front (from the lake, facing them), ?view=side, ?view=orbit (slowly round them),
  // or ?view=<degrees> (0 = behind them as in the story, 180 = in front). Not for the gift.
  const viewParam = new URLSearchParams(location.search).get('view');
  const VIEWS = { front: 180, side: 90, back: 0 };
  const testView = viewParam != null ? (viewParam === 'orbit' ? 'orbit' : VIEWS[viewParam] ?? Number(viewParam)) : null;
  const _tv = { eye: new THREE.Vector3(), at: new THREE.Vector3(), mid: 0 };
  const placeTestView = (t) => {
    const man = story.act2?.man, woman = story.act2?.woman;
    if (!man?.root || !woman?.root?.parent) return;
    // the middle of the two of them, in his own frame (he looks along -z)
    const mid = (woman.cfg?.RIGHT ?? 0.64) / 2;
    const deg = testView === 'orbit' ? (t * 12) % 360 : testView;
    const a = THREE.MathUtils.degToRad(deg), dist = 3.2;
    // 0° = behind them (+z), 180° = in front of them (-z)
    _tv.eye.set(mid + Math.sin(a) * dist, 0.95, Math.cos(a) * dist);
    man.toParent(_tv.eye, _tv.eye);
    man.toParent(_tv.at.set(mid, 0.5, 0), _tv.at);
    world.camera.position.copy(_tv.eye);
    world.camera.lookAt(_tv.at);
  };

  // ---- frame loop (gsap ticker, as on the site) -------------------------
  let clock = 0;
  const tick = (_time, deltaMs) => {
    const dt = Math.min(deltaMs / 1000, 0.1);
    clock += dt;
    const t = world.time ?? clock;
    story.update(dt, t);
    betta.update(dt, t);
    rig.update(dt, t, world.burstIntensity ?? 0);
    if (testView) placeTestView(t);
    world.animate(dt);
    heroText.update(world.time ?? clock);
    world.glow.render(); // her light: drawn and blurred on its own, added by the composer
    pipeline.render(dt, clock);
  };
  gsap.ticker.add(tick);
  document.addEventListener('visibilitychange', () => (document.hidden ? gsap.ticker.sleep() : gsap.ticker.wake()));

  loader.setReady();

  // ---- entrance -----------------------------------------------------------
  const { withAudio } = await loader.waitForEnter();
  sound.setMuted(!withAudio);
  syncSoundBtn(!withAudio);
  sound.play('main');

  const intro = new IntroSequence({
    transitionProgress: pipeline.transitionProgress,
    rig,
    heroText,
    uiSelector: '.ui',
    onComplete: () => {
      // The periodic energy pulse is switched on by the story once the candles are out.
      pipeline.completeIntro();
    },
  });
  intro.play();
  story.play({ rig, heroText });
  window.__rig = rig;
}

boot().catch((err) => {
  console.error('[boot]', err);
});
