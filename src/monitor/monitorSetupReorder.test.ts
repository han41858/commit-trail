import test from 'node:test';
import assert from 'node:assert/strict';
import { moveMonitorRepository } from './MonitorRepositories';
import { monitorSetupDropIndex } from './monitorSetupReorder';

const rows = Array.from({ length: 3 }, (_, index) => ({
  offsetTop: index * 45,
  offsetHeight: 45,
  getBoundingClientRect() {
    throw new Error('Insertion must not read the animated row bounds');
  },
}));

test('popup sorting reaches either end and reverses without losing repositories', () => {
  const names = ['owner/one', 'owner/two', 'owner/three'];
  const end = monitorSetupDropIndex(rows, 100, 250);
  assert.equal(end, 2);
  const atEnd = moveMonitorRepository(names, names[0], end!);
  assert.deepEqual(atEnd, [names[1], names[2], names[0]]);
  const start = monitorSetupDropIndex(rows, 100, 90);
  assert.equal(start, 0);
  assert.deepEqual(moveMonitorRepository(atEnd, names[0], start!), names);
});

test('the layout boundary stays stable when direction changes', () => {
  for (const [centerY, index] of [
    [144, 0],
    [146, 1],
    [144, 0],
    [146, 1],
  ])
    assert.equal(monitorSetupDropIndex(rows, 100, centerY), index);
});

test('scrolling updates the insertion slot even at a fixed viewport position', () => {
  assert.equal(monitorSetupDropIndex(rows, 100, 122.5), 0);
  assert.equal(monitorSetupDropIndex(rows, 55, 122.5), 1);
  assert.equal(monitorSetupDropIndex(rows, 10, 122.5), 2);
  assert.equal(monitorSetupDropIndex([], 10, 122.5), undefined);
});
