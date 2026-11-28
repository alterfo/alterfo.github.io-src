// Instanced hex-tunnel line geometry: 128 rings × 36 segments = 4608 quads.
// Real 3D positions with perspective, depth fog and per-ring colour.

struct LinesU {
    time   : f32,
    aspect : f32,
    bass   : f32,
    high   : f32,
    spin   : f32,
    width  : f32,
    pad0   : f32,
    pad1   : f32,
};

@group(0) @binding(0) var<uniform> u : LinesU;

struct VSOut {
    @builtin(position) pos : vec4<f32>,
    @location(0) col : vec3<f32>,
    @location(1) side : f32,
};

const NL   = 128.0;
const SEGS = 36.0;
const TAU  = 6.2831853;

fn field(L: f32, ph: f32) -> vec3<f32> {
    let r  = L / (NL - 1.0);
    let rr = fract(r + u.time * 0.008);
    let e  = L - floor(L / 6.0) * 6.0;
    let a0 = e / 6.0 * TAU + rr * 0.42 + u.high * 0.45 * sin(u.spin + L * 0.7);
    let a  = a0 + ph * (TAU / 6.0);
    let breath = 1.0 + 0.55 * u.bass + 0.12 * u.bass * sin(rr * 18.0 + u.time * 3.0);
    let rad = 1.10 * breath;
    let z   = (rr - 0.5) * 3.0;
    return vec3<f32>(cos(a) * rad, sin(a) * rad, z);
}

fn project(p: vec3<f32>) -> vec2<f32> {
    let zc = p.z + 3.4;
    return vec2<f32>(p.x / zc * u.aspect * 0.62, p.y / zc * 1.10);
}

fn pal(t: f32) -> vec3<f32> {
    let a = vec3<f32>(0.42, 0.55, 0.75);
    let b = vec3<f32>(0.35, 0.30, 0.25);
    let c = vec3<f32>(1.0, 1.0, 1.0);
    return a + b * cos(TAU * (c * t + vec3<f32>(0.0, 0.33, 0.67)));
}

@vertex
fn vs_main(@builtin(vertex_index) vi : u32, @builtin(instance_index) ii : u32) -> VSOut {
    let L  = floor(f32(ii) / SEGS);
    let ph = (f32(ii) - L * SEGS) / SEGS;

    let A = field(L, ph);
    let B = field(L, ph + 1.0 / SEGS);
    let a = project(A);
    let b = project(B);

    var corner = array<vec2<f32>, 4>(
        vec2<f32>(-1.0, -1.0), vec2<f32>(-1.0, 1.0),
        vec2<f32>( 1.0, -1.0), vec2<f32>( 1.0, 1.0),
    );
    let c = corner[vi];

    var d = b - a;
    var len = length(d);
    if (len < 1e-5) {
        d = vec2<f32>(1.0, 0.0);
        len = 1.0;
    }
    d = d / len;
    let n = vec2<f32>(-d.y, d.x);

    let r     = L / (NL - 1.0);
    let depth = clamp((A.z + 1.5) / 3.0, 0.0, 1.0);
    let w = (0.0016 + 0.0022 * u.width) * (1.0 - 0.45 * depth);

    let mid = mix(a, b, c.x * 0.5 + 0.5);
    let off = n * c.y * w + vec2<f32>(0.0, 0.0);
    let pos = mid + off;

    var out : VSOut;
    out.pos = vec4<f32>(pos, 0.0, 1.0);
    let bright = (0.055 + 0.10 * u.width) * (0.45 + 0.55 * depth) * (1.0 + 1.2 * u.bass);
    out.col = pal(0.10 + r * 0.55 + 0.20 * u.high) * bright;
    out.side = c.y;
    return out;
}

@fragment
fn fs_main(in: VSOut) -> @location(0) vec4<f32> {
    let e = 1.0 - smoothstep(0.25, 1.0, abs(in.side));
    return vec4<f32>(in.col * e, 1.0);
}
