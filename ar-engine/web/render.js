// Render pipeline: colour map + beat flash + hue drift + blend modes.
// Reads fbB (latest feedback/trails output) → draws fullscreen quad to swap canvas.
// Exports: initRenderPipeline(device, texMgr, passMgr) → { tick(frame, time) }
//          setRenderParams({ palette, blendMode, hueScale })
//          runRenderToTarget(encoder, targetView, width, height)
//          PALETTES — 4 × 4 colour stop arrays [[r,g,b], ...]

import { WIDTH, HEIGHT, PREVIEW_WIDTH, PREVIEW_HEIGHT } from './renderer.js';
import { cameraDrive } from './camera.js';

const _SHADER_VER = '20261129h';

// UBO layout (208 bytes): header floats 0..31 (full), palette c0..c3 at float 32,
// cosmos_mode [48] and energy [49] appended after the palette.
const UBO_BYTES = 208;

// Named float offsets into RenderUniforms. Every index must equal the field offset in
// shaders/render.wgsl — render_ubo.test.mjs enforces that by name.
export const U = {
    time: 20, hydraRot: 21, linesMode: 22, kalMode: 23, kalPrev: 24, kalFade: 25,
    plume: 26, ifs: 27, touchX: 28, touchY: 29, touchPress: 30, silk: 31,
    cosmos: 48, energy: 49,
};
export const PALETTE_AT = 32;

// Preset palettes: each is 4 colour stops [[r,g,b], ...]
export const PALETTES = [
    // Cyberpunk: #0a0020 → #8b00ff → #00ffff → white
    [[0.039, 0.000, 0.125], [0.545, 0.000, 1.000], [0.000, 1.000, 1.000], [1.000, 1.000, 1.000]],
    // Fire: dark red → orange-red → amber → white
    [[0.063, 0.000, 0.000], [1.000, 0.267, 0.000], [1.000, 0.667, 0.000], [1.000, 1.000, 1.000]],
    // Ocean: deep navy → blue → sky → pale cyan
    [[0.000, 0.039, 0.063], [0.000, 0.200, 0.353], [0.000, 0.533, 1.000], [0.667, 0.957, 1.000]],
    // Matrix: black green → mid green → bright green → pale green
    [[0.000, 0.063, 0.000], [0.000, 0.220, 0.000], [0.000, 0.800, 0.000], [0.667, 1.000, 0.667]],
    // Chladni: near-black warm → deep amber → gold → pale warm white
    // Evokes sand grains illuminated on a vibrating metal plate.
    [[0.040, 0.020, 0.000], [0.550, 0.300, 0.020], [0.920, 0.680, 0.100], [1.000, 0.960, 0.800]],
    // Nova (iris): near-black → deep slate-blue → cool blue-grey → warm amber-gold
    // Bright collarette particles map to amber; dimmer outer fibers map to slate-blue.
    [[0.000, 0.000, 0.008], [0.020, 0.120, 0.400], [0.050, 0.250, 0.650], [0.850, 0.600, 0.150]],
];

// Module-level state updated by setRenderParams()
let _blendMode  = 0;
let _hueScale   = 1.0;
let _exposure   = 2.8;   // tonemap exposure multiplier
let _gamma      = 0.8;   // gamma curve exponent
let _novaMode_r = 0;     // 1.0 when nova iris mode → enables sclera aura in shader
let _palette    = PALETTES[0].map(c => [...c]).flat(); // 12 floats
let _lineView   = null;
let _trailView  = null;
let _linesMode  = 0;
let _camView    = null;   // GPUTextureView of the webcam frame, or null
let _plumeView  = null;   // GPUTextureView of the camera plume trail
let _plumeMode  = 0;
let _ifsMode    = 0;
let _cosmosMode = 0;
let _energySm   = 0;
let _silkView   = null;
let _silkMode   = 0;
let _touch      = { x: 0, y: 0, press: 0 };
let _camFallback = null;  // 1×1 black texture view used when the camera is off
let _camStrength = 0.85;
let _hydra = 0;
let _spin = 0;
let _zoom = 1;
let _spinVel = 0;
let _zoomVel = 0;
let _rotAudio = 0;
let _lastTick = 0;
let _hydraBass = 0, _hydraHigh = 0, _hydraBeat = 0;
let _kalMode = 0, _kalPrev = 0, _kalFade = 1;
let _time = 0;
let _drive = { move: 0, lean: 0, press: 0, x: 0, y: 0, live: false };

