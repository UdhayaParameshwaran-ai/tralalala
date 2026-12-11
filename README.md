# emotion-r-hero

Rebuild of the emotion-agency.com hero entrance (three.js r185 + GSAP + postprocessing),
with the particle mark changed from "ə" to "r".

```
npm install
npm run dev        # http://localhost:5173 (or the port Vite prints)
```

`/test-world.html` renders the 3D world alone (no intro/post) for debugging.

## Where things live

| Piece | File |
|---|---|
| All tuned constants (colours, physics, counts) | `src/config.js` |
| Particle mark outline ("r") | `src/particles/glyph.js` → `R_PATH` |
| Particle GPU sim + render | `src/particles/Particles.js`, `shaders.js` |
| Sky, rocks, leaves/fireflies, wind | `src/world/Sky.js`, `Mountains.js`, `Atmosphere.js`, `Wind.js` |
| Grass, terrain, water | `src/world/grass/` |
| Energy pulse + floor ripple | `src/world/EnergyBurst.js` |
| Camera orbit / parallax | `src/world/CameraRig.js` |
| Post-processing, ring reveal, cursor fluid | `src/post/` |
| Loader, Enter gate, entrance timeline, WebGL headline | `src/intro/` |
| Brand word / copy | `src/intro/brand.js` |

## Birthday version (Rithu)

