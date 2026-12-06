# AGENTS.md — ar-engine

## Project overview

WebGPU audio-reactive visual engine. A C/WASM DSP core analyses incoming PCM and
exposes a small per-frame feature vector; a WebGPU particle/render layer turns those
features into visuals. Deploys from `web/` to `alterfo.github.io/ar/`.

## Key paths

- `engine/engine.c` — DSP: radix-2 FFT → `g_magnitude[half]`, 4-band RMS envelopes,
  spectral-flux beat detector, BPM, spectral descriptors (centroid/tonalness).
- `engine/engine.h` — public C ABI: `AudioFrame` struct + lifecycle functions.
- `engine/test_fft.c` — native C unit tests (compile with `cc`, no Emscripten needed).
- `engine/Makefile` — `make -C engine` rebuilds `web/engine.wasm` + `web/engine.js`
  (gitignored build artifacts) via `emcc`; `EXPORTED_FUNCTIONS` fixes the WASM surface.
- `web/audio.js` — JS↔WASM bridge; reads the `AudioFrame` floats from the WASM heap.
  Inputs: file buffer, tab capture (`connectStream`), microphone (`connectMic`).
- `web/timbre_color.js` — timbre→colour mapping module (see below).
- `web/nova_project.js` — pure-math mirror of the Nova sphere projection/shading.
- `web/particles.js` — compute/draw pipelines, UBOs, per-frame `tick()` dispatch.
- `web/render.js` — palette/tonemap UBO + `setRenderParams`.
- `web/shaders/` — WGSL: `particles_update.wgsl` (compute: vortex / chladni / nova),
  `particles_draw.wgsl` (point-list draw, additive, `DrawUniforms`),
  `render.wgsl` (tonemap + palette + nova limbal-ring tint).

## AudioFrame ABI

`AudioFrame` (`engine/engine.h`) is read out by `web/audio.js` as a flat float array.
**Append fields only** — appending at the END keeps all existing JS heap offsets valid.
Currently **13 floats** (`FRAME_FLOATS = 13` in `web/audio.js`):

| idx | field        | meaning |
|-----|--------------|---------|
| 0   | `energy`     | RMS 0..1 (all bands) |
| 1   | `sub`        | 20–80 Hz (envelope-followed) |
| 2   | `bass`       | 80–250 Hz |
| 3   | `mid`        | 250–4000 Hz |
| 4   | `high`       | 4000–16000 Hz |
| 5   | `beat_pulse` | 0..1, spike + exp decay ~0.1 s |
| 6–9 | `onset[4]`   | per-band onset flags (0/1, with cooldown) |
| 10  | `tempo_bpm`  | rolling average BPM |
| 11  | `centroid`   | spectral centroid, log-normalized 0..1 (timbre **brightness**) |
| 12  | `tonal`      | spectral tonalness/harmonicity 0..1 (1 = tonal, 0 = noisy) |

`centroid` / `tonal` are computed in `engine_push_samples` (light EMA smoothing,
τ≈0.15 s, stored in `g_centroid`/`g_tonal`) and feed the timbre→colour module.
The standalone descriptor functions `spectral_centroid_norm()` /
`spectral_tonalness()` are non-`static` so `engine/test_fft.c` can extern-declare them.

## Timbre → colour (`web/timbre_color.js`)

Impressionistic 2D timbre map — not true instrument classification (infeasible at
60 fps). Spectral descriptors `(centroid, tonal)` index into a plane of "instrument
anchor" points; hue/sat are interpolated between anchors with inverse-distance
(Shepard) weights. Hue is averaged **circularly** (unit vectors + `atan2`) so blends
wrap correctly across the 1.0/0.0 colour-wheel seam.

Exports:
- `timbreToColor(centroid, tonal)` → `{ hue, sat, weight }` (pure, stateless).
- `circularHueMean(hues, weights)` → wrap-safe mean hue in [0,1).
- `createTimbreSmoother({ tau })` → `step(centroid, tonal, dt)` stateful EMA
  (hue smoothed circularly; first call snaps; frame-rate-correct
  `alpha = 1 − exp(−dt/τ)`).
