// Valida las guías de la comunidad (guias/*.vicioguia.json) y regenera guias/index.json.
// Uso: npm run guias. Sale con error si alguna guía no tiene licencia libre o no se puede leer.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { importVicioguia } from '../src/guide-share.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'guias');
const FILE = /^[a-z0-9][a-z0-9._-]{0,120}\.vicioguia\.json$/;

export async function buildCommunityIndex(folder = dir) {
  const files = (await fs.readdir(folder)).filter((name) => name.endsWith('.vicioguia.json')).sort();
  const guides = [];
  const errors = [];
  for (const file of files) {
    if (!FILE.test(file)) {
      errors.push(`${file}: el nombre va en minúsculas, sin espacios ni tildes, y termina en .vicioguia.json.`);
      continue;
    }
    try {
      const text = await fs.readFile(path.join(folder, file), 'utf8');
      const guide = importVicioguia(text, { gameKey: 'comunidad' });
      const doc = JSON.parse(text);
      guides.push({
        file,
        title: guide.title,
        game: String(doc.game?.name ?? guide.title),
        names: Array.isArray(doc.game?.names) ? doc.game.names.map(String).slice(0, 10) : [],
        ...(Number.isInteger(doc.game?.steamAppId) ? { steamAppId: doc.game.steamAppId } : {}),
        ...(typeof doc.game?.mameSet === 'string' ? { mameSet: doc.game.mameSet } : {}),
        lang: guide.lang,
        license: guide.source.license,
        sections: guide.sections.length,
        questions: guide.sections.reduce((sum, s) => sum + s.questions.length, 0)
      });
    } catch (error) {
      errors.push(`${file}: ${error.message}`);
    }
  }
  return { index: { version: 1, guides }, errors };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { index, errors } = await buildCommunityIndex();
  await fs.writeFile(path.join(dir, 'index.json'), JSON.stringify(index, null, 2) + '\n');
  console.log(`guias/index.json: ${index.guides.length} guía${index.guides.length === 1 ? '' : 's'}.`);
  if (errors.length) {
    console.error(errors.map((line) => '  ✗ ' + line).join('\n'));
    process.exitCode = 1;
  }
}
