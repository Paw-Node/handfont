import { sanitizeFamilyName } from '@/lib/font';
import { PAGE_COUNT } from '@/lib/layout';
import { ScanError, processScans, type PageInput } from '@/lib/pipeline';

export const maxDuration = 60;

const MAX_BYTES = 25 * 1024 * 1024;

function fail(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail('That upload could not be read. Try again.', 400);
  }

  const familyName = sanitizeFamilyName(String(form.get('name') ?? ''));
  const pages: PageInput[] = [];

  for (let page = 0; page < PAGE_COUNT; page += 1) {
    const entry = form.get(`page-${page}`);
    if (!(entry instanceof File) || entry.size === 0) continue;

    if (entry.size > MAX_BYTES) {
      return fail(`Sheet ${page + 1} is larger than 25 MB. Try a smaller photo.`, 413);
    }
    if (entry.type && !entry.type.startsWith('image/')) {
      return fail(`Sheet ${page + 1} is not an image.`, 415);
    }

    pages.push({ page, buffer: Buffer.from(await entry.arrayBuffer()) });
  }

  if (pages.length === 0) {
    return fail('Attach at least one photo or scan of a filled-in sheet.', 400);
  }

  try {
    const result = await processScans(familyName, pages);

    return Response.json({
      familyName,
      glyphCount: result.glyphCount,
      warnings: result.warnings,
      pages: result.pages,
      font: Buffer.from(result.ttf).toString('base64'),
    });
  } catch (error) {
    if (error instanceof ScanError) return fail(error.message, 422);
    console.error('handfont: processing failed', error);
    return fail('Something went wrong while building the font.', 500);
  }
}
