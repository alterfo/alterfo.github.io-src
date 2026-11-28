// silk.wgsl — liquid-chrome shader: raymarched height field, finite 8-sector studio,
// thin-film iridescence, one reflection bounce. Audio drives the fold parameters and
// the camera motion drives the studio rotation, replacing the original mouse drag.

struct SU {
    time     : f32,
    exposure : f32,
    rot      : f32,
    irid     : f32,
    rough    : f32,
    glow     : f32,
    crest    : f32,
    pad0     : f32,
};

@group(0) @binding(0) var<uniform> u    : SU;
@group(0) @binding(1) var          htex : texture_2d<f32>;

const RES  : f32 = 1024.0;
const SPAN : f32 = 1.55;
const LIP  : f32 = 0.19;
const YAW  : f32 = -0.39;
const PITCH : f32 = 0.2145;

struct VSOut { @builtin(position) pos : vec4<f32> };

@vertex
fn vs_main(@builtin(vertex_index) vi : u32) -> VSOut {
    var pts = array<vec2<f32>, 3>(
        vec2<f32>(-1.0,  3.0), vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0));
    var o : VSOut;
    o.pos = vec4<f32>(pts[vi], 0.0, 1.0);
    return o;
}

fn hgt_tap(ix: i32, iy: i32) -> f32 {
    let c = clamp(vec2<i32>(ix, iy), vec2<i32>(0, 0), vec2<i32>(i32(RES) - 1, i32(RES) - 1));
    return textureLoad(htex, c, 0).r;
}

fn hgt(p: vec2<f32>) -> f32 {
    let uv = p / (2.0 * SPAN) + vec2<f32>(0.5);
    let f  = uv * RES - vec2<f32>(0.5);
    let i  = vec2<i32>(floor(f));
    let t  = f - vec2<f32>(floor(f));
    let a = hgt_tap(i.x,     i.y);
    let b = hgt_tap(i.x + 1, i.y);
    let c = hgt_tap(i.x,     i.y + 1);
    let d = hgt_tap(i.x + 1, i.y + 1);
    return mix(mix(a, b, t.x), mix(c, d, t.x), t.y);
}

fn amap(p: vec3<f32>) -> f32 {
    return (p.z - hgt(p.xy)) * LIP;
}

fn rot2(a: f32) -> mat2x2<f32> {
    let s = sin(a);
    let c = cos(a);
    return mat2x2<f32>(c, s, -s, c);
}

fn normal_at(p: vec3<f32>, eps: f32) -> vec3<f32> {
    var n = vec3<f32>(0.0);
    for (var i = 0; i < 4; i = i + 1) {
        let fi = f32(i);
        let e = 0.57735027 * (2.0 * vec3<f32>(
            f32((i32(i) + 3) >> 1 & 1), f32((i32(i) >> 1) & 1), f32(i32(i) & 1)) - vec3<f32>(1.0));
        n = n + e * amap(p + e * eps);
        let _unused = fi;
    }
    return normalize(n);
}

fn ao_at(p: vec3<f32>, n: vec3<f32>) -> f32 {
    let d = vec3<f32>(0.028, 0.090, 0.180);
    let w = vec3<f32>(1.15, 0.72, 0.42);
    var occ = 0.0;
    for (var i = 0; i < 3; i = i + 1) {
        let h = d[i];
        occ += max(h - amap(p + n * h), 0.0) * w[i];
    }
    return clamp(1.0 - 2.25 * occ, 0.06, 1.0);
}

fn studio_strip(d: vec3<f32>, nAxis: vec3<f32>, tAxis: vec3<f32>,
                width: f32, lenLim: f32, rough: f32) -> f32 {
    let w     = width + rough * 0.16;
    let comp  = width / w;
    let dist  = abs(dot(d, nAxis));
    let along = abs(dot(d, tAxis));
    return exp(-(dist * dist) / (w * w))
         * smoothstep(lenLim, lenLim * 0.25, along)
         * mix(1.0, comp, 0.55);
}

