// Final render pass: reads particle trail (fbB), tonemaps, hue drift, beat flash.

struct RenderUniforms {
    beat_pulse : f32,   // 0..1, exponential-decay spike on kick
    hue_shift  : f32,   // 0..1, slow drift — rotates hue around grey axis
    blend_mode : u32,   // 0=Add(normal), 1=Screen, 2=Difference
    width      : u32,
    height     : u32,
    exposure   : f32,   // tonemap exposure multiplier (default 2.8)
    gamma      : f32,   // gamma curve exponent (default 0.8)
    nova_mode  : f32,   // 1.0 when nova iris mode is active (sclera aura)
    cam_on     : f32,   // 1.0 while the webcam feeds the contour overlay
    cam_strength : f32, // overlay weight, 0 disables it
    cam_debug  : f32,   // 1.0 shows the raw camera mapping, for calibration
    cam_motion : f32,   // 0..1 frame-to-frame change, gates the camera visuals
    cam_spin   : f32,   // accumulated rotation driven by motion speed
    cam_zoom   : f32,   // accumulated zoom driven by approach / retreat
    cam_flow   : f32,   // 0..1 rate of change of the contour field
    cam_approach : f32,
    hydra      : f32,   // 1.0 when the kaleidoscope mode replaces the particle field
    hydra_bass : f32,
    hydra_high : f32,
    hydra_beat : f32,
    time       : f32,
    hydra_rot  : f32,   // integrated audio rotation, never time*rate
    lines_mode : f32,
    kal_mode   : f32,   // active kaleidoscope variant, integer-valued
    kal_prev   : f32,   // previous variant, for the crossfade
    kal_fade   : f32,   // 0 = kal_prev, 1 = kal_mode
    plume      : f32,   // 1.0 when the camera-driven plume trail owns the frame
    ifs        : f32,   // 1.0 when the inversion fractal owns the frame
    touch_x    : f32,   // camera motion centroid, -1..1
    touch_y    : f32,
    touch_press : f32, // 0..1 motion strength at the centroid
    silk       : f32,   // 1.0 when the liquid-chrome drapery owns the frame
    // Colour map stops (vec4 = rgb + padding). Offset 128..191.
    c0         : vec4<f32>,
    c1         : vec4<f32>,
    c2         : vec4<f32>,
    c3         : vec4<f32>,
    // Appended after the palette: the header above is full, inserting a field there
    // would shift c0..c3. Offsets 192 / 196, struct rounds up to 208 bytes.
    cosmos_mode : f32,  // 1.0 when the fractal mandala owns the frame
    energy      : f32,  // 0..1 smoothed overall RMS, drives the mandala phase
};

@group(0) @binding(0) var<uniform> u      : RenderUniforms;
@group(0) @binding(1) var          fb_tex : texture_2d<f32>;
@group(0) @binding(2) var          cam_tex : texture_2d<f32>;
@group(0) @binding(3) var          cam_smp : sampler;
@group(0) @binding(4) var          line_tex : texture_2d<f32>;
@group(0) @binding(5) var          trail_tex : texture_2d<f32>;
@group(0) @binding(6) var          plume_tex : texture_2d<f32>;
@group(0) @binding(7) var          silk_tex  : texture_2d<f32>;

struct VSOut {
    @builtin(position) pos : vec4<f32>,
};

// Fullscreen triangle — 3 hardcoded NDC vertices cover the entire [-1,1]^2 viewport.
@vertex
fn vs_main(@builtin(vertex_index) vi : u32) -> VSOut {
    var pts = array<vec2<f32>, 3>(
        vec2<f32>(-1.0,  3.0),
        vec2<f32>(-1.0, -1.0),
        vec2<f32>( 3.0, -1.0),
    );
    var out: VSOut;
    out.pos = vec4<f32>(pts[vi], 0.0, 1.0);
    return out;
}

// Reinhard-style tonemap — prevents blow-out while preserving colour ratios.
fn tonemap(c: vec3<f32>) -> vec3<f32> {
    return c / (c + vec3<f32>(1.0));
}