let _uboBuf     = null;
let _device     = null;
let _pipeline   = null;
let _makeBG     = null;    // () → GPUBindGroup, refreshed each frame
const _uData    = new ArrayBuffer(UBO_BYTES);
const _uf       = new Float32Array(_uData);
const _uu       = new Uint32Array(_uData);

function _initPalette() {
    // Write default cyberpunk palette into UBO data
    _writePaletteFloats(_palette);
}

function _writePaletteFloats(flat12) {
    // flat12: [r0,g0,b0, r1,g1,b1, r2,g2,b2, r3,g3,b3]
    _uf[PALETTE_AT +  0] = flat12[0]; _uf[PALETTE_AT +  1] = flat12[1]; _uf[PALETTE_AT +  2] = flat12[2]; _uf[PALETTE_AT +  3] = 0;
    _uf[PALETTE_AT +  4] = flat12[3]; _uf[PALETTE_AT +  5] = flat12[4]; _uf[PALETTE_AT +  6] = flat12[5]; _uf[PALETTE_AT +  7] = 0;
    _uf[PALETTE_AT +  8] = flat12[6]; _uf[PALETTE_AT +  9] = flat12[7]; _uf[PALETTE_AT + 10] = flat12[8]; _uf[PALETTE_AT + 11] = 0;
    _uf[PALETTE_AT + 12] = flat12[9]; _uf[PALETTE_AT + 13] = flat12[10]; _uf[PALETTE_AT + 14] = flat12[11]; _uf[PALETTE_AT + 15] = 0;
}

// Called by advanced.js to update palette / blend mode / hue scale / tonemap.
export function setCameraView(view) { _camView = view; }
export function setCamStrength(v) { _camStrength = v; }
export function setHydra(v) { _hydra = v ? 1 : 0; }
export function setKaleido(mode, prev, fade, time) {
    _kalMode = mode;
    _kalPrev = prev;
    _kalFade = fade;
    if (time !== undefined) _time = time;
}
export function setLinesView(v) { _lineView = v; }
export function setLinesMode(v) { _linesMode = v ? 1 : 0; }
export function setTrailView(v) { _trailView = v; }
export function setPlumeView(v) { _plumeView = v; }
export function setPlumeMode(v) { _plumeMode = v ? 1 : 0; }
export function setIfsMode(v) { _ifsMode = v ? 1 : 0; }
export function setCosmosMode(v) { _cosmosMode = v ? 1 : 0; }
// Debug readout: the integrated camera terms are not visible in __camDiag otherwise.
export function cameraIntegrators() { return { spin: _spin, zoom: _zoom, rot: _rotAudio }; }
export function setSilkView(v) { _silkView = v; }
export function setSilkMode(v) { _silkMode = v ? 1 : 0; }
export function setTouchPoint(x, y, press) { _touch.x = x; _touch.y = y; _touch.press = press; }
let _camDebug = 0;
export function setCamDebug(v) { _camDebug = v ? 1 : 0; }

export function setRenderParams({ palette, blendMode, hueScale, exposure, gamma, novaMode } = {}) {
    if (palette    !== undefined) { _palette = palette;   _writePaletteFloats(palette); }
    if (blendMode  !== undefined) _blendMode  = blendMode;
    if (hueScale   !== undefined) _hueScale   = hueScale;
    if (exposure   !== undefined) _exposure   = exposure;
    if (gamma      !== undefined) _gamma      = gamma;
    if (novaMode   !== undefined) _novaMode_r = novaMode;
    if (_uboBuf && _device) {
        _device.queue.writeBuffer(_uboBuf, 0, _uData);
    }
}

