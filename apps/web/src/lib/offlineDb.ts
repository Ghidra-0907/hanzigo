import type { HskVersion, LearningProgressRecord, SrsCardState, SyncMutationBatch } from '@hanzigo/shared';

const DB_NAME = 'hanzigo_offline_db';
const DB_VERSION = 1;

export interface StoredOfflinePack {
  packId: string;
  datasetVersion: string;
  downloadedAt: string;
  hskVersion: HskVersion;
  hskLevel: number;
  sections: unknown[];
  lessonsById: Record<string, unknown>;
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB not available'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('packs')) {
        db.createObjectStore('packs', { keyPath: 'packId' });
      }
      if (!db.objectStoreNames.contains('lessons')) {
        db.createObjectStore('lessons', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveOfflinePack(pack: StoredOfflinePack): Promise<void> {
  const db = await openIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(['packs', 'lessons'], 'readwrite');
    tx.objectStore('packs').put(pack);
    const lessonStore = tx.objectStore('lessons');
    for (const [id, payload] of Object.entries(pack.lessonsById)) {
      lessonStore.put({ id, payload });
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function listOfflinePacks(): Promise<StoredOfflinePack[]> {
  try {
    const db = await openIdb();
    const res = await new Promise<StoredOfflinePack[]>((resolve, reject) => {
      const tx = db.transaction('packs', 'readonly');
      const req = tx.objectStore('packs').getAll();
      req.onsuccess = () => resolve((req.result as StoredOfflinePack[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return res;
  } catch {
    return [];
  }
}

export async function getOfflinePack(version: HskVersion, level: number): Promise<StoredOfflinePack | null> {
  try {
    const packId = `pack_hsk${level}_v${version.replace('.', '')}`;
    const db = await openIdb();
    const res = await new Promise<StoredOfflinePack | null>((resolve) => {
      const tx = db.transaction('packs', 'readonly');
      const req = tx.objectStore('packs').get(packId);
      req.onsuccess = () => resolve((req.result as StoredOfflinePack) ?? null);
      req.onerror = () => resolve(null);
    });
    db.close();
    return res;
  } catch {
    return null;
  }
}

export async function getOfflineLesson(lessonId: string): Promise<unknown | null> {
  try {
    const db = await openIdb();
    const res = await new Promise<unknown | null>((resolve) => {
      const tx = db.transaction('lessons', 'readonly');
      const req = tx.objectStore('lessons').get(lessonId);
      req.onsuccess = () => resolve(req.result ? (req.result as { payload: unknown }).payload : null);
      req.onerror = () => resolve(null);
    });
    db.close();
    return res;
  } catch {
    return null;
  }
}

export async function removeOfflinePack(packId: string): Promise<void> {
  const db = await openIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('packs', 'readwrite');
    tx.objectStore('packs').delete(packId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

// Offline Mutation Outbox Queue (persisted in localStorage so synchronous and resilient to tab closes)
const OUTBOX_PROGRESS_KEY = 'hanzigo_outbox_progress';
const OUTBOX_SRS_KEY = 'hanzigo_outbox_srs';

export function enqueueOfflineProgress(record: LearningProgressRecord): void {
  const raw = localStorage.getItem(OUTBOX_PROGRESS_KEY);
  const list: LearningProgressRecord[] = raw ? JSON.parse(raw) : [];
  const filtered = list.filter((x) => x.lessonId !== record.lessonId);
  filtered.push(record);
  localStorage.setItem(OUTBOX_PROGRESS_KEY, JSON.stringify(filtered));
}

export function enqueueOfflineSrs(card: SrsCardState): void {
  const raw = localStorage.getItem(OUTBOX_SRS_KEY);
  const list: SrsCardState[] = raw ? JSON.parse(raw) : [];
  const filtered = list.filter(
    (x) => !(x.targetType === card.targetType && x.targetId === card.targetId)
  );
  filtered.push(card);
  localStorage.setItem(OUTBOX_SRS_KEY, JSON.stringify(filtered));
}

export function getOutboxCount(): number {
  const p = localStorage.getItem(OUTBOX_PROGRESS_KEY);
  const s = localStorage.getItem(OUTBOX_SRS_KEY);
  const pLen = p ? (JSON.parse(p) as unknown[]).length : 0;
  const sLen = s ? (JSON.parse(s) as unknown[]).length : 0;
  return pLen + sLen;
}

export function buildSyncBatch(): SyncMutationBatch {
  const pRaw = localStorage.getItem(OUTBOX_PROGRESS_KEY);
  const sRaw = localStorage.getItem(OUTBOX_SRS_KEY);
  const favRaw = localStorage.getItem('hanzigo_favorites');
  const favIds: string[] = favRaw ? JSON.parse(favRaw) : [];

  return {
    deviceId: 'web-browser-client',
    syncedAt: new Date().toISOString(),
    progressUpdates: pRaw ? JSON.parse(pRaw) : [],
    srsUpdates: sRaw ? JSON.parse(sRaw) : [],
    favoritesAdded: favIds.map((id) => ({ targetType: 'vocabulary', targetId: id })),
    favoritesRemoved: [],
  };
}

export function clearSyncedOutbox(): void {
  localStorage.removeItem(OUTBOX_PROGRESS_KEY);
  localStorage.removeItem(OUTBOX_SRS_KEY);
}
