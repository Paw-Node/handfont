/**
 * Integration check against a running server.
 *
 *   npm run start
 *   npx tsx scripts/verify-http.ts [origin]
 */

import { BASE_PATH } from '../src/lib/base-path';
import { distort, renderAllPages } from './synthetic';

const ORIGIN = process.argv[2] ?? 'http://localhost:3000';
const BASE = `${ORIGIN}${BASE_PATH}`;

interface Check {
  label: string;
  passed: boolean;
  detail: string;
}

const checks: Check[] = [];

function check(label: string, passed: boolean, detail = ''): void {
  checks.push({ label, passed, detail });
}

function tableTags(font: Uint8Array): string[] {
  const view = new DataView(font.buffer, font.byteOffset, font.byteLength);
  const count = view.getUint16(4);
  const tags: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const offset = 12 + i * 16;
    tags.push(String.fromCharCode(...font.subarray(offset, offset + 4)));
  }
  return tags;
}

async function checkRoot(): Promise<void> {
  const response = await fetch(`${ORIGIN}/`);

  check(
    'root leads to the app',
    response.redirected && response.status === 200 && new URL(response.url).pathname === BASE_PATH,
    `${response.status} ${response.url}`,
  );
}

async function checkTemplate(): Promise<void> {
  const response = await fetch(`${BASE}/api/template`);
  const body = new Uint8Array(await response.arrayBuffer());
  const magic = String.fromCharCode(...body.subarray(0, 4));

  check('template responds 200', response.status === 200, String(response.status));
  check(
    'template is a PDF',
    magic === '%PDF' && response.headers.get('content-type') === 'application/pdf',
    `${magic}, ${body.byteLength} bytes`,
  );
  check(
    'template downloads as a file',
    (response.headers.get('content-disposition') ?? '').includes('attachment'),
    response.headers.get('content-disposition') ?? 'missing',
  );
}

async function checkProcess(label: string, sheets: Buffer[], minGlyphs: number): Promise<void> {
  const form = new FormData();
  form.set('name', 'HTTP Hand');
  sheets.forEach((sheet, index) => {
    form.set(
      `page-${index}`,
      new Blob([new Uint8Array(sheet)], { type: 'image/png' }),
      `sheet-${index}.png`,
    );
  });

  const started = Date.now();
  const response = await fetch(`${BASE}/api/process`, { method: 'POST', body: form });
  const payload = await response.json();
  const elapsed = Date.now() - started;

  if (response.status !== 200) {
    check(`${label}: responds 200`, false, `${response.status} ${payload.error ?? ''}`);
    return;
  }

  check(`${label}: responds 200`, true, `${elapsed}ms`);
  check(
    `${label}: traced the whole sheet set`,
    payload.glyphCount >= minGlyphs,
    `${payload.glyphCount} glyphs`,
  );
  check(`${label}: keeps the font name`, payload.familyName === 'HTTP Hand', payload.familyName);

  const font = Uint8Array.from(Buffer.from(payload.font, 'base64'));
  const version = new DataView(font.buffer, font.byteOffset, font.byteLength).getUint32(0);
  const tags = tableTags(font);

  check(`${label}: is a TrueType font`, version === 0x00010000, `0x${version.toString(16)}`);
  check(
    `${label}: has outline tables`,
    tags.includes('glyf') && tags.includes('loca') && tags.includes('cmap'),
    tags.join(' '),
  );
}

async function checkRejections(): Promise<void> {
  const empty = new FormData();
  empty.set('name', 'Nothing');
  const noFiles = await fetch(`${BASE}/api/process`, { method: 'POST', body: empty });
  check('rejects an upload with no sheets', noFiles.status === 400, String(noFiles.status));

  const wrongType = new FormData();
  wrongType.set('name', 'Bad');
  wrongType.set('page-0', new Blob(['not an image'], { type: 'text/plain' }), 'notes.txt');
  const badType = await fetch(`${BASE}/api/process`, { method: 'POST', body: wrongType });
  check('rejects a non-image sheet', badType.status === 415, String(badType.status));

  const noise = new FormData();
  noise.set('name', 'Noise');
  noise.set(
    'page-0',
    new Blob([new Uint8Array(64 * 64).fill(255)], { type: 'image/png' }),
    'blank.png',
  );
  const unreadable = await fetch(`${BASE}/api/process`, { method: 'POST', body: noise });
  check(
    'rejects an unreadable scan',
    unreadable.status >= 400 && unreadable.status < 500,
    String(unreadable.status),
  );
}

async function main(): Promise<void> {
  console.log(`testing ${BASE}`);

  await checkRoot();
  await checkTemplate();

  const flat = await renderAllPages();
  await checkProcess('flat scan', flat, 68);

  const skewed: Buffer[] = [];
  for (const sheet of flat) skewed.push(await distort(sheet));
  await checkProcess('skewed photo', skewed, 68);

  await checkProcess('single sheet', [flat[0]], 34);

  await checkRejections();

  console.log('');
  let failures = 0;
  for (const result of checks) {
    if (!result.passed) failures += 1;
    console.log(`${result.passed ? 'pass' : 'FAIL'}  ${result.label}  ${result.detail}`);
  }

  console.log(`\n${checks.length - failures}/${checks.length} checks passed`);
  if (failures > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
