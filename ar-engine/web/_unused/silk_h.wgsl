// silk_h.wgsl — height field for the liquid-chrome silk drapery.
// Splitting the fold function out of the raymarcher keeps the per-step cost to one
// texel lookup instead of ~14 trig calls. Fixed 1024x1024 target.

struct SH {
    time  : f32,
    amp   : f32,
    steep : f32,
    warp  : f32,
    cam   : f32,
    pad0  : f32,
    pad1  : f32,
    pad2  : f32,
};

@group(0) @binding(0) var<uniform> u          : SH;
@group(0) @binding(1) var          trail_tex  : texture_2d<f32>;

const RES   : f32 = 1024.0;
const SPAN  : f32 = 1.55;
const CA_S  : f32 = -0.4439481;
const CA_C  : f32 = 0.8960554;

struct VSOut { @builtin(position) pos : vec4<f32> };

@vertex
fn vs_main(@builtin(vertex_index) vi : u32) -> VSOut {
    var pts = array<vec2<f32>, 3>(
        vec2<f32>(-1.0,  3.0), vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0));
    var o : VSOut;
    o.pos = vec4<f32>(pts[vi], 0.0, 1.0);
    return o;
}

fn silk_tube(x: f32, steep: f32) -> f32 {
    let s = sin(x + steep * sin(x));
    return s - 0.22 * (1.0 - s * s);
}

fn silk_h(x: f32, y: f32, t: f32, amp: f32, steep: f32, warp: f32) -> f32 {
    var qx = (CA_C * x - CA_S * y) * 1.52 * 1.82;
    var qy = (CA_S * x + CA_C * y) * 1.52 * 1.14;

    qx += 0.84 * (0.72 * sin(qy * 1.15 + 0.45 + t * 0.35)
                + 0.28 * cos(qy * 2.05 - 0.70 - t * 0.25));

    let f1x = sin(qy * 1.25 + qx * 0.48 + 0.35 + t * 0.30);
    let f1y = cos(qx * 1.05 - qy * 0.65 - 0.30 - t * 0.22);
    var wx = qx + warp * 0.52 * f1x;
    var wy = qy + warp * 0.52 * f1y;

    let f2x = cos(wy * 1.70 - wx * 0.62 + 0.75 - t * 0.18);
    let f2y = sin(wx * 1.40 + wy * 0.78 - 0.45 + t * 0.16);
    wx += warp * 0.26 * f2x;
    wy += warp * 0.26 * f2y;

    let w1 = silk_tube(wx * 2.65 + 0.65 * sin(wy * 1.25 + 0.25 + t * 0.28), steep);
    let w2 = silk_tube(wx * 1.85 + wy * 1.35 + 0.58 * cos(wy * 1.35 - wx * 0.55 - t * 0.22), steep * 0.80);
    let p3 = wx * 5.10 + 1.25 * sin(wy * 1.45 + wx * 0.65 + 0.5);
    let w3 = sin(p3 + 0.35 * sin(p3));
    let macroW = sin(wx * 0.95 - wy * 0.75 + 0.45 * sin(wy * 0.95));

    return (0.38 * w1 + 0.27 * w2 + 0.14 * w3 + 0.24 * macroW) * amp;
}

@fragment
fn fs_main(in: VSOut) -> @location(0) vec4<f32> {
    let uvp = in.pos.xy / RES;
    let x = (uvp.x * 2.0 - 1.0) * SPAN;
    let y = (uvp.y * 2.0 - 1.0) * SPAN;

    var h = silk_h(x, y, u.time, u.amp, u.steep, u.warp);

    let tsz = textureDimensions(trail_tex);
    let tf  = vec2<f32>(f32(tsz.x), f32(tsz.y));
    let tc  = clamp(vec2<i32>(uvp * tf), vec2<i32>(0, 0), vec2<i32>(i32(tsz.x) - 1, i32(tsz.y) - 1));
    let cam = textureLoad(trail_tex, tc, 0).rgb;
    h += (cam.r - cam.g * 0.6 + cam.b * 0.4) * u.cam;

    return vec4<f32>(h, 0.0, 0.0, 1.0);
}