// Map luminance [0,1] → 4-stop colour gradient from the palette UBO.
fn palette_lookup(lum: f32) -> vec3<f32> {
    let t     = clamp(lum, 0.0, 1.0) * 3.0;
    let i     = u32(t);
    let f     = fract(t);
    let stops = array<vec3<f32>, 4>(u.c0.rgb, u.c1.rgb, u.c2.rgb, u.c3.rgb);
    return mix(stops[min(i, 3u)], stops[min(i + 1u, 3u)], f);
}

// Rotate hue around the grey axis (1,1,1)/√3 using Rodrigues formula.
fn hueRotate(col: vec3<f32>, shift: f32) -> vec3<f32> {
    let angle = shift * 6.28318;
    let cosA  = cos(angle);
    let sinA  = sin(angle);
    let k     = vec3<f32>(0.57735, 0.57735, 0.57735);
    return col * cosA + cross(k, col) * sinA + k * dot(k, col) * (1.0 - cosA);
}

// Screen blend: 1 - (1-a)(1-b)  — brighter than Add for mid-tones
fn screen(a: vec3<f32>, b: vec3<f32>) -> vec3<f32> {
    return vec3<f32>(1.0) - (vec3<f32>(1.0) - a) * (vec3<f32>(1.0) - b);
}

fn hydra_color(uv: vec2<f32>) -> vec3<f32> {
    let t  = u.time;
    let sc = 1.4 + 2.2 * u.hydra_bass;
    var p  = uv * sc;
    let ang  = atan2(p.y, p.x) + t * 0.12;
    let r    = length(p);
    let fold = 1.04719755;
    let tt   = posmod(ang / fold, 1.0);
    let a    = abs(tt - 0.5) * fold;
    let q    = vec2<f32>(cos(a), sin(a)) * r;

    let freq  = 5.0 + 24.0 * u.hydra_high;
    let ph    = q.x * freq + t * 0.8;
    let bands = 0.5 + 0.5 * sin(ph);
    let iso   = smoothstep(0.90, 1.0, abs(sin(ph)));
    let core  = 1.0 - smoothstep(0.10, 0.55 + 0.35 * u.hydra_bass, r);

    let lum = bands * 0.55 + core * 0.65 + iso * 0.25;
    var c = palette_lookup(clamp(lum, 0.0, 1.0));
    c = c * (0.75 + 0.95 * lum + 0.35 * u.hydra_beat);
    c = c + vec3<f32>(0.55, 0.85, 1.0) * iso * 0.35;
    return c * (1.0 - smoothstep(0.30, 0.50, r));
}


fn posmod(x: f32, m: f32) -> f32 {
    return x - m * floor(x / m);
}

fn frame_edge(ang: f32, fa: f32) -> f32 {
    let c  = max(abs(cos(ang)), 1e-5);
    let s  = max(abs(sin(ang)), 1e-5);
    return min(0.5 * fa / c, 0.5 / s);
}

fn fold_ang(ang: f32) -> f32 {
    let sec = 1.0471976;
    return abs(posmod(ang / sec, 1.0) - 0.5) * sec;
}

