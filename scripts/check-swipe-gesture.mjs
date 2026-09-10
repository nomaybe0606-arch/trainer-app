import assert from 'node:assert/strict';
import {
  fullSwipeThreshold,
  lockSwipeAxis,
  resolveSwipeRelease,
} from '../src/lib/swipeGesture.ts';

assert.equal(lockSwipeAxis('pending', -4, 2), 'pending', 'tiny movement stays undecided');
assert.equal(lockSwipeAxis('pending', -18, 5), 'horizontal', 'clear horizontal intent locks swipe');
assert.equal(lockSwipeAxis('pending', -10, 20), 'vertical', 'vertical intent leaves page scrolling');
assert.equal(lockSwipeAxis('vertical', -80, 2), 'vertical', 'vertical lock cannot switch later');
assert.equal(lockSwipeAxis('horizontal', -10, 80), 'horizontal', 'horizontal lock cannot switch later');

const width = 360;
assert.equal(resolveSwipeRelease(-30, width), 'closed', 'short swipe returns closed');
assert.equal(resolveSwipeRelease(-70, width), 'open', 'partial swipe reveals delete action');
assert.equal(resolveSwipeRelease(-fullSwipeThreshold(width), width), 'delete', 'full threshold commits delete');
assert.ok(fullSwipeThreshold(width) > 150, 'full delete requires intentional movement');

console.log('Swipe gesture checks passed: 9 assertions (axis lock, partial open, full delete).');