- `ANCHORS` — **the single place to retune the timbre→colour mapping.**

`weight` is a confidence (proximity to nearest anchor × tonalness); low for
ambiguous/noisy audio so the base palette shows through downstream.

**Tunable anchor table** (`ANCHORS` in `web/timbre_color.js`):

| anchor    | c (centroid) | t (tonal) | hue  | sat  | reads as |
|-----------|--------------|-----------|------|------|----------|
| `male`    | 0.20 | 0.65 | 0.60 | 0.85 | low-warm voice → blue |
| `female`  | 0.55 | 0.55 | 0.92 | 0.90 | breathy-bright → pink |
| `strings` | 0.65 | 0.90 | 0.33 | 0.85 | harmonic-bright → green |
| `perc`    | 0.85 | 0.20 | 0.10 | 0.25 | noisy/bright → near-white |
| `bass`    | 0.10 | 0.45 | 0.00 | 0.80 | low/warm → red |

Tuning knobs: edit `ANCHORS` to remap colours; `EPS` softens the 1/d² singularity at
an anchor; `PROX_SCALE` sets the distance at which proximity confidence ≈ 0.5; the
draw-shader `BLEND` (≈0.7) and EMA `τ` control how strongly/quickly colour tracks.

### Plumbing into the draw pipeline

