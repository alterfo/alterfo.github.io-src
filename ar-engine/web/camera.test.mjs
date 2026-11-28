import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDriveSmoother } from './camera.js';

const close = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

test('dead zone swallows a motionless frame', () => {
    const s = createDriveSmoother({ dead: 0.06 });
    const v = s.step({ live: true, move: 0.04, lean: 0.03, press: 0.02, x: 0, y: 0 }, 0.05);
    assert.equal(v.move, 0);
    assert.equal(v.lean, 0);
    assert.equal(v.press, 0);
});

test('a gesture is rescale to the full 0..1 range', () => {
    const s = createDriveSmoother({ dead: 0.06 });
    let v = s.step({ live: true, move: 1, lean: 1, press: 1, x: 1, y: -1 }, 1);
    assert.ok(close(v.move, 1));
    assert.ok(close(v.lean, 1));
    assert.ok(close(v.press, 1));
    assert.ok(close(v.x, 1));
    assert.ok(close(v.y, -1));
});

test('first step snaps, later steps ease toward the target', () => {
    const s = createDriveSmoother({ tau: 0.12, dead: 0 });
    s.step({ live: true, move: 0, lean: 0, press: 0, x: 0, y: 0 }, 0.016);
    const mid = s.step({ live: true, move: 1, lean: -1, press: 1, x: 0, y: 0 }, 0.12);
    assert.ok(mid.move > 0.3 && mid.move < 0.7, `move ${mid.move}`);
    assert.ok(mid.lean < -0.3 && mid.lean > -0.7, `lean ${mid.lean}`);
    const end = s.step({ live: true, move: 1, lean: -1, press: 1, x: 0, y: 0 }, 10);
    assert.ok(close(end.move, 1, 1e-4));
    assert.ok(close(end.lean, -1, 1e-4));
});

test('values never leave their ranges', () => {
    const s = createDriveSmoother({ dead: 0 });
    const v = s.step({ live: true, move: 5, lean: -5, press: 5, x: 9, y: -9 }, 1);
    assert.equal(v.move, 1);
    assert.equal(v.lean, -1);
    assert.equal(v.press, 1);
    assert.equal(v.x, 1);
    assert.equal(v.y, -1);
});
