// camera.js — webcam capture uploaded directly to a GPU texture.
// Exports: initCamera(device), startCamera(), stopCamera(), cameraActive(),
//          uploadCamera(), cameraView()

const CAM_W = 640;
const CAM_H = 480;
const GRID_W = 32;
const GRID_H = 24;

let _device = null;
let _queue = null;
let _tex = null;
let _view = null;
let _video = null;
let _on = false;
let _gridCanvas = null;
let _gridCtx = null;
let _prevGrid = null;
let _motion = 0;
let _area = 0;
let _areaFast = 0;
let _areaSlow = 0;
let _approach = 0;
let _motionPeak = 0.05;   // rolling peak, so a gesture always fills the 0..1 range
let _apprPeak = 0.05;
const _motionHist = [0, 0, 0];
const _touch = { x: 0.5, y: 0.5, press: 0, stamp: 0, hold: 0 };

export async function initCamera(device) {
    if (_tex) return _view;
    _device = device;
    _queue = device.queue;
    _tex = device.createTexture({
        label: 'cam_tex',
        size: [CAM_W, CAM_H],
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    _view = _tex.createView();
    return _view;
}

export function cameraView() { return _view; }
export function cameraActive() { return _on; }

export async function startCamera() {
    if (_on) return true;
    try {
        const stream = await navigator.mediaDevices.getUserMedia({
            video: { width: 640, height: 480, frameRate: 30 },
            audio: false,
        });
        _video = document.createElement('video');
        _video.playsInline = true;
        _video.muted = true;
        _video.srcObject = stream;
        await _video.play();
        _on = true;
        return true;
    } catch (e) {
        console.warn('[camera]', e.message);
        return false;
    }
}

export function stopCamera() {
    if (_video && _video.srcObject) {
        _video.srcObject.getTracks().forEach(t => t.stop());
        _video.srcObject = null;
    }
    _on = false;
    _motion = 0;
    _approach = 0;
    _area = 0;
    _areaFast = 0;
    _areaSlow = 0;
    _motionPeak = 0.05;
    _apprPeak = 0.05;
    _prevGrid = null;
    // motionHist drives cameraMotion(): leaving it frozen kept the drive saturated at
    // "max gesture" forever after the camera was switched off.
    _motionHist[0] = 0; _motionHist[1] = 0; _motionHist[2] = 0;
    _touch.x = 0.5; _touch.y = 0.5; _touch.press = 0;
    resetCameraDrive();
}

export function cameraMotion() { return (_motionHist[0] + _motionHist[1] + _motionHist[2]) / 3; }
export function cameraSpeed() { return _motion; }
export function cameraTouch() { return _touch; }
export function cameraApproach() { return _approach; }
/**
 * Motion scaled to a gesture: the raw frame delta is tiny (a hand wave is a few
 * percent of luma), so a fixed multiplier never reaches a visible range.
 */
export function cameraMotionNorm() {
  return Math.min(1, cameraMotion() / Math.max(0.02, _motionPeak * 0.75));
}

/** Approach/retreat with the same auto-gain, sign preserved. */
export function cameraApproachNorm() {
  const v = _approach / Math.max(0.02, _apprPeak * 0.75);
  return Math.max(-1, Math.min(1, v));
}

function _clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
function _clamp11(v) { return v < -1 ? -1 : (v > 1 ? 1 : v); }

/**
 * One camera signal for every consumer. `move`/`lean`/`press` are auto-gained to
 * 0..1, `x`/`y` are the motion centroid in -1..1 (y up). The dead zone keeps a
 * motionless frame from trembling; the EMA keeps a single gesture from snapping.
 * Pure and exported so it is unit-testable without a webcam.
 */
export function createDriveSmoother({ tau = 0.12, dead = 0.06 } = {}) {
  const out = { live: false, move: 0, lean: 0, x: 0, y: 0, press: 0 };
  let primed = false;
  const dz = v => {
    const m = Math.abs(v);
    var s = m <= dead ? 0 : (m - dead) / (1 - dead);
    return (v < 0 ? -1 : 1) * s;
  };
  return {
    value: out,
    step(input, dt) {
      const a = primed ? 1 - Math.exp(-Math.max(0, dt) / tau) : 1;
      primed = true;
      out.live  = !!input.live;
      out.move  = _clamp01(out.move  + (_clamp01(dz(_clamp01(input.move)))   - out.move)  * a);
      out.lean  = _clamp11(out.lean  + (_clamp11(dz(_clamp11(input.lean)))   - out.lean)  * a);
      out.press = _clamp01(out.press + (_clamp01(dz(_clamp01(input.press)))  - out.press) * a);
      out.x     = _clamp11(out.x     + (_clamp11(input.x)                    - out.x)     * a);
      out.y     = _clamp11(out.y     + (_clamp11(input.y)                    - out.y)     * a);
      return out;
    },
  };
}

let _drive = createDriveSmoother();
let _driveStamp = 0;
let _pressPeak = 0.08;

/**
 * Per-frame camera drive, computed once per animation frame and cached: two
 * consumers in the same frame must see the same numbers, and the EMA must not be
 * stepped twice. `window.__camTest` injects a synthetic drive for verification
 * without a webcam.
 */
export function cameraDrive() {
  const test = typeof window !== 'undefined' ? window.__camTest : null;
  if (test) {
    return _drive.step({
      live: true,
      move: test.move ?? 0, lean: test.lean ?? 0, press: test.press ?? 0,
      x: test.x ?? 0, y: test.y ?? 0,
    }, test.dt ?? 0.05);
  }
  const now = performance.now();
  if (now - _driveStamp < 4) return _drive.value;
  const dt = _driveStamp ? Math.min(0.2, (now - _driveStamp) / 1000) : 0;
  _driveStamp = now;
  const pressRaw = _touch.press;
  _pressPeak = Math.max(_pressPeak * 0.995, pressRaw, 0.08);
  return _drive.step({
    live: _on && _prevGrid !== null,
    move: cameraMotionNorm(),
    lean: cameraApproachNorm(),
    press: pressRaw / _pressPeak,
    x: (_touch.x - 0.5) * 2,
    y: -(_touch.y - 0.5) * 2,
  }, dt);
}

export function resetCameraDrive() {
  _drive = createDriveSmoother();
  _driveStamp = 0;
  _pressPeak = 0.08;
}

function _updateMotion() {
    if (!_gridCanvas) {
        _gridCanvas = document.createElement('canvas');
        _gridCanvas.width = GRID_W;
        _gridCanvas.height = GRID_H;
        _gridCtx = _gridCanvas.getContext('2d', { willReadFrequently: true });
    }
    _gridCtx.drawImage(_video, 0, 0, GRID_W, GRID_H);
    const d = _gridCtx.getImageData(0, 0, GRID_W, GRID_H).data;
    const n = GRID_W * GRID_H;
    const cur = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const o = i * 4;
        cur[i] = (d[o] * 0.299 + d[o + 1] * 0.587 + d[o + 2] * 0.114) / 255;
    }
    let diff = 0;
    let changed = 0;
    let wx = 0;
    let wy = 0;
    let wsum = 0;
    if (_prevGrid) {
        for (let i = 0; i < n; i++) {
            const d = Math.abs(cur[i] - _prevGrid[i]);
            diff += d;
            if (d > 0.03) changed++;
            if (d > 0.04) {
                const gx = (i % GRID_W) / (GRID_W - 1);
                const gy = Math.floor(i / GRID_W) / (GRID_H - 1);
                wx += gx * d;
                wy += gy * d;
                wsum += d;
            }
        }
        diff /= n;
        changed /= n;
    }
    _prevGrid = cur;

    if (wsum > 0.001) {
        _touch.x += (wx / wsum - _touch.x) * 0.10;
        _touch.y += (wy / wsum - _touch.y) * 0.10;
    }
    _touch.press += (Math.min(1, wsum * 14) - _touch.press) * 0.12;
    if (_touch.press > 0.16) {
        _touch.stamp = performance.now() / 1000;
        _touch.hold = 0;
    } else {
        _touch.hold += 1 / 60;
    }

    const target = Math.min(1, diff * 8);
    const k = target > _motion ? 0.35 : 0.05;
    _motion += (target - _motion) * k;
    _motionHist[2] = _motionHist[1];
    _motionHist[1] = _motionHist[0];
    _motionHist[0] = _motion;

    // Approach / retreat from the size of the moving region: leaning in makes the
    // silhouette cover more of the frame, leaning back shrinks it. Two EMA windows
    // give a band-limited derivative, far steadier than diffing the raw area.
    _area = changed;
    _areaFast += (changed - _areaFast) * 0.25;
    _areaSlow += (changed - _areaSlow) * 0.06;
    const growth = (_areaFast - _areaSlow) * 14;
    const apprTarget = Math.max(-1, Math.min(1, growth));
    // Symmetric smoothing: both directions must feel the same, otherwise the field
    // keeps drifting after the hand stops.
    _approach += (apprTarget - _approach) * 0.12;

    // Rolling peaks (slow decay) give the auto-gain a reference for "big gesture".
    _motionPeak = Math.max(_motionPeak * 0.998, Math.abs(_motion));
    _apprPeak   = Math.max(_apprPeak * 0.998, Math.abs(_approach));
}

export function uploadCamera() {
    if (!_on || !_video || !_tex || !_queue) return;
    try {
        _queue.copyExternalImageToTexture({ source: _video }, { texture: _tex }, [CAM_W, CAM_H]);
        _updateMotion();
    } catch (e) {
        _on = false;
        console.warn('[camera] upload failed', e.message);
    }
}
