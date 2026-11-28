// plume.wgsl — faithful port of the original touch-plume shader.
//   a   = (i%6)/6*TAU + t*spin
//   xy  = touch + (cs*age*snd*0.2 - 0.1) * 0.1      // a tight cluster, not a blob
//   pos = xy * (1 + (age + t))
//   hue = mix(age + 0.6 + sin(v*TAU)*0.9, 0, press)
//   col = hsv2rgb(hue, 1-age, snd + press); alpha = 1-age
// Only the point expansion differs: WebGPU has no gl_PointSize, so each instance is
// a small quad with a round mask.

struct PU {
    time   : f32,
    aspect : f32,
    tx     : f32,
    ty     : f32,
    press  : f32,
    stamp  : f32,
    snd    : f32,
    spin   : f32,
};

@group(0) @binding(0) var<uniform> u : PU;

struct VSOut {
    @builtin(position) pos : vec4<f32>,
    @location(0) color     : vec4<f32>,
    @location(1) local     : vec2<f32>,
};

const COLS : f32 = 240.0;
const TAU  : f32 = 6.2831853;

fn hsv2rgb(c: vec3<f32>) -> vec3<f32> {
    let cc = vec3<f32>(c.x, clamp(c.y, 0.0, 1.0), clamp(c.z, 0.0, 1.0));
    let K  = vec4<f32>(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
    let p  = abs(fract(vec3<f32>(cc.x) + K.xyz) * 6.0 - K.www);
    return cc.z * mix(vec3<f32>(K.xxx), clamp(p - vec3<f32>(K.xxx), vec3<f32>(0.0), vec3<f32>(1.0)), cc.y);
}

@vertex
fn vs_main(@builtin(vertex_index) vi : u32,
           @builtin(instance_index) ii : u32) -> VSOut {
    let i      = f32(ii);
    let v      = (i % COLS) / COLS;
    let age    = floor(i / COLS) / COLS;
    let invAge = 1.0 - age;
    let t      = max(0.0, min(u.time - u.stamp, 8.0));
    let snd    = clamp(u.snd, 0.0, 1.0);
    let press  = clamp(u.press, 0.0, 1.0);

    let a  = (i % 6.0) / 6.0 * TAU + t * u.spin;
    let cs = vec2<f32>(cos(a), sin(a));
    let xy = vec2<f32>(u.tx, u.ty) + (cs * age * snd * 0.2 - vec2<f32>(0.1)) * 0.1;

    let grow = 1.0 + (age + t);
    let size = mix(20.0, 1.0, age);
    let corner = vec2<f32>(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - vec2<f32>(1.0);
    let res  = vec2<f32>(u.aspect, 1.0);
    let quad = corner * vec2<f32>(size) / res * 0.0018;

    let hue   = mix(age + 0.6 + sin(v * TAU) * 0.9, 0.0, press);
    let color = hsv2rgb(vec3<f32>(hue, invAge, snd + press));
    let fade  = mix(color, vec3<f32>(0.06, 0.0, 0.14), age) * invAge;

    var out: VSOut;
    out.pos   = vec4<f32>(xy * grow + quad, 0.5, 1.0);
    out.color = vec4<f32>(fade, invAge);
    out.local = corner;
    return out;
}

@fragment
fn fs_main(in: VSOut) -> @location(0) vec4<f32> {
    let d    = length(in.local);
    let mask = 1.0 - smoothstep(0.45, 1.0, d);
    return vec4<f32>(in.color.rgb * mask, in.color.a * mask);
}