fn hsv_band(seed: vec3<f32>) -> vec3<f32> {
    return normalize(seed);
}

fn studio(P: vec3<f32>, R: vec3<f32>, rough: f32, crestMask: f32, rotm: mat2x2<f32>) -> vec3<f32> {
    let rad2 = 3.4 * 3.4;
    let b = dot(P, R);
    let c = dot(P, P) - rad2;
    let tHit = -b + sqrt(max(b * b - c, 0.0));
    var hitDir = normalize(P + R * tHit);
    hitDir = vec3<f32>(hitDir.x, hitDir.y, hitDir.z);
    let hx = rotm * hitDir.xz;
    hitDir = vec3<f32>(hx.x, hitDir.y, hx.y);

    var d = normalize(R);
    let dx = rotm * d.xz;
    d = vec3<f32>(dx.x, d.y, dx.y);

    let k = 11.5 / (1.0 + rough * 2.2);

    let wCobalt   = exp(k * dot(hitDir, hsv_band(vec3<f32>(-0.18, -0.10, 0.98))));
    let wCyan     = exp(k * dot(hitDir, hsv_band(vec3<f32>( 0.45, -0.32, 0.83))));
    let wTealTop  = exp(k * dot(hitDir, hsv_band(vec3<f32>(-0.12,  0.65, 0.75))));
    let wGold     = exp(k * dot(hitDir, hsv_band(vec3<f32>( 0.52,  0.46, 0.72))));
    let wAmberLo  = exp(k * dot(hitDir, hsv_band(vec3<f32>( 0.05, -0.62, 0.78))));
    let wRed      = exp(k * dot(hitDir, hsv_band(vec3<f32>(-0.62,  0.24, 0.75))));
    let wCrimson  = exp(k * dot(hitDir, hsv_band(vec3<f32>(-0.38,  0.08, 0.92))));
    let wViolet   = exp(k * dot(hitDir, hsv_band(vec3<f32>(-0.55, -0.52, 0.65))));

    let wSum = wCobalt + wCyan + wTealTop + wGold + wAmberLo + wRed + wCrimson + wViolet + 0.0001;

    var col = (vec3<f32>(0.02, 0.48, 3.45) * wCobalt
             + vec3<f32>(0.00, 2.55, 4.10) * wCyan
             + vec3<f32>(0.00, 2.15, 3.10) * wTealTop
             + vec3<f32>(4.60, 1.55, 0.04) * 1.10 * wGold
             + vec3<f32>(4.00, 2.05, 0.06) * 1.10 * wAmberLo
             + vec3<f32>(4.20, 0.06, 0.14) * wRed
             + vec3<f32>(4.80, 0.10, 0.16) * wCrimson
             + vec3<f32>(0.60, 0.08, 2.95) * wViolet) / wSum;

    col = col * (0.28 + 1.10 * smoothstep(-0.35, 0.85, hitDir.z));

    let pS = 1.0 / (1.0 + rough * 2.4);
    let goldPeak = pow(max(dot(hitDir, hsv_band(vec3<f32>( 0.50,  0.44, 0.75))), 0.0), 16.0 * pS);
    let cyanPeak = pow(max(dot(hitDir, hsv_band(vec3<f32>( 0.50, -0.30, 0.81))), 0.0), 14.0 * pS);
    let redPeak  = pow(max(dot(hitDir, hsv_band(vec3<f32>(-0.48,  0.16, 0.86))), 0.0), 14.0 * pS);
    col += vec3<f32>(7.5, 4.8, 0.65) * goldPeak * 1.10 * (0.40 + 0.60 * crestMask);
    col += vec3<f32>(0.25, 3.40, 4.80) * cyanPeak * (0.45 + 0.55 * crestMask);
    col += vec3<f32>(4.80, 0.18, 0.22) * redPeak * (0.45 + 0.55 * crestMask);

    col += vec3<f32>(1.10, 1.65, 2.75) * studio_strip(d,
        hsv_band(vec3<f32>(0.74, -0.50, -0.45)), hsv_band(vec3<f32>(0.56, 0.80, -0.20)),
        0.080, 0.86, rough);

    let gl1 = studio_strip(d, hsv_band(vec3<f32>( 0.84,  0.42, -0.34)),
                              hsv_band(vec3<f32>(-0.40,  0.88,  0.25)), 0.042, 0.85, rough);
    let gl2 = studio_strip(d, hsv_band(vec3<f32>( 0.10,  0.92, -0.38)),
                              hsv_band(vec3<f32>( 0.95, -0.14,  0.26)), 0.038, 0.76, rough);
    let aaDamp = 1.0 / (1.0 + rough * 3.2);
    let sectorHue = normalize(col + vec3<f32>(0.25));
    col += mix(vec3<f32>(1.0, 0.72, 0.22), sectorHue, 0.35) * 9.0 * gl1 * aaDamp
         * (0.90) * (0.35 + 0.65 * crestMask);
    col += mix(vec3<f32>(0.95, 0.82, 0.45), sectorHue, 0.50) * 7.6 * gl2 * aaDamp
         * (0.35 + 0.65 * crestMask);
    return col;
}

