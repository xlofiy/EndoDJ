/** Tiny promise wrapper around IndexedDB for the EndoDJ library. */

export interface TrackRecord {
  id: string;
  fileName: string;
  title: string;
  artist: string;
  size: number;
  lastModified: number;
  duration: number;
  bpm: number;
  firstBeat: number;
  bpmConfidence: number;
  /** the beat grid was set by hand (grid editor): never moved automatically */
  gridEdited?: boolean;
  /** the grid counts bars from the first sound (fresh analysis, or the one-time re-anchor on load done) */
  anchored?: boolean;
  /** detected key, e.g. "Am" ("" = analysed, no clear key; undefined = not analysed yet) */
  key?: string;
  cuePoint: number;
  hotcues: (number | null)[];
  /** loops saved on the pads */
  savedLoops?: ({ start: number; end: number; beats: number | null } | null)[];
  addedAt: number;
  playCount: number;
  lastPlayed: number;
  /** relative path inside the imported folder, if known */
  path: string;
  /** absolute file path (desktop app only) */
  nativePath?: string;
  /** programme loudness in dB (auto-gain); null = silent; undefined = not measured yet */
  loudness?: number | null;
  /** title / artist were read from the file's tags (or it has none) */
  tagged?: boolean;
}

export interface PlaylistRecord {
  id: string;
  name: string;
  trackIds: string[];
  createdAt: number;
  /** Automix queue: items before this index have been played (kept in the list, shown dimmed) */
  cursor?: number;
}

export interface HistoryRecord {
  id?: number;
  trackId: string;
  title: string;
  artist: string;
  bpm: number;
  playedAt: number;
  sessionId: string;
  deck: number;
}

const DB_NAME = 'endodj';
const DB_VERSION = 1;

/** Resolves once a write transaction has committed (a quota failure only shows up as an abort). */
function committed(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error ?? new DOMException('Transaction aborted', 'AbortError'));
  });
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export class LibraryDB {
  private constructor(private db: IDBDatabase) {}

  static open(): Promise<LibraryDB> {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open(DB_NAME, DB_VERSION);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('tracks')) db.createObjectStore('tracks', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('handles')) db.createObjectStore('handles');
        if (!db.objectStoreNames.contains('playlists')) db.createObjectStore('playlists', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('history')) {
          const h = db.createObjectStore('history', { keyPath: 'id', autoIncrement: true });
          h.createIndex('sessionId', 'sessionId');
        }
      };
      r.onsuccess = () => resolve(new LibraryDB(r.result));
      r.onerror = () => reject(r.error);
    });
  }

  private store(name: string, mode: IDBTransactionMode = 'readonly'): IDBObjectStore {
    return this.db.transaction(name, mode).objectStore(name);
  }

  getAll<T>(store: string): Promise<T[]> {
    return req(this.store(store).getAll() as IDBRequest<T[]>);
  }

  /** All [key, value] pairs of an out-of-line-key store, in one transaction. */
  async entries<T>(store: string): Promise<[IDBValidKey, T][]> {
    const s = this.store(store);
    const [keys, values] = await Promise.all([req(s.getAllKeys()), req(s.getAll() as IDBRequest<T[]>)]);
    return keys.map((k, i) => [k, values[i]]);
  }

  get<T>(store: string, key: IDBValidKey): Promise<T | undefined> {
    return req(this.store(store).get(key) as IDBRequest<T | undefined>);
  }

  /** Run writes in one readwrite transaction; resolves when they are on disk. */
  private async write(store: string, fn: (s: IDBObjectStore) => void): Promise<void> {
    const tx = this.db.transaction(store, 'readwrite');
    fn(tx.objectStore(store));
    return committed(tx);
  }

  put(store: string, value: unknown, key?: IDBValidKey): Promise<void> {
    return this.write(store, (s) => s.put(value, key));
  }

  delete(store: string, key: IDBValidKey): Promise<void> {
    return this.write(store, (s) => s.delete(key));
  }

  async putMany(store: string, values: unknown[]): Promise<void> {
    if (!values.length) return;
    await this.write(store, (s) => {
      for (const v of values) s.put(v);
    });
  }

  add(store: string, value: unknown): Promise<void> {
    return this.write(store, (s) => s.add(value));
  }
}
