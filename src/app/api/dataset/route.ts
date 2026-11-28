import { NextRequest, NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import path from 'path';
import { TrainingSample } from '@/types/scribe';

const DATA_DIR = path.join(process.cwd(), 'data');
const DATASET_FILE = path.join(DATA_DIR, 'student-dataset.json');

async function readDataset(): Promise<TrainingSample[]> {
  try {
    const raw = await fs.readFile(DATASET_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeDataset(samples: TrainingSample[]): Promise<string> {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(DATASET_FILE, JSON.stringify(samples, null, 2), 'utf-8');
    return 'data/student-dataset.json';
  } catch {
    // Vercel serverless filesystem is read-only; fall back to /tmp without failing
    const tmpFile = path.join('/tmp', 'student-dataset.json');
    await fs.writeFile(tmpFile, JSON.stringify(samples, null, 2), 'utf-8');
    return '/tmp/student-dataset.json';
  }
}

export async function GET() {
  try {
    const samples = await readDataset();
    return NextResponse.json({ samples, filePath: 'data/student-dataset.json' });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to read dataset';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const sample = body.sample as TrainingSample | undefined;
    if (!sample || !sample.plan || !Array.isArray(sample.gridOccupancy)) {
      return NextResponse.json(
        { error: 'Invalid training sample payload.' },
        { status: 400 }
      );
    }

    const existing = await readDataset();
    const compactSample: TrainingSample = {
      id: existing.length + 1,
      createdAt: sample.createdAt || Date.now(),
      presetOrFileName: sample.presetOrFileName || 'project',
      durationSec: sample.durationSec || 15,
      gridOccupancy: sample.gridOccupancy.slice(0, 144),
      audioEnergyBins: sample.audioEnergyBins.slice(0, 32),
      plan: sample.plan,
    };

    const updated = [...existing, compactSample];
    const savedPath = await writeDataset(updated);

    return NextResponse.json({
      count: updated.length,
      filePath: savedPath,
      sample: compactSample,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to write dataset';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

