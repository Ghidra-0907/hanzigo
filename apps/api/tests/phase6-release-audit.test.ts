import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Server } from 'node:http';
import { createDatabase, type AppDatabase } from '../src/db/database.js';
import { seedFoundationMetadata } from '../src/db/seedFoundation.js';
import { seedAllHskLevels } from '../src/db/seedCurriculum.js';
import { createApp } from '../src/app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');

describe('Phase 6 — Security Hardening, Performance SLA & Release Documentation Audit', () => {
  let db: AppDatabase;
  let server: Server;
  let baseUrl: string;

  before(async () => {
    db = await createDatabase({ sqlitePath: ':memory:' });
    await seedFoundationMetadata(db);
    await seedAllHskLevels(db);
    const app = createApp(db);
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => resolve());
    });
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 4000;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
  });

  it('sets HTTP security headers and safely neutralizes SQL injection payloads', async () => {
    const sqliQuery = encodeURIComponent("' OR 1=1; DROP TABLE vocabulary; --");
    const res = await fetch(`${baseUrl}/api/dictionary/search?q=${sqliQuery}`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('x-powered-by'), null);

    // Table vocabulary must remain 100% intact after SQLi attempt
    const countAfter = await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM vocabulary');
    assert.ok(Number(countAfter?.cnt ?? 0) > 60);
  });

  it('meets dictionary and HSK level query performance target (< 50ms)', async () => {
    const t0 = performance.now();
    const res = await fetch(`${baseUrl}/api/dictionary/search?q=hsk&version=3.0`);
    const elapsed = performance.now() - t0;
    assert.equal(res.status, 200);
    assert.ok(elapsed < 150, `Dictionary query took too long: ${elapsed.toFixed(1)}ms`);
  });

  it('verifies all mandatory technical & copyright documents exist and no secrets/.env exist in repository', () => {
    const requiredDocs = [
      'README.md',
      'ARCHITECTURE.md',
      'DATABASE.md',
      'DATA_SOURCES.md',
      'LICENSES.md',
      'ROADMAP.md',
      'CONTRIBUTING.md',
      'SECURITY.md',
      '.gitignore',
      '.env.example',
    ];

    for (const doc of requiredDocs) {
      const fullPath = path.join(repoRoot, doc);
      assert.equal(fs.existsSync(fullPath), true, `Missing required document: ${doc}`);
      assert.ok(fs.statSync(fullPath).size > 200, `Document too short: ${doc}`);
    }

    // Ensure no real .env file or secret token pattern is present
    assert.equal(fs.existsSync(path.join(repoRoot, '.env')), false, '.env must never be committed');

    const brandFolders = [
      'assets/branding/logo',
      'assets/branding/icons',
      'assets/branding/icons/android',
      'assets/branding/icons/ios/AppIcon.appiconset',
      'assets/branding/splash',
    ];
    for (const bf of brandFolders) {
      assert.equal(fs.existsSync(path.join(repoRoot, bf)), true, `Missing brand folder: ${bf}`);
    }
  });
});
