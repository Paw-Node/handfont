'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { withBasePath } from '@/lib/base-path';
import { PAGE_COUNT } from '@/lib/layout';

interface PageReport {
  page: number;
  detected: boolean;
  glyphs: number;
}

interface ProcessResponse {
  familyName: string;
  glyphCount: number;
  warnings: string[];
  pages: PageReport[];
  font: string;
}

type Status = 'idle' | 'working' | 'done';

const SAMPLE_TEXT = 'The quick brown fox jumps over the lazy dog (1234567890).';

function downloadName(familyName: string): string {
  const slug = familyName.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${slug || 'handfont'}.ttf`;
}

export function FontMaker() {
  const [familyName, setFamilyName] = useState('My Handwriting');
  const [files, setFiles] = useState<Array<File | null>>(() =>
    Array.from({ length: PAGE_COUNT }, () => null),
  );
  const [dragging, setDragging] = useState<number | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ProcessResponse | null>(null);
  const [previewFamily, setPreviewFamily] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState(SAMPLE_TEXT);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);

  const faceRef = useRef<FontFace | null>(null);
  const urlRef = useRef<string | null>(null);

  useEffect(
    () => () => {
      if (faceRef.current) document.fonts.delete(faceRef.current);
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  const applyFont = useCallback(async (base64: string) => {
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'font/ttf' }));

    if (faceRef.current) document.fonts.delete(faceRef.current);
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);

    const family = `handfont-preview-${Date.now()}`;
    const face = new FontFace(family, `url(${url})`);
    await face.load();
    document.fonts.add(face);

    faceRef.current = face;
    urlRef.current = url;
    setPreviewFamily(family);
    setDownloadUrl(url);
  }, []);

  const setFile = (index: number, file: File | null) => {
    setFiles((current) => current.map((entry, i) => (i === index ? file : entry)));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (status === 'working') return;

    if (files.every((file) => file === null)) {
      setError('Add a photo or scan of at least one filled-in sheet.');
      return;
    }

    setStatus('working');
    setError(null);

    const body = new FormData();
    body.set('name', familyName);
    files.forEach((file, index) => {
      if (file) body.set(`page-${index}`, file);
    });

    try {
      const response = await fetch(withBasePath('/api/process'), { method: 'POST', body });
      const payload = await response.json();

      if (!response.ok) {
        setError(payload.error ?? 'Something went wrong.');
        setStatus('idle');
        return;
      }

      await applyFont(payload.font);
      setResult(payload as ProcessResponse);
      setStatus('done');
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
      setStatus('idle');
    }
  };

  return (
    <div className="flex flex-col gap-12">
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-widest text-zinc-500">
          Step 1 · Print
        </h2>
        <p className="text-zinc-600 dark:text-zinc-400">
          Grab the template and print it at 100% scale — no &ldquo;fit to page&rdquo;, or the
          boxes will not line up.
        </p>
        <a
          href={withBasePath('/api/template')}
          className="inline-flex h-11 w-fit items-center rounded-full bg-zinc-900 px-5 text-sm font-medium text-white transition-colors hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
        >
          Download the template
        </a>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-widest text-zinc-500">
          Step 2 · Draw
        </h2>
        <p className="text-zinc-600 dark:text-zinc-400">
          Fill in one character per box with a dark pen. Keep every stroke inside its box, and
          rest each letter on the solid blue baseline so your font lines up. Letters like{' '}
          <span className="font-medium text-zinc-900 dark:text-zinc-100">g</span> and{' '}
          <span className="font-medium text-zinc-900 dark:text-zinc-100">y</span> should hang
          below it. Leave a box empty to skip that character.
        </p>
      </section>

      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        <h2 className="text-sm font-semibold uppercase tracking-widest text-zinc-500">
          Step 3 · Scan
        </h2>

        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium">Font name</span>
          <input
            value={familyName}
            onChange={(event) => setFamilyName(event.target.value)}
            maxLength={48}
            className="h-11 rounded-lg border border-zinc-300 bg-white px-3 outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-100"
          />
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          {files.map((file, index) => (
            <label
              key={index}
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(index);
              }}
              onDragLeave={() => setDragging(null)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(null);
                const dropped = event.dataTransfer.files[0];
                if (dropped) setFile(index, dropped);
              }}
              className={`flex cursor-pointer flex-col gap-1 rounded-lg border border-dashed p-4 transition-colors ${
                dragging === index
                  ? 'border-zinc-900 bg-zinc-100 dark:border-zinc-100 dark:bg-zinc-800'
                  : 'border-zinc-300 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900'
              }`}
            >
              <span className="text-sm font-medium">Sheet {index + 1}</span>
              <span className="truncate text-sm text-zinc-500">
                {file ? file.name : 'Drop an image or click to choose'}
              </span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(event) => setFile(index, event.target.files?.[0] ?? null)}
              />
            </label>
          ))}
        </div>

        <button
          type="submit"
          disabled={status === 'working'}
          className="inline-flex h-11 w-fit items-center rounded-full bg-zinc-900 px-6 text-sm font-medium text-white transition-colors hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
        >
          {status === 'working' ? 'Building your font…' : 'Create my font'}
        </button>

        {error && (
          <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
            {error}
          </p>
        )}
      </form>

      {status === 'done' && result && (
        <section className="flex flex-col gap-4 border-t border-zinc-200 pt-10 dark:border-zinc-800">
          <h2 className="text-sm font-semibold uppercase tracking-widest text-zinc-500">
            Your font
          </h2>
          <p className="text-zinc-600 dark:text-zinc-400">
            Traced {result.glyphCount} characters.
          </p>

          {result.warnings.length > 0 && (
            <ul className="flex flex-col gap-1 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200">
              {result.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          )}

          <textarea
            value={previewText}
            onChange={(event) => setPreviewText(event.target.value)}
            rows={3}
            style={previewFamily ? { fontFamily: `"${previewFamily}"` } : undefined}
            className="w-full resize-y rounded-lg border border-zinc-300 bg-white p-4 text-3xl leading-snug outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-100"
          />

          {downloadUrl && (
            <a
              href={downloadUrl}
              download={downloadName(result.familyName)}
              className="inline-flex h-11 w-fit items-center rounded-full bg-zinc-900 px-6 text-sm font-medium text-white transition-colors hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
            >
              Download {downloadName(result.familyName)}
            </a>
          )}
        </section>
      )}
    </div>
  );
}