fn thin_film(ndotv: f32, film: f32) -> vec3<f32> {
    let opd = film * (0.42 + 0.58 * ndotv);
    let ph  = vec3<f32>(0.0, 0.33, 0.67);
    let irid = 0.5 + 0.5 * cos(6.28318 * (opd * vec3<f32>(1.0, 1.15, 1.34) + ph));
    return mix(vec3<f32>(0.88), 0.40 + 1.15 * irid, 0.58);
}

fn aces_film(x: vec3<f32>) -> vec3<f32> {
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14),
                 vec3<f32>(0.0), vec3<f32>(1.0));
}

fn tonemap(hdr: vec3<f32>, exposure: f32) -> vec3<f32> {
    let scaled = max(hdr, vec3<f32>(0.0)) * exposure;
    let aces = aces_film(scaled);
    let lum = max(dot(scaled, vec3<f32>(0.2126, 0.7152, 0.0722)), 0.0001);
    let huePres = scaled / (1.0 + lum * 0.68);
    var col = mix(aces, clamp(huePres, vec3<f32>(0.0), vec3<f32>(1.0)), 0.36);
    let luma = dot(col, vec3<f32>(0.2126, 0.7152, 0.0722));
    col = mix(vec3<f32>(luma), col, 1.16);
    col = pow(clamp(col, vec3<f32>(0.0), vec3<f32>(1.0)), vec3<f32>(1.0 / 2.2));
    return smoothstep(vec3<f32>(-0.012), vec3<f32>(1.012), col);
}

