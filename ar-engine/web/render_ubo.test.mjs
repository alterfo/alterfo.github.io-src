import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const SIZES = { 'f32': [4, 4], 'u32': [4, 4], 'i32': [4, 4], 'vec2<f32>': [8, 8], 'vec4<f32>': [16, 16] };

function structLayout(src, name) {
    const start = src.indexOf(`struct ${name} {`);
    assert.notEqual(start, -1, `struct ${name} not found`);
    const body = src.slice(start, src.indexOf('}', start));
    const fields = [...body.matchAll(/^\s*(\w+)\s*:\s*([\w<>0-9]+)\s*,/gm)];
    let offset = 0;
    let align = 1;
    for (const [, field, type] of fields) {
        const entry = SIZES[type];
        assert.ok(entry, `unknown type ${type} for field ${field}`);
        const [size, fieldAlign] = entry;
        align = Math.max(align, fieldAlign);
        offset = Math.ceil(offset / fieldAlign) * fieldAlign;
        offset += size;
    }
    return Math.ceil(offset / align) * align;
}

test('UBO buffer covers the shader struct', () => {
    const wgsl = readFileSync(new URL('./shaders/render.wgsl', import.meta.url), 'utf8');
    const js = readFileSync(new URL('./render.js', import.meta.url), 'utf8');
    const need = structLayout(wgsl, 'RenderUniforms');
    const have = Number(js.match(/const UBO_BYTES = (\d+);/)[1]);
    assert.ok(have >= need, `UBO_BYTES ${have} < struct size ${need}`);
    assert.equal(have % 16, 0, `UBO_BYTES ${have} is not a multiple of 16`);
});

test('palette floats fit inside the UBO', () => {
    const wgsl = readFileSync(new URL('./shaders/render.wgsl', import.meta.url), 'utf8');
    const js = readFileSync(new URL('./render.js', import.meta.url), 'utf8');
    const need = structLayout(wgsl, 'RenderUniforms');
    const idx = [...js.matchAll(/_uf\[(\d+)\]/g)].map(m => Number(m[1]));
    const maxIdx = Math.max(...idx);
    assert.ok((maxIdx + 1) * 4 <= need, `write index ${maxIdx} exceeds struct size ${need}`);
});

test('palette base index matches the struct c0 offset', () => {
    const wgsl = readFileSync(new URL('./shaders/render.wgsl', import.meta.url), 'utf8');
    const js = readFileSync(new URL('./render.js', import.meta.url), 'utf8');
    const start = wgsl.indexOf('struct RenderUniforms {');
    const body = wgsl.slice(start, wgsl.indexOf('}', start));
    const fields = [...body.matchAll(/^\s*(\w+)\s*:\s*([\w<>0-9]+)\s*,/gm)];
    let offset = 0;
    let align = 1;
    let c0 = -1;
    for (const [, field, type] of fields) {
        const [size, fieldAlign] = SIZES[type];
        align = Math.max(align, fieldAlign);
        offset = Math.ceil(offset / fieldAlign) * fieldAlign;
        if (field === 'c0') c0 = offset / 4;
        offset += size;
    }
    const at = Number(js.match(/export const PALETTE_AT = (\d+);/)[1]);
    assert.equal(at, c0, `PALETTE_AT ${at} does not match struct offset ${c0}`);
});


test('every named uniform offset matches the WGSL field', () => {
    const wgsl = readFileSync(new URL('./shaders/render.wgsl', import.meta.url), 'utf8');
    const js = readFileSync(new URL('./render.js', import.meta.url), 'utf8');
    const start = wgsl.indexOf('struct RenderUniforms {');
    const body = wgsl.slice(start, wgsl.indexOf('}', start));
    const fields = [...body.matchAll(/^\s*(\w+)\s*:\s*([\w<>0-9]+)\s*,/gm)];

    const offset = {};
    let off = 0;
    let align = 1;
    for (const [, field, type] of fields) {
        const [size, fieldAlign] = SIZES[type];
        align = Math.max(align, fieldAlign);
        off = Math.ceil(off / fieldAlign) * fieldAlign;
        offset[field] = off / 4;
        off += size;
    }

    const map = {
        time: 'time', hydraRot: 'hydra_rot', linesMode: 'lines_mode', kalMode: 'kal_mode',
        kalPrev: 'kal_prev', kalFade: 'kal_fade', plume: 'plume', ifs: 'ifs',
        touchX: 'touch_x', touchY: 'touch_y', touchPress: 'touch_press', silk: 'silk',
        cosmos: 'cosmos_mode', energy: 'energy',
    };
    const block = js.slice(js.indexOf('export const U = {'), js.indexOf('};', js.indexOf('export const U = {')));
    const declared = [...block.matchAll(/(\w+)\s*:\s*(\d+)/g)];
    assert.ok(declared.length >= 12, 'U map not parsed');
    for (const [, key, value] of declared) {
        const wgslName = map[key];
        assert.ok(wgslName, `U.${key} has no WGSL field mapping`);
        assert.equal(Number(value), offset[wgslName], `U.${key} ${value} != offset ${offset[wgslName]}`);
    }
});