fn kal_src(uv: vec2<f32>, faT: f32, mode: i32) -> vec2<f32> {
    let d  = uv - vec2<f32>(0.5);
    let X  = d.x * faT;
    let Y  = d.y;

    if (mode == 3) {
        let px = posmod(X * 1.60 + u.cam_spin * 0.10, 2.0);
        let py = posmod(Y * 1.60 - u.cam_spin * 0.07, 2.0);
        let mx = 1.0 - abs(px - 1.0);
        let my = 1.0 - abs(py - 1.0);
        return vec2<f32>(0.5 + (mx - 0.5) * 0.88 / faT, 0.5 + (my - 0.5) * 0.96);
    }

    let ang0 = atan2(Y, X);
    // The drum index must come from a value that never jumps: quantising a radius that
    // carries the camera zoom makes whole bands flip direction every frame (visible
    // jitter). Zoom scales the continuous ring phase only.
    let rn0  = length(vec2<f32>(X, Y)) / frame_edge(ang0, faT);
    let zoom = clamp(u.cam_zoom, 0.55, 2.40);
    let rn   = rn0 / zoom;
    let slide = clamp(u.cam_approach, -1.0, 1.0) * 0.18;
    // Variant 1 is a finer fan with no concentric structure at all — a different
    // geometry, not the same fold with the rings switched off.
    var secW = 1.0471976;
    if (mode == 1) {
        secW = 0.5235988;
    } else if (mode == 2) {
        secW = 0.7853982;
    }

    var a    = abs(posmod((ang0 + u.cam_spin * 0.30) / secW, 1.0) - 0.5) * secW;
    var ring = abs(posmod(rn * 3.20 + slide, 2.0) - 1.0);

    if (mode == 1) {
        ring = min(rn * 1.15, 1.0);
    } else if (mode == 2) {
        a    = fold_ang(ang0 + u.cam_spin * 0.30 + rn * 2.20);
        ring = abs(posmod(rn * 2.90 + slide, 2.0) - 1.0);
    }

    // Continuous spiral instead of quantised bands: a quantised band index draws
    // visible frame seams that tremble as the source moves. rn0 already spans the
    // whole frame, so twisting the source direction with it still reads every part
    // of the camera.
    let angS = a + rn0 * 6.2831853 * 0.85 + u.hydra_rot + u.time * 0.04;
    let reS  = frame_edge(angS, faT);
    let q    = vec2<f32>(cos(angS), sin(angS)) * (ring * reS);
    return vec2<f32>(0.5 + q.x / faT, 0.5 + q.y);
}

fn trail_at(uv: vec2<f32>, sz: vec2<i32>, szf: vec2<f32>) -> vec3<f32> {
    let cuv = clamp(uv, vec2<f32>(0.0), vec2<f32>(1.0));
    let tc  = clamp(vec2<i32>(cuv * szf), vec2<i32>(0, 0), vec2<i32>(sz.x - 1, sz.y - 1));
    return textureLoad(trail_tex, tc, 0).rgb;
}

fn chrome_env(uv: vec2<f32>, rot: f32) -> vec3<f32> {
    let d = normalize(vec3<f32>((uv.x - 0.5) * 1.7778, (uv.y - 0.5) * -1.0, 0.85));
    let c = cos(rot);
    let sn = sin(rot);
    let q = vec3<f32>(d.x * c - d.y * sn, d.x * sn + d.y * c, d.z);
    let k = 5.0;
    var col = vec3<f32>(0.02, 0.06, 0.16) * exp(k * dot(q, normalize(vec3<f32>(-0.2, -0.1, 0.97))));
    col = col + vec3<f32>(0.02, 0.30, 0.55) * exp(k * dot(q, normalize(vec3<f32>(0.5, -0.3, 0.8))));
    col = col + vec3<f32>(0.55, 0.22, 0.02) * exp(k * dot(q, normalize(vec3<f32>(0.5, 0.5, 0.7))));
    col = col + vec3<f32>(0.45, 0.03, 0.05) * exp(k * dot(q, normalize(vec3<f32>(-0.55, 0.25, 0.8))));
    col = col + vec3<f32>(0.10, 0.02, 0.35) * exp(k * dot(q, normalize(vec3<f32>(-0.5, -0.5, 0.7))));
    let band = exp(-pow((q.y - 0.35) * 6.0, 2.0));
    return col * 0.55 + vec3<f32>(0.65, 0.75, 0.90) * band * 0.35;
}

