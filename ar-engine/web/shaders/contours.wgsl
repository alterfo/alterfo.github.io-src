// Contour trail pass: folded camera edges accumulate into a ping-pong texture
// with audio-driven decay, so an accent keeps glowing while the sound lasts.

struct CU {
    time   : f32,
    decay  : f32,
    sa     : f32,
    spin   : f32,
    twist  : f32,
    bass   : f32,
    high   : f32,
    pad0   : f32,
};

@group(0) @binding(0) var<uniform> u : CU;
@group(0) @binding(1) var cam_tex  : texture_2d<f32>;
@group(0) @binding(2) var cam_smp  : sampler;
@group(0) @binding(3) var prev_tex : texture_2d<f32>;

struct VSOut { @builtin(position) pos : vec4<f32> };

@vertex
fn vs_main(@builtin(vertex_index) vi : u32) -> VSOut {
    var pts = array<vec2<f32>, 3>(
        vec2<f32>(-1.0,  3.0), vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0));
    var out : VSOut;
    out.pos = vec4<f32>(pts[vi], 0.0, 1.0);
    return out;
}

@fragment
fn fs_main(in: VSOut) -> @location(0) vec4<f32> {
    let size = vec2<f32>(textureDimensions(prev_tex));
    let uv   = in.pos.xy / size;

    let fa = size.x / size.y;
    let X  = (uv.x - 0.5) * fa;
    let Y  = uv.y - 0.5;

    let k   = fa / u.sa;
    let cuv = vec2<f32>(0.5 + X / (k * u.sa), 0.5 + Y / k);

    let cam_sz = vec2<f32>(textureDimensions(cam_tex));
    let tx = 1.6 / cam_sz.x;
    let ty = 1.6 / cam_sz.y;

    let c00 = dot(textureSampleLevel(cam_tex, cam_smp, cuv - vec2<f32>(tx, ty), 0.0).rgb, vec3<f32>(0.333));
    let c20 = dot(textureSampleLevel(cam_tex, cam_smp, cuv + vec2<f32>(tx, -ty), 0.0).rgb, vec3<f32>(0.333));
    let c02 = dot(textureSampleLevel(cam_tex, cam_smp, cuv + vec2<f32>(-tx, ty), 0.0).rgb, vec3<f32>(0.333));
    let c22 = dot(textureSampleLevel(cam_tex, cam_smp, cuv + vec2<f32>(tx, ty), 0.0).rgb, vec3<f32>(0.333));
    let cmag = sqrt((c20 - c00) * (c20 - c00) + (c02 - c00) * (c02 - c00) + (c22 - c00) * (c22 - c00));

    let lo = 0.055 - 0.040 * clamp(u.bass, 0.0, 1.0);
    let hi = 0.30 - 0.10 * clamp(u.bass, 0.0, 1.0);
    let edge = smoothstep(lo, hi, cmag);

    let prev = textureSampleLevel(prev_tex, cam_smp, uv, 0.0).rgb;

    let decayGain = clamp(u.decay + 0.10 * u.bass + 0.05 * u.high, 0.0, 0.985);
    let faded = prev * decayGain;
    let fresh = vec3<f32>(edge) * vec3<f32>(1.0, 0.92, 0.85);
    let out = max(faded, fresh);
    return vec4<f32>(out, 1.0);
}