function _writeUniforms(beatPulse, hueShift, blendMode) {
    _uf[0] = beatPulse;
    _uf[1] = hueShift;
    _uu[2] = blendMode;
    // Always reset to preview dims before the main render pass.
    // runRenderToTarget() overrides these for the offscreen record pass.
    _uu[3] = PREVIEW_WIDTH;
    _uu[4] = PREVIEW_HEIGHT;
    _uf[5] = _exposure;
    _uf[6] = _gamma;
    _uf[7] = _novaMode_r;
    _uf[8] = _camView ? 1 : 0;
    _uf[9] = _camStrength;
    _uf[10] = _camDebug;
    _uf[11] = _drive.move;
    _uf[12] = _spin;
    _uf[13] = _zoom;
    _uf[14] = _drive.move;
    _uf[15] = _drive.lean;
    _uf[16] = _hydra;
    _uf[17] = _hydraBass;
    _uf[18] = _hydraHigh;
    _uf[19] = _hydraBeat;
    _uf[U.time]       = _time;
    _uf[U.hydraRot]   = _rotAudio;
    _uf[U.linesMode]  = _linesMode;
    _uf[U.kalMode]    = _kalMode;
    _uf[U.kalPrev]    = _kalPrev;
    _uf[U.kalFade]    = _kalFade;
    _uf[U.plume]      = _plumeView ? _plumeMode : 0.0;
    _uf[U.ifs]        = _ifsMode;
    _uf[U.cosmos]     = _cosmosMode;
    _uf[U.energy]     = _energySm;
    _uf[U.touchX]     = _touch.x;
    _uf[U.touchY]     = _touch.y;
    _uf[U.touchPress] = _touch.press;
    _uf[U.silk]       = _silkView ? _silkMode : 0.0;
    _device.queue.writeBuffer(_uboBuf, 0, _uData);
}

// Run the render pass to an arbitrary target view at the given dimensions.
// Called by record.js for the full-res offscreen record path.
export function runRenderToTarget(encoder, targetView, width, height) {
    _uu[3] = width;
    _uu[4] = height;
    _device.queue.writeBuffer(_uboBuf, 0, _uData);

    const bg = _makeBG();
    const rp = encoder.beginRenderPass({
        label: 'render-offscreen',
        colorAttachments: [{
            view:       targetView,
            clearValue: { r: 0.039, g: 0, b: 0.125, a: 1 },
            loadOp:  'clear',
            storeOp: 'store',
        }],
    });
    rp.setPipeline(_pipeline);
    rp.setBindGroup(0, bg);
    rp.draw(3);
    rp.end();
}

