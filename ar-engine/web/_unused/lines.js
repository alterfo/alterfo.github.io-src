// lines.js — instanced 3D hex-tunnel line geometry.
// Exports: initLines(device, texMgr, passMgr) -> { tick, view }
//          setLinesParams({ bass, high, width })

import { WIDTH, HEIGHT } from './renderer.js';

const UB = 32;
const SEGMENTS = 128 * 36;

let _device = null;
let _pipeline = null;
let _ubo = null;
let _texture = null;
let _view = null;
let _bindGroup = null;
let _arr = new ArrayBuffer(UB);
let _f = new Float32Array(_arr);

const _p = { bass: 0, high: 0, width: 0.5, spin: 0 };

export function setLinesParams(p = {}) {
    if (p.bass  !== undefined) _p.bass  = p.bass;
    if (p.high  !== undefined) _p.high  = p.high;
    if (p.width !== undefined) _p.width = p.width;
}

export async function initLines(device, texMgr, passMgr) {
    _device = device;

    const src = await fetch('./shaders/lines.wgsl?v=1').then(r => r.text());
    const module = device.createShaderModule({ label: 'lines', code: src });

    _texture = texMgr.create('lines', WIDTH, HEIGHT, 'rgba16float',
        GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC);
    _view = _texture.createView();

    _ubo = device.createBuffer({
        label: 'lines_uniforms',
        size: UB,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    const bgl = device.createBindGroupLayout({
        label: 'lines_bgl',
        entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }],
    });

    _bindGroup = device.createBindGroup({
        layout: bgl,
        entries: [{ binding: 0, resource: { buffer: _ubo } }],
    });

    _pipeline = await device.createRenderPipelineAsync({
        label: 'lines',
        layout: device.createPipelineLayout({ bindGroupLayouts: [bgl] }),
        vertex:   { module, entryPoint: 'vs_main' },
        fragment: {
            module, entryPoint: 'fs_main',
            targets: [{
                format: 'rgba16float',
                blend: {
                    color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
                    alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
                },
            }],
        },
        primitive: { topology: 'triangle-strip' },
    });

    passMgr.add({
        label: 'lines',
        pipeline: _pipeline,
        bindGroupFn: () => _bindGroup,
        dispatch: { type: 'render', targetView: _view, clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', drawCount: 4, instances: SEGMENTS },
    });

    function tick(frame, time) {
        _f[0] = time;
        _f[1] = WIDTH / HEIGHT;
        _f[2] = _p.bass;
        _f[3] = _p.high;
        _f[4] = time * 0.018;
        _f[5] = _p.width;
        device.queue.writeBuffer(_ubo, 0, _arr);
    }

    return { tick, view: () => _view, instances: SEGMENTS };
}
