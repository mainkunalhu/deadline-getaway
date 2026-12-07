import assert from 'node:assert/strict';
import test from 'node:test';
import { DAY_LENGTH, START_HOUR, readTimeOverride, timeAt } from '../src/game/day-night';

test('time overrides accept hours and a valid 24-hour clock', () => {
  for (const [input, expected] of [
    ['0', 0], ['00', 0], ['7', 7], ['23', 23],
    ['00:00', 0], ['07:05', 7 + 5 / 60], ['17:30', 17.5], ['23:59', 23 + 59 / 60],
  ] as const) {
    assert.equal(readTimeOverride(input), expected, input);
  }
});

test('invalid time overrides fall back to the normal cycle', () => {
  for (const input of [null, '', '24', '24:00', '12:60', '-1', '7:5', '07:005', '12.5', 'noon', '12:00pm', ' 12:00 ']) {
    assert.equal(readTimeOverride(input), null, String(input));
  }
});

test('the 300-second cycle wraps back to the same time and lighting', () => {
  assert.equal(DAY_LENGTH, 300);
  const initial = timeAt(0);
  assert.equal(initial.hours, START_HOUR);
  assert.deepEqual(timeAt(300), initial);
  assert.deepEqual(timeAt(600), initial);
  const midnight = timeAt((24 - START_HOUR) / 24 * DAY_LENGTH);
  assert.equal(midnight.clock, '00:00');
  assert.equal(midnight.phase, 'NIGHT');
  assert.equal(midnight.daylight, 0);
});

test('dawn, day, dusk and night have distinct phases and smooth daylight', () => {
  const dawn = timeAt(0, 6.5);
  const day = timeAt(0, 12);
  const dusk = timeAt(0, 19.5);
  const night = timeAt(0, 0);
  assert.deepEqual([dawn.phase, day.phase, dusk.phase, night.phase], ['DAWN', 'DAY', 'DUSK', 'NIGHT']);
  assert.equal(dawn.daylight, 0.5);
  assert.equal(day.daylight, 1);
  assert.equal(dusk.daylight, 0.5);
  assert.equal(night.daylight, 0);
  assert.equal(timeAt(0, 5).phase, 'DAWN');
  assert.equal(timeAt(0, 8).phase, 'DAY');
  assert.equal(timeAt(0, 18).phase, 'DUSK');
  assert.equal(timeAt(0, 21).phase, 'NIGHT');
  for (const hour of [0, 4, 5, 6, 7, 8, 12, 17, 18, 19, 20, 21, 23.99]) {
    const { daylight } = timeAt(0, hour);
    assert.ok(daylight >= 0 && daylight <= 1, `daylight at ${hour}:00`);
  }
});

test('an explicit time stays fixed and keeps exact clock minutes including midnight', () => {
  for (const clock of ['00:00', '07:05', '12:00', '20:41', '23:59']) {
    const override = readTimeOverride(clock);
    const initial = timeAt(0, override);
    assert.equal(initial.clock, clock);
    assert.deepEqual(timeAt(987.5, override), initial);
  }
});