| What | Where |
|---|---|
| Name, age, candle count, captions, timing, nickname gate, music | `src/intro/brand.js` (`BIRTHDAY`, `GATE`, `MUSIC_SRC`) |
| Particle colours (`lilac` default / `goldPink`) | `src/config.js` → `ACTIVE_PALETTE` |
| Morph shapes (cloud, heart, age text, cake) | `src/particles/shapes.js` |
| Story panes, shape per scroll, the wish | `src/story/BirthdayStory.js` |
| How she makes her wish: hold the cake, or swipe the dandelion (`?wish=hold` / `?wish=dandelion` to compare) | `WISH_MODE` + `WISH` texts in `src/intro/brand.js`; dandelion shape in `src/particles/shapes.js` |
| The wish star (and the glowing specks) — the butterfly later comes out of it | `src/story/WishLights.js`; its spot in the sky: `STAR_OFFSET` in `BirthdayStory.js` |
| Progressive scroll like the site (smoothed, stops where you stop; distance per screen `PANE_VH`, smoothing `SMOOTH`; arrow / Page keys glide a whole screen) | `SCROLL` in `src/story/StoryScroll.js` |
| 360° scroll orbit (port of the site's camera orbit) | `src/world/CameraRig.js` → `setOrbitProgress` |
| Music box + blow-out sound | `src/intro/musicBox.js` |
| Second story (butterfly → young man reaches → young woman beside him → night → moon → talk): pane logic, seats, camera path per aspect ratio | `src/story/SecondStory.js` (`ACT2`, `LAYOUTS`) |
| When the sky darkens / the moon rises while scrolling | `ACT2.NIGHT`, `ACT2.MOON` in `src/story/SecondStory.js` |
| Night colours (sky, clouds, fog, light, vignette) and the moon's size | `NIGHT`, `MOON` in `src/config.js` |
| The moon's shape: the date it is worked out for (her birth date / birthday; null = tonight) | `MOON_NIGHT` in `src/intro/brand.js`, or `?moon=2001-12-22` |
| How the moon looks (its real seas and rayed craters, small craters, lilac colouring, faint dark side); `MOON.TINT` is its lilac | `src/world/Moon.js`, `MOON` in `src/config.js` |
| Their talk in the night sky (the lines, who says each) | `NIGHT_TALK` in `src/intro/brand.js` |
| How the talk appears (when, how many lines stay) | `TALK` in `src/story/SkyTalk.js`, styles `.sky-talk` in `src/style.css` |
| Their little unscripted actions (nods, laughs, looking at the lake, hand to his neck, her hand through her hair, pointing at the moon…) | `BEATS` in `src/story/SecondStory.js` |
| Her glow (a real bloom: strength near her / far, colours by day and night) | `GLOW` in `src/post/Glow.js` |
| The betta fish in the lake (where it swims, size, speed, colours) | `BETTA` in `src/world/Betta.js` |
| Realistic avatars (which .glb is used for him / her; null = built-in figure) | `AVATARS` in `src/intro/brand.js`; files in `public/models/` (`me.glb` = him) |
| How an avatar sits / reaches / points (seat height, feet, hands, finger curl, extra lighting) | `AVATAR` in `src/story/figures/AvatarFigure.js` |
| The built-in stylised characters (fallback) and their cel-shaded material | `src/story/figures/Figure.js` (`FIGURE_COLORS`), `figureMaterial.js` |
| Her look: 'photo' = a real woman from a picture/video turned into light (default); 'light' = drawn in code; 'spirit' = the 3D model as light; 'toon' = stylised figure | `WOMAN_LOOK` in `src/intro/brand.js` |
| Her picture: which file, how she is keyed out (threshold), the crop around her, her height, her glow | `WOMAN_PHOTO` in `src/intro/brand.js` (all settings: `PHOTO_FIGURE` in `src/story/figures/PhotoFigure.js`) |
| Try another picture / video without editing | `?photo=/her/x.jpg&photoKey=light&photoThreshold=0.85&photoCrop=u0,v0,u1,v1&photoHeight=0.95` |
| Her current picture: a glowing woman sitting, seen from behind, made with Google Gemini from our prompt (sparkle mark painted out). Kept in her own shading (`COLOR: 'image'`), tinted lilac (`TINT`), mirrored to face him, hair swaying (`HAIR`, `SWAY`) | `public/her/her-light.png`, `WOMAN_PHOTO` in `src/intro/brand.js` |
| Her volume and size: `HEIGHT` (size next to him), `DEPTH` / `ROUND` (how rounded she is), `SHADE` (how the sun or moon shapes her), `TURN` (how far she turns to the camera), `GLOW_ABOVE` / `GLOW` (no light shining up through the grass) | `WOMAN_PHOTO` in `src/intro/brand.js` |
| Try another clip without editing | `?photo=/her/x.mp4&photoKey=dark&photoClip=15,29&photoRim=1&photoAnchor=0.37,-0.22` |
| Her drawing (outline of skirt, torso, head in profile, hair; arm poses) | `LIGHT_FIGURE` and the `draw…` functions in `src/story/figures/LightFigure.js` |
| Her old model (only used if `WOMAN_LOOK` is 'spirit'): "Sophia Animated 003" by Renderpeople, CC BY 4.0; its credit line (`index.html` `.credits`) shows only then | `public/models/sophia.glb`, `AVATARS.woman` |
| How she sits (feet, knees, which hand is planted, lean) | `AVATAR_POSES.woman` in `src/story/figures/AvatarFigure.js` |
| Preview another model for her without editing code | `?woman=/models/x.glb` |
| The glowing silhouette (how solid, shading, rim, bloom layers `HALOS`) | `SPIRIT` in `src/story/figures/spiritMaterial.js` |
| Her hair of light (strand counts, length, width, brightness, wind) | `WISPS` in `src/story/figures/HairWisps.js` |
| Butterfly particle shape; wing flapping | `src/particles/shapes.js` → `butterflyTarget`; `uFlap` in `src/particles/shaders.js` |

Preview a pane directly with `?step=age`, `?step=heart`, `?step=cake`, `?step=finale`,
`?step=butterfly`, `?step=reach` or `?step=together`.
The mic is only requested at the cake when sound is on; tapping (or Space/Enter) always works.

## Changing the mark

- Edit `R_PATH` in `src/particles/glyph.js` (SVG-style commands, y down), or
- set `MARK.svgUrl = '/my-logo.svg'` in `src/config.js` to sample any single-shape SVG.
- `MARK.depthRatio` controls extrusion thickness; `MARK.fitSize` the overall size.

## Before shipping publicly

`public/models/mountain.glb`, `public/grass_text/*.ktx2`, `public/water/*`, `public/water_map.png`,
`public/noise.jpg`, `public/fallLeaf.png` and the shader code are taken from emotion-agency.com for study.
Replace them with your own assets/implementations before any public release. Fonts are free substitutes
(Instrument Serif / Inter / IBM Plex Mono) set via CSS variables in `src/style.css`.