@fragment
fn fs_main(in: VSOut) -> @location(0) vec4<f32> {
    let res = vec2<f32>(RES);
    let uv  = (in.pos.xy - 0.5 * res) / min(res.x, res.y);

    let ro = vec3<f32>(sin(YAW) * 3.6, sin(PITCH) * 3.6, cos(YAW) * cos(PITCH) * 3.6);
    let fw = normalize(-ro);
    let ri = normalize(cross(fw, vec3<f32>(0.0, 1.0, 0.0)));
    let up = cross(ri, fw);
    let rd = normalize(fw * 2.45 + ri * (uv.x * 1.45) + up * (uv.y * 1.45));

    let rotm = rot2(u.rot);

    let hMax   = 1.25 * 0.70 + 0.10;
    let tStart = select(1.0, max(0.2, (hMax - ro.z) / rd.z), rd.z < -0.05);
    let tEnd   = select(10.5, min(10.5, (-hMax - ro.z) / rd.z + 0.9), rd.z < -0.05);

    var t = tStart;
    var tHit = -1.0;
    for (var i = 0; i < 56; i = i + 1) {
        let d = amap(ro + rd * t);
        if (d < 0.0012) {
            tHit = t;
            break;
        }
        t += d;
        if (t > tEnd) {
            break;
        }
    }

    if (tHit < 0.0) {
        return vec4<f32>(tonemap(studio(ro, rd, 0.12, 0.5, rotm), u.exposure), 1.0);
    }

    let P1 = ro + rd * tHit;
    let N1 = normal_at(P1, 0.0060);
    let ao1 = ao_at(P1, N1);
    let ndotv = clamp(dot(N1, -rd), 0.0, 1.0);
    let oneMinus = 1.0 - ndotv;

    let fresnel = 0.18 + 0.82 * (oneMinus * oneMinus * oneMinus);
    let crestH  = smoothstep(-0.75 * 0.70, 0.50 * 0.70, P1.z);
    let crestM  = clamp(ao1 * (0.30 + 0.70 * crestH) * (0.45 + 0.55 * u.crest), 0.0, 1.0);

    let R1 = reflect(rd, N1);
    let rough = clamp(u.rough + pow(oneMinus, 2.5) * 0.44, 0.0, 0.92);
    let film  = 1.30 + 0.45 * sin(P1.x * 0.95 - P1.y * 0.75 + P1.z * 1.10);
    let irid  = thin_film(ndotv, film);

    let env = studio(P1, R1, rough, crestM, rotm);

    let bounceOrigin = P1 + N1 * 0.024;
    var t2 = -1.0;
    if (R1.z < 0.48 || bounceOrigin.z < hMax * 0.82) {
        let t2Max = select(3.5, min(3.5, (hMax - bounceOrigin.z) / R1.z), R1.z > 0.08);
        if (t2Max > 0.02 && amap(bounceOrigin) > 0.0005) {
            var tt = 0.0;
            for (var i = 0; i < 24; i = i + 1) {
                let d = amap(bounceOrigin + R1 * tt);
                if (d < 0.0016) {
                    t2 = tt;
                    break;
                }
                tt += d;
                if (tt > t2Max) {
                    break;
                }
            }
        }
    }

    var reflCol = env;
    if (t2 > 0.0) {
        let P2 = bounceOrigin + R1 * t2;
        let N2 = normal_at(P2, 0.0070);
        let ao2 = clamp(0.24 + 0.76 * smoothstep(0.06, 1.35, t2), 0.16, 1.0);
        let ndotv2 = clamp(dot(N2, -R1), 0.0, 1.0);
        let R2 = reflect(R1, N2);
        let rough2 = clamp(rough + 0.22 + pow(1.0 - ndotv2, 2.2) * 0.36, 0.18, 0.95);
        let film2 = 1.45 + 0.40 * cos(P2.y * 1.0 + P2.x * 0.85);
        let irid2 = thin_film(ndotv2, film2);
        let env2 = studio(P2, R2, rough2, 0.22 * ao2, rotm);
        let bounceCol = env2 * mix(vec3<f32>(1.0), irid2, u.irid * 0.75)
                      * (0.20 + 0.80 * ao2) * 0.85;
        reflCol = mix(env, bounceCol, smoothstep(3.5, 2.0, t2));
    }

    let metalTint = mix(vec3<f32>(1.0), irid, u.irid * (0.25 + 0.75 * pow(oneMinus, 1.4)));
    let occ = (0.14 + 0.86 * ao1) * (0.48 + 0.52 * crestH);
    var col = reflCol * metalTint * occ * (1.0 + 0.55 * u.glow);
    col = mix(col, env * (0.32 + 0.68 * ao1), fresnel * 0.32);

    return vec4<f32>(tonemap(max(col, vec3<f32>(0.0)), u.exposure), 1.0);
}
