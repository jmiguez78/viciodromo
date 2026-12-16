import path from 'node:path';
import crypto from 'node:crypto';
import { MAX_IMPORT_BYTES } from './guide-import.mjs';
import { sanitizeSectionTitle } from './guide-sanitize.mjs';

// El navegador entrega base64. Sólo conservamos texto local, nunca el PDF ni sus acciones.
export async function importPdf({ filename, content, title, gameKey, now = Date.now }) {
  const bytes = Buffer.from(content, 'base64');
  if (bytes.length > MAX_IMPORT_BYTES) throw Error('El PDF supera los 4 MB.');
  if (!bytes.subarray(0, 1024).includes('%PDF-')) throw Error('PDF no válido.');
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = getDocument({ data: new Uint8Array(bytes), useSystemFonts: false, verbosity: 0 });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 1000) throw Error('El PDF supera las 1000 páginas.');
    const sections = [];
    let size = 0;
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const text = await page.getTextContent();
      const solution = text.items
        .map((x) => (x.str ?? '') + (x.hasEOL ? '\n' : ' '))
        .join('')
        .trim();
      page.cleanup();
      size += Buffer.byteLength(solution);
      if (size > MAX_IMPORT_BYTES) throw Error('El texto extraído supera los 4 MB.');
      if (solution)
        sections.push({
          id: 's' + String(i).padStart(2, '0'),
          order: sections.length + 1,
          title: 'Página ' + i,
          solution
        });
    }
    if (!sections.length) throw Error('PDF sin texto legible. Si es un escaneo, aplicá OCR antes de importarlo.');
    const base = path.basename(filename);
    return {
      id:
        'file-' +
        crypto
          .createHash('sha256')
          .update(gameKey + ':' + base + ':')
          .update(bytes)
          .digest('hex')
          .slice(0, 20),
      gameKey,
      title: sanitizeSectionTitle(title || base.slice(0, -4), 'PDF'),
      lang: 'personal',
      source: {
        type: 'file',
        filename: base,
        authors: 'Archivo propio',
        license: 'Uso personal',
        retrievedAt: new Date(now()).toISOString().slice(0, 10),
        skipped: pdf.numPages - sections.length
      },
      sections
    };
  } catch (error) {
    if (error.name === 'PasswordException') throw Error('El PDF está protegido con contraseña.');
    throw error;
  } finally {
    await task.destroy();
  }
}