fn ifs_color(uv: vec2<f32>, faT: f32, sz: vec2<i32>, szf: vec2<f32>) -> vec3<f32> {
    // Driven by approach / retreat only: the camera image is not sampled here.
    let appr = clamp(u.cam_approach, -1.0, 1.0);
    // The other camera channels: a hand pulls the seed, motion jitters it, a press blooms.
    let camMove = clamp(u.cam_motion, 0.0, 1.0);
    let camPress = clamp(u.touch_press, 0.0, 1.0);
    let hand = vec2<f32>(u.touch_x, -u.touch_y);

    // No pan: the fractal must answer approach/retreat with zoom and colour only.
    var p  = (uv * 2.0 - vec2<f32>(1.0)) * vec2<f32>(faT, 1.0);

    // Music owns the shape: bass stretches the constant, high sharpens it, the beat
    // breathes the whole field. Contours bias it locally so they read as part of it.
    let beat  = u.hydra_beat;
    let bass  = u.hydra_bass;
    let high  = u.hydra_high;
    let pulse = 1.0 + 0.28 * beat;
    p = p / max(pulse, 0.4) * (1.0 - 0.55 * appr);
    p = p - hand * (0.35 * camMove);

    let ccBase = 0.92
               + 0.30 * sin(u.time * 0.16 + beat * 1.4)
               + 0.26 * bass
               + 0.14 * high
               + 0.60 * appr
               + 0.16 * camMove * (0.5 + 0.5 * sin(u.time * 1.7));

    for (var i = 0; i < 8; i = i + 1) {
        let cc = ccBase + 0.020 * bass * f32(i);
        p = abs(p) / max(dot(p, p), 0.0008) - vec2<f32>(cc);
        p = p * (1.0 + 0.035 * bass);
    }

    let ang  = atan2(p.y, p.x);
    let rad  = length(p);
    let lobes = 0.5 + 0.5 * sin(ang * 3.0 + u.time * 0.20 + bass * 2.4);
    let bands = 0.5 + 0.5 * sin(rad * 1.7 - u.time * 0.35 + high * 3.0);

    let tintA = hpal(0.06 + 0.42 * lobes + 0.22 * bass + 0.03 * u.time);
    let tintB = hpal(0.55 + 0.30 * bands + 0.18 * high + 0.28 * appr);
    var col = mix(tintA, tintB, clamp(rad * 0.7, 0.0, 1.0));
    col = col * (0.55 + 0.85 * lobes) * (0.65 + 1.35 * bass + 0.75 * beat)
              * (1.0 + 0.45 * appr);
    col = col + vec3<f32>(0.85, 0.93, 1.00) * smoothstep(0.75, 1.0, lobes) * (0.30 + 0.50 * high);
    col = col + vec3<f32>(0.55, 0.80, 1.00) * smoothstep(0.4, 1.0, abs(appr)) * 0.30;
    col = col * (1.0 + 0.45 * camPress);
    return tonemap(max(col, vec3<f32>(0.0)));
}

fn kal_color(uv: vec2<f32>, faT: f32, mode: i32, sz: vec2<i32>, szf: vec2<f32>) -> vec3<f32> {
    let trail = trail_at(kal_src(uv, faT, mode), sz, szf);
    let rr    = length((uv - vec2<f32>(0.5)) * vec2<f32>(faT, 1.0));

    // Variant 1 is a fan of straight sectors: without visible seams the fold reads as
    // amorphous blobs. Highlight the wedge borders so the geometry is legible.
    let dT   = uv - vec2<f32>(0.5);
    let ang0 = atan2(dT.y * 1.0, dT.x * faT);
    let secW = 0.5235988;
    let aFold = abs(posmod(ang0 / secW, 1.0) - 0.5) * secW;
    let seam  = 1.0 - smoothstep(0.0, 0.055, min(aFold, secW - aFold));
    let spokes = select(0.0, seam * 0.55 + 0.08, mode == 1);
    let tint  = hpal(0.18 + 0.55 * rr + 0.06 * u.time + 0.10 * u.hydra_bass);
    let tint2 = hpal(0.62 + 0.35 * rr + 0.10 * u.hydra_high);
    var c = (tint * trail.r + tint2 * trail.g * 0.55) * (0.85 + 1.35 * u.hydra_bass + 0.55 * u.hydra_beat);
    c = c + vec3<f32>(0.90, 0.96, 1.00) * trail.b * 0.30;
    let alive = 0.55 + 0.45 * smoothstep(0.02, 0.20, u.cam_motion);
    c = c + vec3<f32>(0.55, 0.85, 1.00) * spokes * (0.35 + 0.65 * u.hydra_beat);
    return c * alive;
}

