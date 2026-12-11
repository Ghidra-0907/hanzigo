import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MobileOfflineStore } from '../src/storage/mobileOfflineDb.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mobileRoot = path.resolve(__dirname, '..');

describe('Phase 5 — Mobile Android/iOS Config, Assets & Offline Sync Engine', () => {
  it('validates app.json Android & iOS configuration and verifies all referenced brand icons/splashes exist', () => {
    const appJson = JSON.parse(fs.readFileSync(path.join(mobileRoot, 'app.json'), 'utf8'));
    const expo = appJson.expo;
    assert.equal(expo.name, 'HanziGo');
    assert.equal(expo.ios.bundleIdentifier, 'com.hanzigo.app');
    assert.equal(expo.android.package, 'com.hanzigo.app');

    const assetPaths = [
      expo.icon,
      expo.splash.image,
      expo.ios.splash.image,
      expo.ios.splash.dark.image,
      expo.android.adaptiveIcon.foregroundImage,
      expo.android.adaptiveIcon.backgroundImage,
      expo.android.splash.dark.image,
      expo.web.favicon,
      './assets/branding/logo-full.png',
    ];

    for (const rel of assetPaths) {
      const full = path.resolve(mobileRoot, rel);
      assert.equal(fs.existsSync(full), true, `Missing mobile asset: ${rel}`);
      assert.ok(fs.statSync(full).size > 100);
    }
  });

  it('stores offline HSK packs, queues offline mutations, and reconciles server sync without losing progress', async () => {
    const store = new MobileOfflineStore();
    await store.savePack({
      packId: 'pack_hsk1_v30',
      datasetVersion: '2026.12.1',
      downloadedAt: new Date().toISOString(),
      hskVersion: '3.0',
      hskLevel: 1,
      sections: [],
      lessonsById: { les_1: { lesson: { id: 'les_1' } } },
    });

    assert.ok(store.getPack('3.0', 1));
    await store.recordLessonCompletion('les_hsk1_v30_vocab_1', 95, 200);
    await store.recordSrsReview('voc_nihao', 4);
    assert.equal(store.getPendingMutationCount(), 2);

    const batch = store.buildSyncBatch();
    assert.equal(batch.progressUpdates.length, 1);
    assert.equal(batch.srsUpdates.length, 1);

    // Server returns merged snapshot (including a lesson completed on Web)
    await store.applyServerSyncResponse({
      serverProgress: [
        ...batch.progressUpdates,
        {
          lessonId: 'les_hsk1_v30_grammar_1',
          status: 'completed',
          score: 100,
          timeSpentSec: 300,
          completedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
      serverSrs: batch.srsUpdates,
    });

    assert.equal(store.getPendingMutationCount(), 0);
    assert.equal(store.getLessonProgress('les_hsk1_v30_vocab_1')?.score, 95);
    assert.equal(store.getLessonProgress('les_hsk1_v30_grammar_1')?.status, 'completed');
  });
});
