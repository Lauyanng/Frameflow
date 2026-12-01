import test from 'node:test';
import assert from 'node:assert/strict';
import { velocityGain, scrubMode, snapToStep } from '../src/ui/components/sliderScrub.js';

test('velocityGain：慢速降低灵敏度，快速提高灵敏度，Shift 进一步精细降敏', () => {
  const slow = velocityGain(15, false);
  const medium = velocityGain(320, false);
  const fast = velocityGain(900, false);
  assert.ok(slow < 0.3, `expected slow < 0.3, got ${slow}`);
  assert.ok(Math.abs(medium - 1.0) < 1e-6, `expected medium === 1.0, got ${medium}`);
  assert.ok(fast >= 1.9, `expected fast >= 1.9, got ${fast}`);

  const shiftFine = velocityGain(320, true);
  assert.ok(shiftFine <= 0.3, `expected Shift fine <= 0.3, got ${shiftFine}`);
  assert.equal(scrubMode(slow, false), 'fine');
  assert.equal(scrubMode(medium, false), 'normal');
  assert.equal(scrubMode(fast, false), 'fast');
  assert.equal(scrubMode(fast, true), 'fine');
});

test('snapToStep：按步长对齐并夹紧到范围边界', () => {
  assert.equal(snapToStep(1.234, 0, 3, 0.05), 1.25);
  assert.equal(snapToStep(-5, 0, 100, 1), 0);
  assert.equal(snapToStep(150, 0, 100, 1), 100);
  assert.equal(snapToStep(0.503, 0, 1, 0.005), 0.505);
});