fn kaleido_dir(uv: vec2<f32>, sectors: f32, rot: f32) -> vec2<f32> {
    let ang  = atan2(uv.y, uv.x) + rot;
    let fold = 6.2831853 / sectors;
    let t    = posmod(ang / fold, 1.0);
    let a    = abs(t - 0.5) * fold;
    let r    = length(uv);
    return vec2<f32>(cos(a), sin(a)) * r;
}

fn hpal(t: f32) -> vec3<f32> {
    let a = vec3<f32>(0.42, 0.55, 0.75);
    let b = vec3<f32>(0.35, 0.30, 0.25);
    let c = vec3<f32>(1.0, 1.0, 1.0);
    return a + b * cos(6.2831853 * (c * t + vec3<f32>(0.0, 0.33, 0.67)));
}


fn hex_ring(p: vec2<f32>, t: f32) -> f32 {
    let ang = atan2(p.y, p.x);
    let r   = length(p);
    let step6 = 1.04719755;
    let a   = posmod(ang + step6 * 0.5, step6) - step6 * 0.5;
    let hexr = r / max(cos(a), 0.25);
    let rings = abs(fract(-log(max(hexr, 0.02)) * 2.2 + t * 0.30) - 0.5);
    let ringLine = smoothstep(0.055, 0.0, rings);
    let spokes = smoothstep(0.994, 1.0, abs(sin(ang * 3.0 + t * 0.15))) * smoothstep(0.06, 0.30, r);
    return ringLine + spokes * 0.75;
}

fn lines_layer(uv: vec2<f32>) -> vec3<f32> {
    let fb_sz = vec2<f32>(textureDimensions(fb_tex));
    var p = uv - vec2<f32>(0.5);
    p.x = p.x * (fb_sz.x / fb_sz.y);
    p = p * (0.9 + 0.5 * u.hydra_bass);
    let l = hex_ring(p, u.time);
    let tint = mix(vec3<f32>(0.35, 0.55, 0.95), vec3<f32>(0.85, 0.45, 0.95), 0.5 + 0.5 * sin(u.time * 0.2));
    return tint * l * (0.22 + 0.35 * u.hydra_bass);
}

// Cosine palette (Inigo Quilez form). Kept separate from hpal(): the mandala needs the
// saturated teal/magenta cycle, the older modes rely on hpal's muted ramp.
fn cosmic_palette(t: f32) -> vec3<f32> {
    let a = vec3<f32>(0.5, 0.5, 0.5);
    let b = vec3<f32>(0.5, 0.5, 0.5);
    let c = vec3<f32>(1.0, 1.0, 1.0);
    let d = vec3<f32>(0.263, 0.416, 0.557);
    return a + b * cos(6.28318 * (c * t + d));
}

