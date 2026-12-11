import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '../dist');

describe('Phase 6 — Production Web Bundle & Built Branding Asset Integrity', () => {
  it('verifies built dist/ contains index.html, sw.js, manifest, and unbroken brand logo/icon paths', () => {
    assert.equal(fs.existsSync(path.join(distDir, 'index.html')), true, 'Missing dist/index.html');
    assert.equal(fs.existsSync(path.join(distDir, 'sw.js')), true, 'Missing dist/sw.js');
    assert.equal(
      fs.existsSync(path.join(distDir, 'manifest.webmanifest')),
      true,
      'Missing dist/manifest.webmanifest'
    );
    assert.equal(
      fs.existsSync(path.join(distDir, 'branding/hanzigo-logo-full-512.png')),
      true,
      'Missing built full logo in dist/branding/'
    );
    assert.equal(
      fs.existsSync(path.join(distDir, 'branding/icon-512.png')),
      true,
      'Missing built app icon in dist/branding/'
    );
  });
});
