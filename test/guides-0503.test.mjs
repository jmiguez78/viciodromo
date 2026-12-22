import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGuides } from '../src/guides.mjs';
import { readBody } from '../src/http.mjs';

const game = { key: 'steam:400', name: 'Portal', platform: 'Steam', id: '400' };
const content = ['## Cámara 1\n\nTexto uno', '## Cámara 2\n\nTexto dos'].join('\n\n');

// Una IA de prueba que tarda: deja tiempo para que otros cambios lleguen mientras responde.
function slowAi() {
  const waiting = [];
  return {
    release: () => waiting.splice(0).forEach((resolve) => resolve()),
    pending: () => waiting.length,
    status: async () => ({ configured: true, source: 'guides' }),
    async askJson({ prompt }) {
      await new Promise((resolve) => waiting.push(resolve));
      if (prompt.startsWith('Juego: Portal\n\nTraducí')) return { title: 'Cámara 1', solution: 'Texto traducido' };
      return {
        questions: [{ title: '¿Cómo salgo?', hints: ['Mirá la puerta', 'Usá el portal'], answerQuote: 'Texto uno' }]
      };
    }
  };
}

async function setup(t, ai) {
  const dataDir = await mkdtemp(join(tmpdir(), 'guia503-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  const guides = createGuides({ dataDir, offline: true, ai });
  const { meta } = await guides.importFile(game, { filename: 'portal.md', content });
  const stored = async () => JSON.parse(await readFile(join(dataDir, 'guides', 'items', meta.id + '.json'), 'utf8'));
  return { guides, id: meta.id, stored };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test('readBody no rompe letras con tilde partidas entre dos fragmentos', async () => {
  const json = Buffer.from(JSON.stringify({ content: 'á'.repeat(100000) }));
  // Fragmentos de tamaño impar: varias «á» (dos bytes) quedan partidas al medio.
  const chunks = [];
  for (let i = 0; i < json.length; i += 65537) chunks.push(json.subarray(i, i + 65537));
  const body = await readBody(Readable.from(chunks));
  assert.equal(body.content.length, 100000);
  assert.ok(!body.content.includes('\uFFFD'));
});

test('readBody mide el límite en bytes', async () => {
  const json = Buffer.from(JSON.stringify({ content: 'á'.repeat(60) }));
  await assert.rejects(readBody(Readable.from([json]), 100), (error) => error.status === 413);
});

test('armar pistas con IA no pisa una pregunta agregada mientras la IA respondía', async (t) => {
  const ai = slowAi();
  const { guides, id, stored } = await setup(t, ai);
  const generating = guides.generateHints(game, id, 's01');
  while (!ai.pending()) await tick();
  await guides.addQuestion(game.key, id, 's01', { title: 'Mía', hints: ['Pista propia'], answerQuote: 'Texto uno' });
  ai.release();
  await generating;
  const titles = (await stored()).sections[0].questions.map((q) => q.title);
  assert.deepEqual(titles.sort(), ['Mía', '¿Cómo salgo?'].sort());
});

test('traducir y armar pistas del mismo tramo a la vez conserva las dos cosas', async (t) => {
  const ai = slowAi();
  const { guides, id, stored } = await setup(t, ai);
  const hints = guides.generateHints(game, id, 's01');
  const translation = guides.translateGuideSection(game, id, 's01');
  while (ai.pending() < 2) await tick();
  ai.release();
  await Promise.all([hints, translation]);
  const section = (await stored()).sections[0];
  assert.equal(section.translation?.solution, 'Texto traducido');
  assert.equal(section.questions.length, 1);
});

test('ediciones seguidas de preguntas no se pierden', async (t) => {
  const { guides, id, stored } = await setup(t, null);
  await Promise.all(
    [1, 2, 3, 4, 5].map((n) =>
      guides.addQuestion(game.key, id, 's02', { title: 'Pregunta ' + n, hints: ['Pista'], answerQuote: 'Texto dos' })
    )
  );
  assert.equal((await stored()).sections[1].questions.length, 5);
});