// Fractal mandala: four domain folds, radius-tinted, phase driven by the audio level.
// Ported from a Shadertoy: the original averaged FFT bins (getFreq); here the smoothed
// band envelopes stand in — bass owns the travel speed, the high band tints, RMS is the
// volume term. Time speed is much slower than the original (1.9) on purpose.
fn cosmos_color(uvIn: vec2<f32>, faT: f32) -> vec3<f32> {
    var uv  = (uvIn * 2.0 - vec2<f32>(1.0)) * vec2<f32>(faT, 1.0);

    // Camera shares the same drive as every other mode: the hand carries the
    // mandala's centre, leaning in zooms the folds, motion spins the phase faster.
    let camMove = clamp(u.cam_motion, 0.0, 1.0);
    let camLean = clamp(u.cam_approach, -1.0, 1.0);
    let camPress = clamp(u.touch_press, 0.0, 1.0);
    // Neither translation nor rotation: the folds are a square fract() lattice, so
    // rotating or sliding uv swaps the whole picture for a different one. The camera
    // moves colour, phase and glow only — the mandala keeps its shape.
    uv = uv * (1.0 - 0.05 * camLean);
    let uv0 = uv;

    let bass = clamp(u.hydra_bass, 0.0, 1.0);
    let mid  = clamp(u.hydra_high, 0.0, 1.0);
    let vol  = clamp(u.energy, 0.0, 1.0);
    let t    = u.time;

    var col = vec3<f32>(0.0);

    for (var i = 0; i < 4; i = i + 1) {
        uv = fract(uv * 1.5) - vec2<f32>(0.5);

        var d = length(uv) * exp(-length(uv0));
        let tint = cosmic_palette(length(uv0) + f32(i) * 0.4 + t * 0.4 + mid + bass * 0.35
                                 + u.touch_x * 0.15 + u.touch_y * 0.15);

        let speed = t * (1.10 + 1.40 * bass + 1.20 * camMove);
        d = sin(d * 10.0 + speed + vol * 12.0) / 10.0;
        d = abs(d);
        // The original divides by d unguarded; at a node that is +inf, which turns the
        // whole frame into one white blob. Clamp the divisor, then tonemap the sum.
        d = pow(0.008 / max(d, 0.0008), 1.9);

        col = col + tint * d;
    }

    // Corner falloff; the original lets this go negative, which makes pow() NaN.
    let r = length(uv0);
    col = col * max(1.0 - r * 0.5, 0.0);
    col = pow(max(col, vec3<f32>(0.0)), vec3<f32>(0.9));
    return tonemap(col * (0.55 + 0.10 * camMove + 0.22 * camPress));
}

