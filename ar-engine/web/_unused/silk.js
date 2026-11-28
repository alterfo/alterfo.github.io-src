// silk.js — liquid-chrome drapery: height-field pass + raymarch pass.
// Exports: initSilk(device, texMgr, passMgr) -> { tick, view }
//          setSilkParams({ energy, bass, high, beat, touchX, press, flow })

import { WIDTH, HEIGHT } from './renderer.js';

const H_RES = 1024;
const UB_H  = 32;
const UB_S  = 32;

let _device = null;
let _hTex = null;
let _hView = null;
let _view = null;
let _hUbo = null;
let _sUbo = null;
let _hArr = new ArrayBuffer(UB_H);
let _sArr = new ArrayBuffer(UB_S);
let _hf = new Float32Array(_hArr);
let _sf = new Float32Array(_sArr);

const _p = { energy: 0, bass: 0, high: 0, beat: 0, touchX: 0, press: 0, flow: 0 };

export function setSilkParams(p = {}) {
    for (const k of Object.keys(_p)) if (p[k] !== undefined) _p[k] = p[k];
}

export async function initSilk(device, texMgr, passMgr, trailViewFn) {
    _device = device;

    const [hSrc, sSrc] = await Promise.all([
        fetch('./shaders/silk_h.wgsl?v=1').then(r => r.text()),
        fetch('./shaders/silk.wgsl?v=1').then(r => r.text()),
    ]);

    _hTex = texMgr.create('silk_h', H_RES, H_RES, 'rgba16float',
        GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT);
    _hView = _hTex.createView();

    const out = texMgr.create('silk', WIDTH, HEIGHT, 'rgba16float',
        GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC);
    _view = out.createView();

    _hUbo = device.createBuffer({ label: 'silk_h_uniforms', size: UB_H,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    _sUbo = device.createBuffer({ label: 'silk_uniforms', size: UB_S,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });

    const hMod = device.createShaderModule({ label: 'silk_h', code: hSrc });
    const sMod = device.createShaderModule({ label: 'silk', code: sSrc });

    const hBgl = device.createBindGroupLayout({
        label: 'silk_h_bgl',
        entries: [
            { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
            { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } },
        ],
    });
    // The contour pass ping-pongs between two textures, so cache one bind group per
    // trail view instead of rebuilding it every frame.
    const hBgs = new Map();
    const hBgFor = (view) => {
        let bg = hBgs.get(view);
        if (!bg) {
            bg = device.createBindGroup({
                layout: hBgl,
                entries: [
                    { binding: 0, resource: { buffer: _hUbo } },
                    { binding: 1, resource: view },
                ],
            });
            hBgs.set(view, bg);
        }
        return bg;
    };
    hBgFor(trailViewFn());

    const hPipe = await device.createRenderPipelineAsync({
        label: 'silk_h',
        layout: device.createPipelineLayout({ bindGroupLayouts: [hBgl] }),
        vertex:   { module: hMod, entryPoint: 'vs_main' },
        fragment: { module: hMod, entryPoint: 'fs_main', targets: [{ format: 'rgba16float' }] },
        primitive: { topology: 'triangle-list' },
    });

    passMgr.add({
        label: 'silk_h',
        pipeline: hPipe,
        bindGroupFn: () => hBgFor(trailViewFn()),
        dispatch: { type: 'render', targetView: _hView,
            clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', drawCount: 3 },
    });

    const sBgl = device.createBindGroupLayout({
        label: 'silk_bgl',
        entries: [
            { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
            { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } },
        ],
    });
    const sBg = device.createBindGroup({
        layout: sBgl,
        entries: [
            { binding: 0, resource: { buffer: _sUbo } },
            { binding: 1, resource: _hView },
        ],
    });

    const sPipe = await device.createRenderPipelineAsync({
        label: 'silk',
        layout: device.createPipelineLayout({ bindGroupLayouts: [sBgl] }),
        vertex:   { module: sMod, entryPoint: 'vs_main' },
        fragment: { module: sMod, entryPoint: 'fs_main', targets: [{ format: 'rgba16float' }] },
        primitive: { topology: 'triangle-list' },
    });

    passMgr.add({
        label: 'silk',
        pipeline: sPipe,
        bindGroupFn: () => sBg,
        dispatch: { type: 'render', targetView: _view,
            clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', drawCount: 3 },
    });

    function tick(frame, time) {
        const t = time ?? 0;
        _hf[0] = t * (0.30 + 0.85 * _p.energy);
        _hf[1] = 0.70 * (0.55 + 0.75 * _p.bass);
        _hf[2] = 0.50 + 0.45 * _p.high;
        _hf[3] = 1.20 + 0.90 * _p.press;
        _hf[4] = 0.35 + 0.45 * _p.flow;
        device.queue.writeBuffer(_hUbo, 0, _hArr);

        _sf[0] = t;
        _sf[1] = 0.70 + 0.55 * _p.beat;
        _sf[2] = 1.40 + _p.touchX * 3.1415927;
        _sf[3] = 0.28 + 0.30 * _p.high;
        _sf[4] = 0.07 + 0.10 * _p.energy;
        _sf[5] = _p.beat;
        _sf[6] = 0.45 + 0.55 * _p.press;
        device.queue.writeBuffer(_sUbo, 0, _sArr);
    }

    return { tick, view: () => _view };
}
