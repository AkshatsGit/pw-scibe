import Dexie, { type Table } from 'dexie';
import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getFirestore, collection, addDoc, getDocs } from 'firebase/firestore';
import { TrainingSample } from '@/types/scribe';

class PWScribeDB extends Dexie {
  samples!: Table<TrainingSample, number>;

  constructor() {
    super('pw_scribe_distillation_db');
    this.version(1).stores({
      samples: '++id, createdAt, presetOrFileName, syncedToFirebase',
    });
  }
}

export const localDb = new PWScribeDB();

export async function saveTrainingSample(
  sample: Omit<TrainingSample, 'id'>,
  syncToFirebase = false,
  firebaseConfigJson?: string
): Promise<number> {
  const id = await localDb.samples.add({ ...sample, syncedToFirebase: false });

  // Persist lightweight sample back to project JSON file (data/student-dataset.json)
  try {
    await fetch('/api/dataset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sample }),
    });
  } catch {
    // Non-blocking if offline
  }

  if (syncToFirebase) {
    try {
      const ok = await pushSampleToFirebase(sample, firebaseConfigJson);
      if (ok) {
        await localDb.samples.update(id, { syncedToFirebase: true });
      }
    } catch {
      // Keep local sample safe even if Firebase config is absent or offline
    }
  }

  return id;
}

export async function getAllTrainingSamples(): Promise<TrainingSample[]> {
  const local = await localDb.samples.orderBy('createdAt').toArray();
  try {
    const res = await fetch('/api/dataset');
    if (res.ok) {
      const data = await res.json();
      const diskSamples: TrainingSample[] = Array.isArray(data.samples) ? data.samples : [];
      if (diskSamples.length > local.length) {
        return diskSamples;
      }
    }
  } catch {
    // Fall back to IndexedDB
  }
  return local;
}

export async function clearTrainingSamples(): Promise<void> {
  await localDb.samples.clear();
}

function getFirebaseApp(configJson?: string): FirebaseApp | null {
  try {
    if (getApps().length > 0) return getApps()[0];

    let config: Record<string, string> | null = null;
    if (configJson) {
      config = JSON.parse(configJson);
    } else if (process.env.NEXT_PUBLIC_FIREBASE_API_KEY) {
      config = {
        apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
        authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? '',
        projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? '',
        storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? '',
        appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? '',
      };
    }

    if (!config || !config.apiKey || !config.projectId) return null;
    return initializeApp(config);
  } catch {
    return null;
  }
}

export async function pushSampleToFirebase(
  sample: Omit<TrainingSample, 'id'>,
  configJson?: string
): Promise<boolean> {
  const app = getFirebaseApp(configJson);
  if (!app) return false;
  const db = getFirestore(app);
  await addDoc(collection(db, 'pw_scribe_training_samples'), {
    ...sample,
    planJson: JSON.stringify(sample.plan),
    syncedAt: Date.now(),
  });
  return true;
}

export async function pullSamplesFromFirebase(configJson?: string): Promise<number> {
  const app = getFirebaseApp(configJson);
  if (!app) return 0;
  const db = getFirestore(app);
  const snap = await getDocs(collection(db, 'pw_scribe_training_samples'));
  let imported = 0;
  for (const doc of snap.docs) {
    const data = doc.data();
    if (data.planJson) {
      await localDb.samples.add({
        createdAt: data.createdAt || Date.now(),
        presetOrFileName: data.presetOrFileName || 'firebase-import',
        durationSec: data.durationSec || 15,
        gridOccupancy: data.gridOccupancy || [],
        audioEnergyBins: data.audioEnergyBins || [],
        plan: JSON.parse(data.planJson),
        syncedToFirebase: true,
      });
      imported++;
    }
  }
  return imported;
}