@fragment
fn fs_main(in: VSOut) -> @location(0) vec4<f32> {
    let ix = i32(in.pos.x);
    let iy = i32(in.pos.y);

    // Scale viewport pixel coords to fb_tex texel coords so the render pass
    // works correctly at any target resolution (preview 960×540 or full 1920×1080).
    let fb_sz = textureDimensions(fb_tex);
    let uvRaw = (vec2<f32>(f32(ix), f32(iy)) + 0.5)
                / vec2<f32>(f32(u.width), f32(u.height));
    let uv = uvRaw;

    let coord = clamp(
        vec2<i32>(uv * vec2<f32>(f32(fb_sz.x), f32(fb_sz.y))),
        vec2<i32>(0, 0),
        vec2<i32>(i32(fb_sz.x) - 1, i32(fb_sz.y) - 1)
    );
    // Particle trail: 5-tap cross blur for anti-aliasing (removes staircase on diagonal lines).
    let mx = vec2<i32>(i32(fb_sz.x) - 1, i32(fb_sz.y) - 1);
    let pix = textureLoad(fb_tex, coord, 0) * 0.5
            + textureLoad(fb_tex, clamp(coord + vec2i( 1, 0), vec2i(0), mx), 0) * 0.125
            + textureLoad(fb_tex, clamp(coord + vec2i(-1, 0), vec2i(0), mx), 0) * 0.125
            + textureLoad(fb_tex, clamp(coord + vec2i( 0, 1), vec2i(0), mx), 0) * 0.125
            + textureLoad(fb_tex, clamp(coord + vec2i( 0,-1), vec2i(0), mx), 0) * 0.125;
    var col: vec3<f32>;
    if (u.silk > 0.5) {
        let sc = clamp(
            vec2<i32>(uv * vec2<f32>(f32(u.width), f32(u.height))),
            vec2<i32>(0, 0),
            vec2<i32>(i32(u.width) - 1, i32(u.height) - 1)
        );
        // The chrome image is layered over an analytic studio so a failed or empty
        // height pass can never leave the frame black.
        col = textureLoad(silk_tex, sc, 0).rgb
            + chrome_env(uv, u.cam_spin * 0.35 + u.hydra_rot) * 0.55
            + pix.rgb * 0.25;
    } else if (u.cosmos_mode > 0.5) {
        col = cosmos_color(uv, f32(fb_sz.x) / f32(fb_sz.y));
    } else if (u.ifs > 0.5) {
        let tsz = vec2<i32>(textureDimensions(trail_tex));
        let tsf = vec2<f32>(f32(tsz.x), f32(tsz.y));
        col = ifs_color(uv, f32(fb_sz.x) / f32(fb_sz.y), tsz, tsf);
    } else if (u.plume > 0.5) {
        let pcoord = clamp(
            vec2<i32>(uv * vec2<f32>(f32(u.width), f32(u.height))),
            vec2<i32>(0, 0),
            vec2<i32>(i32(u.width) - 1, i32(u.height) - 1)
        );
        let pl = textureLoad(plume_tex, pcoord, 0).rgb;
        col = pl + pix.rgb * 0.18;
    } else if (u.lines_mode > 0.5) {
        let lcoord = clamp(
            vec2<i32>(uv * vec2<f32>(f32(u.width), f32(u.height))),
            vec2<i32>(0, 0),
            vec2<i32>(i32(u.width) - 1, i32(u.height) - 1)
        );
        let lin = textureLoad(line_tex, lcoord, 0).rgb;
        col = tonemap(lin * (1.6 + 1.6 * u.exposure * 0.25));
        col = pow(col, vec3<f32>(u.gamma));
        let lumL = dot(col, vec3<f32>(0.2126, 0.7152, 0.0722));
        col = palette_lookup(lumL) * 0.55 + col * 0.75;
    } else if (u.hydra > 0.5) {
        if (u.cam_on > 0.5) {
            let sz  = vec2<i32>(textureDimensions(trail_tex));
            let szf = vec2<f32>(f32(sz.x), f32(sz.y));
            let faT = szf.x / szf.y;
            let m0  = i32(u.kal_mode);
            let m1  = i32(u.kal_prev);
            var c   = kal_color(uv, faT, m0, sz, szf);
            if (u.kal_fade < 0.999 && m1 != m0) {
                c = mix(kal_color(uv, faT, m1, sz, szf), c, clamp(u.kal_fade, 0.0, 1.0));
            }
            col = c + lines_layer(uv) * 0.55;
        } else {
            // No camera: the procedural rosette is folded through the very same
            // kal_src() mapping, otherwise both variants render identically.
            let sz  = vec2<i32>(textureDimensions(trail_tex));
            let szf = vec2<f32>(f32(sz.x), f32(sz.y));
            let faT = szf.x / szf.y;
            let q0  = kal_src(uv, faT, i32(u.kal_mode));
            var q   = q0;
            if (u.kal_fade < 0.999 && i32(u.kal_prev) != i32(u.kal_mode)) {
                q = mix(kal_src(uv, faT, i32(u.kal_prev)), q0, clamp(u.kal_fade, 0.0, 1.0));
            }
            col = hydra_color(q - vec2<f32>(0.5)) + lines_layer(uv) * 0.85;
        }
    } else {
        col = tonemap(pix.rgb * u.exposure);
        col = pow(col, vec3<f32>(u.gamma));
    }

    let selfColoured = u.silk > 0.5 || u.ifs > 0.5 || u.plume > 0.5 || u.cosmos_mode > 0.5;
    if (u.hydra < 0.5 && !selfColoured) {
        let lum = dot(col, vec3<f32>(0.2126, 0.7152, 0.0722));
        let pal = palette_lookup(lum);
        col = pal * 0.65 + col * 0.35;
    }

    if (u.hue_shift > 0.001) {
        col = hueRotate(col, u.hue_shift);
    }

    // blend_mode post-process (meaningful in Advanced multi-layer compositing)
    if (u.blend_mode == 1u) {
        // Screen: boost darker regions slightly for a "glow" look
        col = screen(col, vec3<f32>(0.04, 0.0, 0.08));
    } else if (u.blend_mode == 2u) {
        // Difference-style: invert and re-saturate dark zones
        let inv = vec3<f32>(1.0) - col;
        col = col + inv * inv * 0.5;
    }

    // Nova mode: faint dark limbal tint framing the particle iris edge.
    // The sphere model's sin(φ) foreshortening density now produces the bright
    // limbus itself, so this static ring is reduced to a subtle border tint sitting
    // just outside the sphere rim (R_sphere ≈ 0.295) rather than a hard dark ring.
    if u.nova_mode > 0.5 {
        let norm_x = (f32(ix) + 0.5) / f32(u.width) - 0.5;
        let norm_y = (f32(iy) + 0.5) / f32(u.height) - 0.5;
        let sr = sqrt(norm_x * norm_x * 3.16049 + norm_y * norm_y);  // (16/9)²

        let limbal = smoothstep(0.290, 0.298, sr) * (1.0 - smoothstep(0.302, 0.330, sr));
        col = mix(col, col * 0.45, limbal * 0.30);
    }

    var camDbg = vec3<f32>(0.0);
    if (u.cam_on > 0.5 && u.cam_strength > 0.001 && u.hydra < 0.5) {
        let cam_sz = vec2<f32>(textureDimensions(cam_tex));
        let sa = cam_sz.x / cam_sz.y;
        let fa = f32(fb_sz.x) / f32(fb_sz.y);

        var cuv = uv - vec2<f32>(0.5);
        if (fa > sa) {
            cuv.y = cuv.y * (sa / fa);
        } else {
            cuv.x = cuv.x * (fa / sa);
        }
        let lumC = dot(textureLoad(fb_tex, coord, 0).rgb, vec3<f32>(0.333));
        let lumR = dot(textureLoad(fb_tex, clamp(coord + vec2i(3, 0), vec2i(0), mx), 0).rgb, vec3<f32>(0.333));
        let lumD = dot(textureLoad(fb_tex, clamp(coord + vec2i(0, 3), vec2i(0), mx), 0).rgb, vec3<f32>(0.333));
        let flow = clamp(u.cam_flow, 0.0, 1.0);
        let gain = 0.45 + 2.20 * flow;
        let warp = clamp(vec2<f32>(lumR - lumC, lumD - lumC) * 0.25 * gain,
                         vec2<f32>(-0.06), vec2<f32>(0.06));
        cuv = cuv + warp + vec2<f32>(0.5);

        let tx = 1.0 / cam_sz.x;
        let ty = 1.0 / cam_sz.y;
        let l0 = dot(textureSampleLevel(cam_tex, cam_smp, cuv, 0.0).rgb, vec3<f32>(0.333));
        let lx = dot(textureSampleLevel(cam_tex, cam_smp, cuv + vec2<f32>(tx, 0.0), 0.0).rgb, vec3<f32>(0.333));
        let ly = dot(textureSampleLevel(cam_tex, cam_smp, cuv + vec2<f32>(0.0, ty), 0.0).rgb, vec3<f32>(0.333));
        let edge = abs(l0 - lx) + abs(l0 - ly);
        let contour = smoothstep(0.05, 0.22, edge);
        let inside = step(0.0, cuv.x) * step(cuv.x, 1.0) * step(0.0, cuv.y) * step(cuv.y, 1.0);
        let field = contour * u.cam_strength * inside;

        let animLum = clamp(dot(col, vec3<f32>(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
        col = col * (1.0 + 0.90 * field * (0.30 + 0.70 * flow));
        col = mix(col, col * 1.35 + vec3<f32>(0.10, 0.16, 0.22), field * flow * 0.45);
        col = col + vec3<f32>(0.55, 0.85, 1.0) * field * 0.55
                    * smoothstep(0.06, 0.50, animLum + 0.25 * flow);
        camDbg = vec3<f32>(l0, l0, l0) * inside + vec3<f32>(0.15, 0.0, 0.0) * (1.0 - inside);
    }

    if (u.cam_debug > 0.5) {
        return vec4<f32>(clamp(camDbg, vec3<f32>(0.0), vec3<f32>(1.0)), 1.0);
    }

    return vec4<f32>(clamp(col, vec3<f32>(0.0), vec3<f32>(1.0)), 1.0);
}
