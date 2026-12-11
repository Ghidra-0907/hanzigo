import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(__dirname, '../public');

describe('Phase 1 — Web Brand Assets & Manifest Integrity', () => {
  it('ensures all required HanziGo brand logos, favicons, and PWA icons exist and are non-empty', () => {
    const requiredFiles = [
      'favicon.ico',
      'manifest.webmanifest',
      'branding/favicon.svg',
      'branding/favicon-32x32.png',
      'branding/apple-touch-icon.png',
      'branding/icon-192.png',
      'branding/icon-512.png',
      'branding/hanzigo-logo-full.png',
      'branding/hanzigo-logo-full-512.png',
      'branding/hanzigo-logo-full.svg',
      'branding/hanzigo-logo-horizontal-light.svg',
      'branding/hanzigo-logo-horizontal-dark.svg',
    ];

    for (const rel of requiredFiles) {
      const fullPath = path.join(publicDir, rel);
      assert.equal(fs.existsSync(fullPath), true, `Missing brand asset: ${rel}`);
      const stat = fs.statSync(fullPath);
      assert.ok(stat.size > 100, `Asset unexpectedly empty: ${rel}`);
    }
  });
});
