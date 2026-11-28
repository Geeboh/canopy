import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { invariant, type DomainEvent } from './contracts.ts';

export class EventJournal {
  db: DatabaseSync;
  epoch: string;
  retention: number;
  bus = new EventEmitter<{ event: [DomainEvent] }>();
  publicationErrors = 0;
  constructor(filename = ':memory:', retention = 1000) {
    invariant(Number.isInteger(retention) && retention >= 1, 'invalid_retention', 'Event retention must be positive.');
    this.retention = retention;
    this.db = new DatabaseSync(filename);
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY AUTOINCREMENT, body TEXT NOT NULL);');
    const epoch = this.db.prepare('SELECT value FROM metadata WHERE key = ?').get('epoch') as { value: string } | undefined;
    this.epoch = epoch?.value ?? randomUUID();
    if (!epoch) this.db.prepare('INSERT INTO metadata(key,value) VALUES(?,?)').run('epoch', this.epoch);
    this.bus.setMaxListeners(100);
  }
  lastSequence(): number {
    const value = this.db.prepare('SELECT seq FROM sqlite_sequence WHERE name = ?').get('events') as { seq: number } | undefined;
    return Number(value?.seq ?? 0);
  }
  cursor(): string { return `${this.epoch}:${this.lastSequence()}`; }
  loadSnapshot<T>(): T | undefined {
    const row = this.db.prepare('SELECT value FROM metadata WHERE key = ?').get('snapshot') as { value: string } | undefined;
    return row ? JSON.parse(row.value) : undefined;
  }
  commit(type: string, payload: unknown, snapshot: unknown, projectId?: string): DomainEvent {
    const event: DomainEvent = JSON.parse(JSON.stringify(structuredClone({ schemaVersion: 1, cursor: '', type, occurredAt: new Date().toISOString(), payload })));
    if (projectId) event.projectId = projectId;
    const snapshotJson = JSON.stringify(structuredClone(snapshot));
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const inserted = this.db.prepare('INSERT INTO events(body) VALUES(?)').run('{}');
      const seq = Number(inserted.lastInsertRowid);
      event.cursor = `${this.epoch}:${seq}`;
      this.db.prepare('UPDATE events SET body = ? WHERE seq = ?').run(JSON.stringify(event), seq);
      this.db.prepare('INSERT INTO metadata(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run('snapshot', snapshotJson);
      this.db.prepare('DELETE FROM events WHERE seq <= ?').run(seq - this.retention);
      this.db.exec('COMMIT');
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
    // A broken subscriber cannot turn a committed transaction into an apparent failure.
    for (const listener of this.bus.listeners('event')) {
      try { listener(structuredClone(event)); } catch { this.publicationErrors++; }
    }
    return event;
  }
  replay(cursor: string): { kind: 'replay'; events: DomainEvent[] } | { kind: 'resync'; reason: string; cursor: string } {
    const match = /^([0-9a-f-]+):(\d+)$/.exec(cursor);
    if (!match || match[1] !== this.epoch) return { kind: 'resync', reason: 'unknown-journal', cursor: this.cursor() };
    const after = Number(match[2]);
    const newest = this.lastSequence();
    const row = this.db.prepare('SELECT MIN(seq) AS oldest FROM events').get() as { oldest: number | null };
    if (!Number.isSafeInteger(after) || after > newest || (row.oldest !== null && after < Number(row.oldest) - 1)) return { kind: 'resync', reason: 'cursor-unavailable', cursor: this.cursor() };
    const rows = this.db.prepare('SELECT body FROM events WHERE seq > ? ORDER BY seq').all(after) as { body: string }[];
    return { kind: 'replay', events: rows.map(row => JSON.parse(row.body)) };
  }
  subscribe(listener: (event: DomainEvent) => void) { this.bus.on('event', listener); return () => this.bus.off('event', listener); }
  recent(limit = 50): DomainEvent[] { return (this.db.prepare('SELECT body FROM events ORDER BY seq DESC LIMIT ?').all(limit) as { body: string }[]).map(row => JSON.parse(row.body)); }
  close() { this.bus.removeAllListeners(); this.db.close(); }
}
