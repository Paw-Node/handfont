import { FontMaker } from '@/components/font-maker';

export default function Home() {
  return (
    <div className="flex flex-1 justify-center bg-zinc-50 font-sans dark:bg-black">
      <main className="w-full max-w-2xl px-6 py-16 sm:py-24">
        <header className="mb-12 flex flex-col gap-3">
          <h1 className="text-4xl font-semibold tracking-tight">handfont</h1>
          <p className="text-lg text-zinc-600 dark:text-zinc-400">
            Turn your handwriting into a real font. Print a sheet, fill in the boxes, scan it
            back, and download a TrueType file you can install anywhere.
          </p>
        </header>

        <FontMaker />

        <footer className="mt-16 border-t border-zinc-200 pt-6 text-sm text-zinc-500 dark:border-zinc-800">
          Your scans are processed in memory and never stored.
        </footer>
      </main>
    </div>
  );
}
