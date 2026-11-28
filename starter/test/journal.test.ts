import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { EventJournal } from '../src/journal.ts';
import type { DomainEvent } from '../src/contracts.ts';

test('replay is ordered, exclusive of its cursor, and subscribers see committed snapshots', t => {
  const journal = new EventJournal();
  t.after(() => journal.close());
  const start = journal.cursor(), received: DomainEvent[] = [];
  const unsubscribe = journal.subscribe(event => {
    received.push(event);
    assert.equal(journal.loadSnapshot<{ revision: number }>()?.revision, (event.payload as { revision: number }).revision);
  });
  const first = journal.commit('work.changed', { revision: 1 }, { revision: 1 }, 'a');
  const second = journal.commit('work.changed', { revision: 2 }, { revision: 2 }, 'b');
  const third = journal.commit('settings.changed', { revision: 3 }, { revision: 3 });
  assert.deepEqual(received.map(event => event.cursor), [first.cursor, second.cursor, third.cursor]);
  const all = journal.replay(start);
  assert.equal(all.kind, 'replay');
  if (all.kind === 'replay') assert.deepEqual(all.events.map(event => event.cursor), [first.cursor, second.cursor, third.cursor]);
  const afterFirst = journal.replay(first.cursor);
  assert.equal(afterFirst.kind, 'replay');
  if (afterFirst.kind === 'replay') assert.deepEqual(afterFirst.events.map(event => event.cursor), [second.cursor, third.cursor]);
  assert.deepEqual(journal.replay(third.cursor), { kind: 'replay', events: [] });
  unsubscribe();
  journal.commit('settings.changed', { revision: 4 }, { revision: 4 });
  assert.equal(received.length, 3);
});

test('retention gaps require resync while the exact retained boundary can replay', t => {
  const journal = new EventJournal(':memory:', 2);
  t.after(() => journal.close());
  const start = journal.cursor();
  const first = journal.commit('one', {}, { revision: 1 });
  const second = journal.commit('two', {}, { revision: 2 });
  const third = journal.commit('three', {}, { revision: 3 });
  assert.deepEqual(journal.replay(start), { kind: 'resync', reason: 'cursor-unavailable', cursor: third.cursor });
  const boundary = journal.replay(first.cursor);
  assert.equal(boundary.kind, 'replay');
  if (boundary.kind === 'replay') assert.deepEqual(boundary.events.map(event => event.cursor), [second.cursor, third.cursor]);
  assert.deepEqual(journal.recent().map(event => event.cursor), [third.cursor, second.cursor]);
});

test('malformed, foreign, future and unsafe integer cursors request resync', t => {
  const journal = new EventJournal();
  t.after(() => journal.close());
  journal.commit('one', {}, {});
  for (const cursor of ['not-a-cursor', '00000000-0000-0000-0000-000000000000:0', `${journal.epoch}:2`, `${journal.epoch}:9007199254740993`]) {
    const result = journal.replay(cursor);
    assert.equal(result.kind, 'resync', cursor);
    if (result.kind === 'resync') assert.equal(result.cursor, journal.cursor());
  }
});

test('a disk restart preserves the snapshot, journal epoch, cursor and replay history', async t => {
  const temporary = await mkdtemp(path.join(os.tmpdir(), 'canopy-journal-test-'));
  let journal: EventJournal | undefined;
  t.after(async () => { journal?.close(); await rm(temporary, { recursive: true, force: true }); });
  const filename = path.join(temporary, 'events.sqlite');
  journal = new EventJournal(filename);
  const start = journal.cursor();
  const first = journal.commit('project.imported', { projectId: 'p1' }, { projects: ['p1'] }, 'p1');
  const snapshot = { projects: ['p1'], settings: { showDone: false, depth: 0 } };
  const second = journal.commit('settings.changed', { scope: 'project:p1' }, snapshot, 'p1');
  journal.close();
  journal = new EventJournal(filename);
  assert.equal(journal.cursor(), second.cursor);
  assert.deepEqual(journal.loadSnapshot(), snapshot);
  const replay = journal.replay(start);
  assert.equal(replay.kind, 'replay');
  if (replay.kind === 'replay') assert.deepEqual(replay.events.map(event => event.cursor), [first.cursor, second.cursor]);
});

test('serialization failures roll back event insertion, snapshot changes, cursor and publication', t => {
  const journal = new EventJournal();
  t.after(() => journal.close());
  const received: DomainEvent[] = [];
  journal.subscribe(event => received.push(event));
  const first = journal.commit('good', { revision: 1 }, { revision: 1 });
  assert.throws(() => journal.commit('bad-payload', { invalid: 1n }, { revision: 2 }), TypeError);
  const circular: { self?: unknown } = {};
  circular.self = circular;
  assert.throws(() => journal.commit('bad-snapshot', { revision: 2 }, circular), TypeError);
  assert.equal(journal.cursor(), first.cursor);
  assert.deepEqual(journal.loadSnapshot(), { revision: 1 });
  assert.deepEqual(journal.recent().map(event => event.type), ['good']);
  assert.equal(received.length, 1);
  const second = journal.commit('recovered', { revision: 2 }, { revision: 2 });
  assert.equal(second.cursor, `${journal.epoch}:2`);
  assert.equal(received.length, 2);
});

test('uncloneable payloads and snapshots are rejected before any persistent change', t => {
  const journal = new EventJournal();
  t.after(() => journal.close());
  const received: DomainEvent[] = [];
  journal.subscribe(event => received.push(event));
  const initial = journal.commit('initial', { revision: 1 }, { revision: 1 });
  const isCloneError = (error: unknown) => error instanceof Error && error.name === 'DataCloneError';
  assert.throws(() => journal.commit('bad-payload', { callback() {} }, { revision: 2 }), isCloneError);
  assert.throws(() => journal.commit('bad-snapshot', { revision: 2 }, { callback() {} }), isCloneError);
  assert.equal(journal.cursor(), initial.cursor);
  assert.equal(journal.lastSequence(), 1);
  assert.deepEqual(journal.loadSnapshot(), { revision: 1 });
  assert.deepEqual(journal.recent().map(event => event.type), ['initial']);
  assert.deepEqual(received.map(event => event.cursor), [initial.cursor]);
  assert.equal(journal.publicationErrors, 0);
});

test('a throwing subscriber cannot fail a committed save or block later subscribers', t => {
  const journal = new EventJournal();
  t.after(() => journal.close());
  const received: DomainEvent[] = [];
  journal.subscribe(() => { throw new Error('Subscriber failed'); });
  journal.subscribe(event => received.push(event));
  let committed: DomainEvent | undefined;
  assert.doesNotThrow(() => { committed = journal.commit('saved', { revision: 1 }, { revision: 1 }, 'p1'); });
  assert.ok(committed);
  assert.equal(journal.cursor(), committed.cursor);
  assert.deepEqual(journal.loadSnapshot(), { revision: 1 });
  assert.deepEqual(journal.recent(), [committed]);
  assert.deepEqual(received, [committed]);
  assert.equal(journal.publicationErrors, 1);
});
