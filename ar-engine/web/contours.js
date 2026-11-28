// contours.js — camera edge trails with audio-driven decay.
// Exports: initContours(device, texMgr, passMgr) -> { tick, view }
//          setContourParams({ bass, high, decay, spin, twist })

import { WIDTH, HEIGHT } from './renderer.js';

const UB = 32;

let _device = null;
let _pipeline = null;
let _ubo = null;
let _tex = [null, null];
let _view = [null, null];
let _cur = 0;
let _camView = null;
let _camSampler = null;
let _bindGroups = [null, null];
let _bgl = null;
let _build = null;
let _arr = new ArrayBuffer(UB);
let _f = new Float32Array(_arr);

const _p = { bass: 0, high: 0, decay: 0.88, spin: 0, twist: 0.6 };

export function setContourParams(p = {}) {
    if (p.bass  !== undefined) _p.bass  = p.bass;
    if (p.high  !== undefined) _p.high  = p.high;
    if (p.decay !== undefined) _p.decay = p.decay;
    if (p.spin  !== undefined) _p.spin  = p.spin;
    if (p.twist !== undefined) _p.twist = p.twist;
}

export function setContourCamera(view) {
    _camView = view;
    if (_pipeline) _build();
}

export async function initContours(device, texMgr, passMgr) {
    _device = device;

    const src = await fetch('./shaders/contours.wgsl?v=3').then(r => r.text());
    const module = device.createShaderModule({ label: 'contours', code: src });

    for (let i = 0; i < 2; i++) {
        _tex[i] = texMgr.create('contour' + i, WIDTH, HEIGHT, 'rgba16float',
            GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC);
        _view[i] = _tex[i].createView();
    }

    _ubo = device.createBuffer({ label: 'contour_uniforms', size: UB, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });

    _camSampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });

    const bgl = device.createBindGroupLayout({
        label: 'contours_bgl',
        entries: [
            { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
            { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
            { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
            { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        ],
    });

    _bgl = bgl;

    _pipeline = await device.createRenderPipelineAsync({
        label: 'contours',
        layout: device.createPipelineLayout({ bindGroupLayouts: [bgl] }),
        vertex:   { module, entryPoint: 'vs_main' },
        fragment: { module, entryPoint: 'fs_main', targets: [{ format: 'rgba16float' }] },
        primitive: { topology: 'triangle-list' },
    });

    passMgr.add({
        label: 'contours',
        pipeline: _pipeline,
        bindGroupFn: () => _bindGroups[_cur ^ 1] ?? _bindGroups[0],
        dispatch: { type: 'render', targetView: () => _view[_cur], clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', drawCount: 3 },
    });

    _build = () => {
        if (!_camView) return;
        _bindGroups[0] = device.createBindGroup({
            layout: _bgl,
            entries: [
                { binding: 0, resource: { buffer: _ubo } },
                { binding: 1, resource: _camView },
                { binding: 2, resource: _camSampler },
                { binding: 3, resource: _view[0] },
            ],
        });
        _bindGroups[1] = device.createBindGroup({
            layout: _bgl,
            entries: [
                { binding: 0, resource: { buffer: _ubo } },
                { binding: 1, resource: _camView },
                { binding: 2, resource: _camSampler },
                { binding: 3, resource: _view[1] },
            ],
        });
    };
    if (_camView) _build();

    function tick(frame, time) {
        _f[0] = time;
        _f[1] = _p.decay;
        _f[2] = 4 / 3;
        _f[3] = _p.spin;
        _f[4] = _p.twist;
        _f[5] = _p.bass;
        _f[6] = _p.high;
        device.queue.writeBuffer(_ubo, 0, _arr);
        _cur ^= 1;
    }

    return { tick, view: () => _view[_cur] };
}