export async function initRenderPipeline(device, texMgr, passMgr) {
    _device = device;

    const src = await fetch(`./shaders/render.wgsl?v=${_SHADER_VER}`).then(r => r.text());
    const module = device.createShaderModule({ label: 'render', code: src });

    _uboBuf = device.createBuffer({
        label: 'render_uniforms',
        size:  UBO_BYTES,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    const black = device.createTexture({
        label: 'cam_fallback',
        size: [1, 1],
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    device.queue.writeTexture({ texture: black }, new Uint8Array([0, 0, 0, 255]),
        { bytesPerRow: 4 }, { width: 1, height: 1 });
    _camFallback = black.createView();

    _uu[3] = PREVIEW_WIDTH;
    _uu[4] = PREVIEW_HEIGHT;
    _initPalette();

    // Bind group layout
    const bgl = device.createBindGroupLayout({
        label: 'render_bgl',
        entries: [
            { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
            { binding: 1, visibility: GPUShaderStage.FRAGMENT,
              texture: { sampleType: 'unfilterable-float' } },
            { binding: 2, visibility: GPUShaderStage.FRAGMENT,
              texture: { sampleType: 'float' } },
            { binding: 3, visibility: GPUShaderStage.FRAGMENT,
              sampler: { type: 'filtering' } },
            { binding: 4, visibility: GPUShaderStage.FRAGMENT,
              texture: { sampleType: 'unfilterable-float' } },
            { binding: 5, visibility: GPUShaderStage.FRAGMENT,
              texture: { sampleType: 'unfilterable-float' } },
            { binding: 6, visibility: GPUShaderStage.FRAGMENT,
              texture: { sampleType: 'unfilterable-float' } },
            { binding: 7, visibility: GPUShaderStage.FRAGMENT,
              texture: { sampleType: 'unfilterable-float' } },
        ],
    });

    const presentFormat = navigator.gpu.getPreferredCanvasFormat();

    _pipeline = await device.createRenderPipelineAsync({
        label:  'render',
        layout: device.createPipelineLayout({ bindGroupLayouts: [bgl] }),
        vertex:   { module, entryPoint: 'vs_main' },
        fragment: { module, entryPoint: 'fs_main', targets: [{ format: presentFormat }] },
        primitive: { topology: 'triangle-list' },
    });

    const camSampler = device.createSampler({
        label: 'cam_sampler',
        magFilter: 'linear',
        minFilter: 'linear',
    });

    _makeBG = () => device.createBindGroup({
        label:  'render_bg',
        layout: bgl,
        entries: [
            { binding: 0, resource: { buffer: _uboBuf } },
            { binding: 1, resource: texMgr.view('fbB') },
            { binding: 2, resource: _camView ?? _camFallback },
            { binding: 3, resource: camSampler },
            { binding: 4, resource: _lineView ?? _camFallback },
            { binding: 5, resource: (typeof _trailView === 'function' ? _trailView() : _trailView) ?? _camFallback },
            { binding: 6, resource: _plumeView ?? _camFallback },
            { binding: 7, resource: _silkView ?? _camFallback },
        ],
    });

    passMgr.add({
        label:       'render',
        pipeline:    _pipeline,
        bindGroupFn: _makeBG,
        dispatch:    { type: 'render', drawCount: 3 },
    });

    _writeUniforms(0, 0, 0);

    function tick(frame, time) {
        const beat     = frame?.beat_pulse ?? 0;
        _time = time;
        const dt = _lastTick ? Math.min(0.1, time - _lastTick) : 0;
        _lastTick = time;
        // One normalized drive feeds every camera-reactive branch: the raw signals
        // used to arrive here 5-10x weaker than in the particle pass.
        _drive = cameraDrive();
        const speed = _drive.move;
        const appr  = _drive.lean;
        const kSpin = dt > 0 ? 1 - Math.exp(-dt / 0.16) : 0;
        const kZoom = dt > 0 ? 1 - Math.exp(-dt / 0.24) : 0;
        _spinVel += (speed * 0.15 + appr * 0.10 - _spinVel) * kSpin;
        _zoomVel += (appr * 0.90 - _zoomVel) * kZoom;
        _spin = _spin + _spinVel * dt;
        _zoom = _zoom + _zoomVel * dt + (1.0 - _zoom) * 0.9 * dt;
        _zoom = Math.max(0.55, Math.min(2.4, _zoom));
        // The band envelopes feed every procedural mode (ifs, cosmos, hydra), so they
        // are smoothed unconditionally — previously ifs read stale zeros until the
        // kaleidoscope had run at least once.
        const kAudio = dt > 0 ? 1 - Math.exp(-dt / 0.10) : 0;
        _hydraBass += ((frame?.bass ?? 0) - _hydraBass) * kAudio;
        _hydraHigh += ((frame?.high ?? 0) - _hydraHigh) * kAudio;
        _energySm  += ((frame?.energy ?? 0) - _energySm) * kAudio;
        _hydraBeat += (beat - _hydraBeat) * (dt > 0 ? 1 - Math.exp(-dt / 0.06) : 0);
        if (_hydra > 0.5) {
            // Beat used to add 0.10 rad/s on every kick — the kaleidoscope lurched.
            _rotAudio += (0.004 + 0.006 * _hydraHigh + 0.020 * _hydraBeat) * dt;
        }
        const autoHue  = (Math.sin(time * 0.3927) * 0.5 + 0.5) * 0.08;
        const hueShift = autoHue * _hueScale;
        _writePaletteFloats(_palette);
        _writeUniforms(beat, hueShift, _blendMode);
    }

    console.log('[render] pipeline ready | format:', presentFormat,
        '| UBO:', UBO_BYTES, 'bytes | palette: Cyberpunk');

    return { tick };
}
