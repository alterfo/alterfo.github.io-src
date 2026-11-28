// plume.js — camera-driven instanced plume trail (port of the touch plume).
// Exports: initPlume(device, texMgr, passMgr) -> { tick, view }
//          setPlumeParams({ spin })

import { WIDTH, HEIGHT } from './renderer.js';
import { cameraTouch, cameraActive } from './camera.js';

const UB = 32;
const ROWS = 240;
const COLS = 240;
const INSTANCES = ROWS * COLS;

let _device = null;
let _pipeline = null;
let _ubo = null;
let _texture = null;
let _view = null;
let _bindGroup = null;
let _arr = new ArrayBuffer(UB);
let _f = new Float32Array(_arr);

const _p = { spin: 26, snd: 0 };

export function setPlumeParams(p = {}) {
    if (p.spin !== undefined) _p.spin = p.spin;
    if (p.snd  !== undefined) _p.snd  = p.snd;
}

export async function initPlume(device, texMgr, passMgr) {
    _device = device;

    const src = await fetch('./shaders/plume.wgsl?v=3').then(r => r.text());
    const module = device.createShaderModule({ label: 'plume', code: src });

    _texture = texMgr.create('plume', WIDTH, HEIGHT, 'rgba16float',
        GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC);
    _view = _texture.createView();

    _ubo = device.createBuffer({
        label: 'plume_uniforms',
        size: UB,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    const bgl = device.createBindGroupLayout({
        label: 'plume_bgl',
        entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }],
    });

    _bindGroup = device.createBindGroup({
        layout: bgl,
        entries: [{ binding: 0, resource: { buffer: _ubo } }],
    });

    _pipeline = await device.createRenderPipelineAsync({
        label: 'plume',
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
        primitive: { topology: 'triangle-list' },
    });

    passMgr.add({
        label: 'plume',
        pipeline: _pipeline,
        bindGroupFn: () => _bindGroup,
        dispatch: {
            type: 'render',
            targetView: _view,
            clearValue: { r: 0, g: 0, b: 0, a: 1 },
            loadOp: 'clear',
            drawCount: 6,
            instances: INSTANCES,
        },
    });

    function tick(frame, time) {
        const live  = cameraActive();
        const touch = live ? cameraTouch() : { x: 0.5, y: 0.5, press: 0.45, stamp: time - 0.30 };
        _f[0] = time;
        _f[1] = WIDTH / HEIGHT;
        _f[2] = (touch.x - 0.5) * 2.0;
        _f[3] = -(touch.y - 0.5) * 2.0;
        _f[4] = touch.press;
        _f[5] = touch.stamp;
        _f[6] = _p.snd;
        _f[7] = _p.spin;
        device.queue.writeBuffer(_ubo, 0, _arr);
    }

    return { tick, view: () => _view, instances: INSTANCES };
}
