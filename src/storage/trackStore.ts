import type { GeneratedTrack } from "../types/studio";

const DB_NAME = "sonaloop_studio_db";
const DB_VERSION = 1;
const STORE_NAME = "tracks";
const MAX_SAVED_TRACKS = 30;

export interface StoredTrackRecord {
  metadata: Omit<GeneratedTrack, "audioUrl" | "downloadUrl">;
  blob: Blob;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available in this browser."));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "metadata.id" });
        store.createIndex("createdAt", "metadata.createdAt", { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Failed to open IndexedDB."));
  });
}

function sanitizeFilename(name: string, mimeType: string): string {
  const ext = mimeType === "audio/wav" ? "wav" : "mp3";
  const clean = name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 72) || "sonaloop-track";
  return clean.endsWith(`.${ext}`) ? clean : `${clean}.${ext}`;
}

export async function saveTrackToDB(track: GeneratedTrack, blob: Blob): Promise<void> {
  const db = await openDatabase();
  const { audioUrl: _a, downloadUrl: _d, ...rest } = track;
  const record: StoredTrackRecord = {
    metadata: { ...rest, byteLength: blob.size, persisted: true },
    blob,
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Failed to save track locally."));
  });

  // Trim oldest records if library exceeds cap
  await trimOldTracks(db);
  db.close();
}

async function trimOldTracks(db: IDBDatabase): Promise<void> {
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const rows = (req.result as StoredTrackRecord[]) || [];
      if (rows.length <= MAX_SAVED_TRACKS) {
        resolve();
        return;
      }
      rows.sort((a, b) => b.metadata.createdAt - a.metadata.createdAt);
      for (const stale of rows.slice(MAX_SAVED_TRACKS)) {
        store.delete(stale.metadata.id);
      }
      resolve();
    };
    req.onerror = () => resolve();
  });
}

export async function loadTracksFromDB(): Promise<{ tracks: GeneratedTrack[]; blobs: Map<string, Blob> }> {
  try {
    const db = await openDatabase();
    const records = await new Promise<StoredTrackRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredTrackRecord[]) || []);
      req.onerror = () => reject(req.error ?? new Error("Failed to load local tracks."));
    });
    db.close();

    records.sort((a, b) => b.metadata.createdAt - a.metadata.createdAt);
    const blobs = new Map<string, Blob>();
    const tracks: GeneratedTrack[] = records.map((rec) => {
      const url = URL.createObjectURL(rec.blob);
      blobs.set(rec.metadata.id, rec.blob);
      return {
        ...rec.metadata,
        keyRoot: rec.metadata.keyRoot || "D",
        keyScale: rec.metadata.keyScale || "Minor",
        swing: typeof rec.metadata.swing === "number" ? rec.metadata.swing : 40,
        energy: typeof rec.metadata.energy === "number" ? rec.metadata.energy : 45,
        audioUrl: url,
        downloadUrl: url,
        persisted: true,
      };
    });
    return { tracks, blobs };
  } catch {
    return { tracks: [], blobs: new Map() };
  }
}

export async function deleteTrackFromDB(id: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Failed to delete track."));
    });
    db.close();
  } catch {
    // ignore storage errors gracefully
  }
}

export function getTrackDownloadFilename(title: string, mimeType: string): string {
  return sanitizeFilename(title, mimeType);
}