`particles.js` `tick()` runs a per-pipeline `createTimbreSmoother({ tau: 0.25 })`
(dt clamped to [1/240, 0.1] s so idle-throttle gaps don't snap colour) and writes
`hue/sat/weight` into `DrawUniforms`. `DrawUniforms` is **18 floats / 72 bytes**
(`DRAW_UBO_BYTES = 72`); `_drawArr[6..8]` = timbre hue/sat/weight, matching the WGSL
struct fields `timbre_hue/timbre_sat/timbre_weight`. In `particles_draw.wgsl` the base
hue/sat blend toward timbre: `hue = mix(base_hue, timbre_hue, weight·BLEND)` (same for
sat), applied to all modes; lightness (`val`) is left untouched.

## Nova orthographic sphere meridian flow

Replaces the old Nova model (radial 2D fibers + separate tangential sclera-orbit set +
static shader limbal ring) with a single orthographically-projected sphere whose
particles flow *across the volume* of a ball: front (toward the observer) → over the
surface → rim/limbus → around to the back. Produces an eyeball-volume look: pupil =
dark front cap, naturally bright limbus from foreshortening density.

Geometry (mirrored in `web/nova_project.js`, tested by `web/nova_project.test.mjs` —
keep the two in sync with the WGSL):

```
R_SPHERE = 0.295,  ASPECT = 16/9
φ = age · π                       // polar flow angle: 0 front, π/2 rim, π back
r_screen = R_SPHERE · sin(φ)
x = cx + r_screen·cos(θ)/ASPECT
y = cy + r_screen·sin(θ)
depth d = cos(φ)                  // +1 front … −1 back
```

- `θ` = fixed meridian azimuth from `seed` (72 arm bundles + ≤±2.1° jitter + per-fiber
  wave). `age` is repurposed as the normalized polar flow coordinate (no particle-struct
  change).
- Pupil = front cap: valid `φ ∈ [φ_pupil, π−φ_pupil]`, `φ_pupil = asin(R_pupil/R_SPHERE)`
  (asin domain clamped). Beat dilates `R_pupil` → larger `φ_pupil` = mydriasis. Respawn
  past the back pole resets to the front edge with a per-seed random phase offset.
- Limbus brightness comes for free from `sin(φ)` foreshortening density (no special
  case). The `render.wgsl` ring is reduced to a faint dark border tint just outside the
  rim.
- Shading (`particles_draw.wgsl` + `frontShade` in `nova_project.js`):
  `front_shade = smoothstep(−0.25, 0.55, cos(age·π))` multiplies alpha so the back
  hemisphere flows dimly "behind" the ball (occlusion illusion).

`nova_mode` plumbing: `render.js` `_novaMode_r` → `render.wgsl` `nova_mode` (UBO offset
7); `particles.js` `_drawArr[5]` → draw shader `nova_mode` (index 5).

## DrawUniforms layout (`particles_draw.wgsl`)

18 floats / 72 bytes: `energy, beat_pulse, mid, high, kaleidoscope, nova_mode,
timbre_hue, timbre_sat, timbre_weight, nova_bright, flow_mode, _p5, cam_cos, cam_sin,
cam_swell, cam_dx, cam_dy, cam_gain`. JS writer = `_drawArr` in `particles.js`.
Change the WGSL struct, `DRAW_UBO_BYTES`, and `_drawArr` writes together.

## Development & testing

- **Every scratch check is Node**: `node -e`, a `.mjs` file, or `node --test`. No `python3`
  anywhere, not even a `-V` probe — it happened twice in one session and always cost a step.
- **Build WASM**: `make -C engine` (needs `emcc`); must exit 0.
- **C unit tests**: `cc -O2 -lm engine/engine.c engine/test_fft.c -o /tmp/test_fft &&
  /tmp/test_fft`. New DSP descriptors are pure functions of the magnitude spectrum →
  unit-testable with synthetic spectra (the primary automated test surface).
- **JS tests** (no npm; plain `node --test`):
  `node --test web/timbre_color.test.mjs`, `node --test web/nova_project.test.mjs`,
  and `node --test web/format_time.test.mjs`.
  `.js` modules load as ESM via Node syntax detection.
- **WGSL / visual**: no CI harness, but a real local one exists — see the next bullet.
- **Headless WebGPU check (used 2026-11-28)**: serve `web/` over HTTP, launch
  `Google Chrome --headless=new --no-sandbox --disable-crash-reporter --disable-breakpad
  --mute-audio --user-data-dir=/tmp/<prof> --enable-unsafe-webgpu --remote-debugging-port=N`,
  drive it from a Node script over the built-in `WebSocket` (no `ws` package). Read
  `window.__rendererError`, call `setMode('<name>')`, hide `#drop-overlay`, then
  `Page.captureScreenshot`. `?mode=<name>` preselects a look after init. Without
  `--disable-crash-reporter` Chrome dies writing crashpad dumps outside the sandbox.
  Every mode must be swept this way — a shader error is silent on screen.
  **`--mute-audio` is mandatory and test media must be silent**: a generated 440 Hz WAV
  played through headless Chrome reached the owner's speakers (2026-11-28). Never click a
  play button on a page with real sound. Prove the audio path with `window.__audioDiag`
  numbers, not by listening.
- **A screenshot diff is not evidence of a reaction**: every mode animates on `u.time`, so
  two frames differ by 70–80 % even with the camera off (cosmos baseline 70.8 % vs 79.9 %
  with the drive on). Measure a time-invariant quantity instead: accumulated
  `spin`/`zoom` from `cameraIntegrators()`, or the luminance centroid's *direction*
  (`x` 0.506 → 0.588 for a hand on the right). The direction check is what caught the
  inverted `uv.y` in `cosmos_color()`.
- Maintain `AudioFrame` ABI back-compat by appending fields only. Keep per-particle GPU
  cost flat (~4 trig ops) and per-frame CPU colour cost O(anchors).
- **Shader cache-busting**: `particles.js`, `render.js`, `feedback.js`, and `rd.js` each
  declare `const _SHADER_VER = '<date>'` appended as `?v=` to every `fetch('./shaders/*.wgsl')`
  call. **Bump `_SHADER_VER` in all four files whenever any WGSL shader changes** — missing
  one causes production browsers to serve stale shaders and silently fall back to Fluid mode.
- **RenderUniforms layout**: header floats `0..31` (`plume` 26, `ifs` 27, `touch_x/y/press`
  28..30, `silk` 31), palette `c0..c3` at float `32` because the vec4 needs a 16-byte boundary,
  `UBO_BYTES` `208`. Adding a header field silently shifts the palette: `PALETTE_AT` in
  `render.js` must equal the struct offset, and `render_ubo.test.mjs` asserts exactly that.
  A size-only check passes while the palette writes land inside the header.
  The header is **full** (floats 0..31, `silk` is the last slot): a new per-frame flag goes
  **after `c3`**, and `UBO_BYTES` grows to the next multiple of 16 (e.g. 208 for two extra
  floats). Never insert a header field and shift the palette.
- **Camera shaping lives in the DRAW pass, never in compute**: the vortex mode integrates
  `p.pos`, so a per-frame rotation or offset wrote itself back into the simulation and
  compounded (0.15 rad per frame ≈ 9 rad/s, then the `fit` clamp piled everything at the
  centre). `cam_shift()` in `particles_update.wgsl` is deleted; `particles_draw.wgsl`
  applies cos/sin/swell/dx/dy to `px,py` after the kaleidoscope fold. The values are
  precomputed in `particles.js` (`_drawArr[12..17]`, `DRAW_UBO_BYTES` 72) and gate on
  `cam_gain`. Draw-time shaping is idempotent, so every mode — integrated or formula-based —
  can carry it without feedback.
- **Every camera-reactive mode starts the camera itself**: `setMode` computes
  `wantsCamera = hydra || camMotion || ifs || cosmos` and calls `startCamera()` when it is off.
  Without this the owner repeatedly reported "no reaction" while the webcam was simply not running.
- **Fractal answers approach only**: zoom (`1 - 0.55*appr`), constant (`+0.60*appr`) and colour.
  No pan — the owner explicitly rejected it.
- **Named UBO offsets**: `U` in `render.js` maps each tail field to its float index, and
  `render_ubo.test.mjs` checks every entry against the WGSL struct by name. Magic indices
  drifted by one twice; each drift silently wrote into the palette.
- **Porting GLSL snippets to WGSL**: `gl_PointSize`, `texture2D`, `varying`/`attribute` and
  `gl_Position.z` depth hints have no direct equivalent. Points become instanced quads
  (6 vertices, corner from `vertex_index`, size in pixels divided by the target
  resolution), and any `time * 100`-style spin rate must be re-tuned for a slow look.
  Two casts bite every port: `float(x)` is `f32(x)` in WGSL, and `textureDimensions()`,
  `textureLoad()` and `@builtin(vertex_index)` are unsigned — cast them before passing
  to a helper that takes `i32`/`f32`.
  **WGSL reserved words fail at compile time**: `let move = …` is rejected with
  "'move' is a reserved keyword" and takes the whole render module down. Prefix locals
  (`camMove`, `camLean`, `camPress`) instead of hunting for a synonym.
- **Never patch this file through `node -e '...'`**: the outer single quotes strip every
  quote inside the inserted code, so `addEventListener('keydown', …)` silently becomes
  `addEventListener(keydown, …)` — valid syntax, ReferenceError at runtime, black screen.
  Write the patch to a `.mjs` file first (`cat > /tmp/x.mjs <<'PATCH'`) and run that.
  **Assert every replacement**: `s.replace(a, b)` that misses returns the string unchanged
  and the script still prints "patched". One Safari block was silently skipped that way.
  The file also carries U+00A0 before some dashes — copy strings out of the file, never retype.
  The same goes for any patch with backticks or a dollar-brace: through node -e "..." the shell
  eats them and the script dies on a syntax error. Every edit script is a .mjs file, no exceptions.
- **Particle-mode behaviour belongs to audio, not to time**: the Chladni anti-freeze kick is
  multiplied by `audioGate = clamp(energy*6, 0, 1)`, respawn is skipped while
  `energy <= 0.012`, and the flow tunnel fades `p.age` (its travel) at both ends so rings
  enter and leave smoothly.
- **Renderer init is one `try` block**: a throw anywhere skips `startLoop`, `_pipelinesReady`
  and every later step, so one broken pass silently removes all modes. Every step goes through
  `step(label, fn)` so the failure is named; the catch writes
  `window.__rendererError` and shows a `#renderer-error` banner, because the agent cannot open
  WebGPU itself and needs the browser to report the reason.
- **No-WebGPU is a first-class screen, not an error banner**: `#unsupported` replaces the
  canvas with "Нужен браузер с WebGPU" (iPhone Safari 26+, Android Chrome 121+). It shows on
  `!navigator.gpu`, on a null adapter (`_showUnsupported()` in the catch), and from a classic
  2.5 s timer when the module never set `window.__arBooted` — that catches browsers too old to
  parse the ES module. The red `#renderer-error` is for a broken *supported* browser only.
  Verified with `navigator.gpu` stubbed to undefined at 390×844.
- **Control bars in `index.html` share the bottom edge**: `#mode-bar` sits at
  `bottom: 84px` and wraps (`flex-wrap`, `max-width: calc(100vw - 28px)`), `#tool-bar`
  at `bottom: 14px`, `#controls` centred at `calc(50% + 52px)` so the camera button keeps
  its corner. Adding a mode button changes the row count on narrow windows — re-check the
  three bars do not overlap, or the transport circle swallows the leftmost clicks.
- **Icons: one inline SVG sprite, state by CSS class**: emoji rendered differently on every
  OS and read as noise (🟣 for Yandex Music, 📁/📂 indistinguishable). All glyphs are
  `<symbol>`s in `<svg class="sprite">`, used as `<svg class="ic"><use href="#i-…"/></svg>`
  with `fill:none; stroke:currentColor`. **Never write `textContent` on an icon button** — it
  wipes the SVG; toggle `.playing` / `.recording` / `.is-fs` and let CSS pick the visible
  symbol. The icon bar lives top-right with visible labels (`Захват / Микрофон / Файлы / Папка / Экран`),
  labels hidden at ≤820px where it collapses to circles; at bottom-right four labelled pills
  overlapped the transport by 27px at 1280. `#ym-panel` must stay fully opaque, or those
  labels show through its header.
- **Mobile layout**: the touch rules are the LAST block in `index.html`'s `<style>` on
  purpose — a media query adds no specificity, so placing it next to the base rules lets the
  base rules win. `@media (max-width: 820px), (pointer: coarse)` gives 44px transport
  buttons, a horizontally scrolling 34px mode row (`flex-wrap: nowrap; overflow-x: auto`),
  the camera button at top-left and the icon bar at top-right; portrait phones keep the 16:9
  frame. Verified with `Emulation.setDeviceMetricsOverride` at 390×844, 844×390 and 820×1180.
- **Kaleidoscope is one pinned mode, not a timer**: `hydra` = variant 0 (ring frames).
  `sectors` (variant 1) was removed on 2026-11-29 — the owner called it a duplicate of the
  kaleidoscope, and the `k` toggle went with it. `setMode` still copies `m.kalMode` into
  `_kalModeIdx`/`_kalPrevIdx` and restarts `_kalClock`; the crossfade code stays harmless at
  0. The `kal_src()` variants 1–3 remain in `render.wgsl` but nothing selects them. Do not
  reintroduce the 22-second auto cycle — the owner asked to choose the look explicitly.
- **Demo tracks live in `/ar` only**: the drop overlay carries two buttons
  (`data-demo="obedience" | "buy-something"`) that fetch `/audio/demos/*.mp3`, wrap the blob in a
  `File` and hand it to `_loadPlaylist([file])`. The click must `stopPropagation()` — the overlay
  itself opens the file picker. The files sit in the site's `public/audio/demos/`, so the URL is
  absolute (`/audio/demos/…`) and works from `/ar/`. The owner rejected the same player on the home page.
- **Microphone mode has no track**: `connectMic()` in `audio.js` opens `getUserMedia`
  (echo cancellation and AGC off), routes it through the same `audio-capture-processor`
  worklet, and never connects it to `destination` — that would feed the speakers back.
  Two buttons call the same `_startMic()`: `#btn-mic` in the drop overlay (next to the
  demo tracks) and `#btn-mic-bar` in the top-right icon bar. Both need
  `stopPropagation()`; both are disabled while the mic is live and re-enabled by
  `_showControls()` when a file starts (that load closes the mic). In mic mode the transport loses `#progress`, `#time-label`
  and loop (no duration); `_showControls()` restores all three when a file loads.
  `_stopSource()` stops the mic tracks, so switching to a file or a tab capture always
  closes the microphone. A suspended `AudioContext` never runs the worklet and every frame
  reads zero — `connectMic`/`connectStream` resume it first.
  `getInputKind()` and `getMicTrackState()` feed `window.__audioDiag` for verification.
  Headless check: add `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream
  --autoplay-policy=no-user-gesture-required`; the fake device beeps, so `energy` rises
  above zero within a second, and a demo click afterwards must report `mic: "none"`.
  A CDP `element.click()` is **not** a user gesture: without the autoplay flag the context
  stays suspended and every frame reads zero, which looks exactly like a broken mic.
- **Safari audio rules**: Safari only starts audio for a context created or resumed inside
  the real click handler, so `unlockAudio()` runs synchronously at the top of every gesture
  path (`_startDemo`, mic, drop, file/dir inputs). `audio.js` treats a missing
  `audioWorklet` as a named error, and the capture node is created with one muted output
  (`_makeCaptureNode`) because Safari never pulls a zero-output node.
  `getDisplayMedia` in Safari cannot carry tab audio — `#btn-ym-capture` is disabled there
  and `#ym-note` explains why. Safari has no automated check in this repo: verify by hand.
- Plan files live in `docs/plans/` (git-ignored, local only).

## Camera drive: one signal for every mode (2026-11-28)

Every consumer reads `cameraDrive()` from `camera.js` — no raw `cameraMotion()`, no second
EMA in a mode, no per-mode multiplier of a different scale.

```
{ live, move 0..1, lean −1..1, x −1..1 (y up), press 0..1 }
```

- Auto-gain: `move`/`lean` are divided by a rolling peak, so a small gesture still fills the
  range; `press` uses its own rolling peak.
- Dead zone 0.06 removes the idle tremor; EMA τ 0.12 s keeps one gesture from snapping.
- Computed once per animation frame (4 ms cache) because several ticks run per frame.
- `createDriveSmoother()` is pure and covered by `camera.test.mjs`.
- `window.__camTest = { move, lean, press, x, y, dt }` injects a synthetic drive — the only
  way to verify camera reaction without a webcam.
- `cameraIntegrators()` in `render.js` exposes the accumulated `spin`/`zoom`/`rot` for
  `window.__camDiag`; without it the hydra response is unmeasurable.
- **Every camera uniform needs a live writer**: `cam_gain` in `particles_update.wgsl` gated
  `cam_shift()`, but `setCameraShape()` was an empty stub and nothing ever wrote the uniform.
  The shader returned early for every particle mode — "no reaction anywhere" while cosmos
  (which reads `cam_motion`/`cam_approach` directly) still worked. Grep the producer before
  blaming the shader branch.
- **Camera must not change animation speed**: `motionBoost = 1 + 2.4*move` accelerated the
  field and the feedback pass turned that into smeared trails ("too fast, ugly"). Speed is
  audio-driven only; camera only shapes the picture. Verify by comparing the frame-to-frame
  diff with the drive at 0 and at 1 — 47.9 % vs 45.7 % means the pace is unchanged.
- **Shaping amplitudes are small on purpose**: 0.06 rad rotation, ±12 % swell, 10 % shift at
  full drive. Bigger values read as a broken transform, not as a reaction.
- **`stopCamera()` must clear `_motionHist` and `_touch`**, not just `_motion`: history kept
  the last frame's value and `cameraDrive()` stayed saturated at `move = 1` after the camera
  was switched off, so every mode kept reacting to a frozen gesture.

Consumers: `render.js` (`cam_motion`, `cam_flow`, `cam_approach`, spin/zoom integration),
`particles.js` (draw-time shaping, tunnel radius, pupil drive, centroid), `ifs_color()` in
`render.wgsl` (hand → seed shift, move → constant jitter, lean → zoom, press → bloom),
`cosmos_color()` in `render.wgsl` (hand → palette shift, lean → 8 % zoom, move → phase,
press → glow; `uv` is never translated or rotated — the folds are an axis-aligned `fract()`
lattice, so either swap the whole picture for a different one). Before this, `render.js` used the raw signal and `particles.js` the
auto-gained one — hydra and ifs reacted 5–10× weaker than the particle modes.

## Cosmos fractal mandala (2026-11-28)

Mode `cosmos` («Космос» in the toolbar) is a fullscreen procedural branch in `render.wgsl`,
ported from a Shadertoy fragment: four `fract(uv*1.5)` domain folds, radius tinted with an
IQ cosine palette (`cosmic_palette`), `pow(0.008/d, 1.9)` filaments, tonemapped.
Registered like every other mode: `MODES.cosmos` in `index.html`, `setCosmosMode` in
`render.js`, the `cosmos_mode` UBO float at offset 48, `energy` at 49. Excluded from the
`auto` scheduler for the same reason as `ifs` — it is a chosen look, not a rotation member.
Anchors use the smoothed band envelopes instead of the original's `getFreq` texture taps:
`bass` → travel speed, `high` → palette phase, `energy` → the volume term.
Two GLSL traps handled in the port: the divisor is clamped (`max(d, 0.0008)`) because the
original divides by a value that reaches zero at every node, and the corner falloff is
clamped at zero before `pow` because it goes negative outside `r = 2`.

## Parked modes (2026-11-29)

The owner removed four looks from the UI: `lines` (hex tunnel), `plume` (touch plume),
`silk` (liquid chrome) and `sectors` (kaleidoscope variant 1 — a duplicate, removed
2026-11-29 with its button, its `MODES` entry, its auto-score row and the `k` toggle).
The first three live in `web/_unused/` and are not imported anywhere; `sectors` was only a
`MODES` preset, so nothing else to delete.
`render.wgsl` still carries the `lines_mode` / `plume` / `silk` branches and bindings 6–7
point at the 1×1 fallback, so the uniforms stay 0 and the branches never run — harmless,
but do not wire them back without also restoring the matching pass.

## Camera contour path (learned 2026-11-29)

- **One live path only**: the contour overlay is `contours.wgsl` → `contours.js` ping-pong
  → `trail_tex` sampled in the `hydra && cam_on` branch of `render.wgsl`. `cam_kaleido` /
  `cam_edges` / `fold_dir` were dead copies and are deleted. Grep for callers before editing
  any WGSL function — an unused function still validates and still looks like the fix.
- **Measure the UV mapping, never eyeball the fold**: run a `node -e` one-liner reporting the
  share of frame pixels whose camera UV lands inside `[0,1]`, the UV extent, **and a histogram
  of sampled source directions**, before and after the change. Two speculative fold fixes
  (`cuv.x/u.sa`, `p * (0.5/0.888)`) each went wrong; only the numbers found it: the fold angle
  is clamped to `[0°, 30°]`, so every frame read one fixed wedge of the camera in its
  upper-right quadrant. Inside-frame coverage alone is not enough — a per-band drum stepped by
  60° with alternating mirror duplicated its own wedges and left half of the circle unread
  while the coverage check still said 100%. Twelve 30° drums cover the full circle.
- **Current mapping**: the trail pass samples the camera 1:1
  (`cuv = (0.5 + X/(k*sa), 0.5 + Y/k)`, `k = fa/sa`) with full-frame coverage. The display
  folds once, not six times (six maxed copies read as noise, not as symmetry): radius is
  normalised by `frame_edge(ang, fa)` so `rn = 1` sits exactly on the frame border, then
  mirror-folded into rings (`abs(posmod(rn * 1.55, 2) - 1)`), the sector is a 60° mirror
  fold, and twelve 30° drums indexed by the ring band pick the source direction. One texel
  fetch, no clamping, no out-of-frame taps.
- **`contours.js` cache tag is its own**: `fetch('./shaders/contours.wgsl?v=N')` — bump `N`
  there, the `_SHADER_VER` rule above does not cover it.
- **Ping-pong pairing**: bind group `i` must read `_view[i]`, the pass must target
  `_view[_cur]`, and `view()` must return `_view[_cur]`. A pass that reads the texture it
  writes returns garbage and blackens the scene without any error.
- **After a script-based write** (`sed`, `node -e`, `writeFileSync`) re-read the file before
  the next `edit` call, or the edit tool rejects it as changed since read.
