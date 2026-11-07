import { buildTemplatePdf } from '@/lib/template';

export async function GET() {
  const pdf = await buildTemplatePdf();
  const body = pdf.buffer.slice(pdf.byteOffset, pdf.byteOffset + pdf.byteLength) as ArrayBuffer;

  return new Response(body, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="handfont-template.pdf"',
      'Content-Length': String(pdf.byteLength),
    },
  });
}
