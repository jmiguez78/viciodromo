import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGuides } from '../src/guides.mjs';
import { classifyWiki } from '../src/guide-quality.mjs';
import { steamGuides } from '../src/guide-sources/steam-guides.mjs';
import { downloadFandomPage, rankFandomPages, searchFandom } from '../src/guide-sources/fandom.mjs';
import { searchStrategyWiki, checkStrategyWikiBatch } from '../src/guide-sources/strategywiki.mjs';

const game = { key: 'steam:400', name: 'Portal', platform: 'Steam', id: '400' };
async function setup(t, fetchImpl) {
  const dataDir = await mkdtemp(join(tmpdir(), 'guia50-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  return () => createGuides({ dataDir, offline: !fetchImpl, fetchImpl });
}
const file = (name) => ({
  filename: name + '.md',
  content: [1, 2, 3].map((i) => '## ' + name + i + '\n\nTexto de prueba ' + i).join('\n\n')
});

test('A → B → A conserva avances separados al reiniciar y al eliminar', async (t) => {
  const open = await setup(t);
  const g = open();
  const a = await g.importFile(game, file('A'));
  await g.updateProgress(game.key, {
    currentSectionId: 's01',
    revealSectionId: 's03',
    mode: 'solution',
    setHintCount: { sectionId: 's01', questionId: 'q1', count: 1 }
  });
  const b = await g.importFile(game, file('B'));
  assert.equal(b.progress.currentSectionId, null);
  assert.equal(b.progress.mode, 'hints');
  assert.deepEqual(b.progress.revealedHints, {});
  await g.updateProgress(game.key, { currentSectionId: 's02' });
  assert.equal((await g.forGame(game)).activeGuide.sections[2].locked, true);
  const fresh = open();
  await fresh.updateProgress(game.key, { activeGuideId: a.meta.id });
  const back = await fresh.forGame(game);
  assert.equal(back.progress.currentSection, 'A1');
  assert.equal(back.progress.revealedHints['s01/q1'], 1);
  assert.equal(back.activeGuide.sections[2].locked, false);
  await fresh.deleteGuide(game.key, a.meta.id);
  assert.equal((await fresh.forGame(game)).progress.currentSection, 'B2');
});
test('fusionar y reimportar conserva cambios, posición y protección', async (t) => {
  const g = (await setup(t))();
  const a = await g.importFile(game, file('A'));
  await g.updateProgress(game.key, { currentSectionId: 's02' });
  await g.editSection(game.key, a.meta.id, 's02', { mergeWithPrevious: true });
  const back = await g.importFile(game, file('A'));
  assert.ok(back.reused);
  assert.equal(back.activeGuide.sections.length, 2);
  assert.equal(back.progress.currentSectionId, 's01');
  assert.equal(back.activeGuide.sections[1].locked, true);
  const copy = await g.importFile(game, { ...file('A'), copy: true });
  assert.notEqual(copy.meta.id, a.meta.id);
  assert.equal(copy.activeGuide.sections.length, 3);
});
test('StrategyWiki conserva juegos homónimos y prioriza la guía exacta', async () => {
  const fetchImpl = async () =>
    Response.json({
      parse: { title: 'Portal/Walkthrough', text: '<p>Prueba</p>' },
      query: { pages: [{ title: 'Portal/Walkthrough' }], search: [{ title: 'Portal 2' }] }
    });
  const matches = await checkStrategyWikiBatch([game, { ...game, key: 'other' }], { fetchImpl });
  for (const key of [game.key, 'other']) assert.equal(matches.get(key).available, true);
  assert.equal((await searchStrategyWiki(game, { fetchImpl })).pageTitle, 'Portal/Walkthrough');
});
test('StrategyWiki reanuda después de reiniciar sin perder ediciones ni repetir páginas guardadas', async (t) => {
  const title = 'Portal/Walkthrough';
  const links = Array.from({ length: 22 }, (_, i) => '<a href="/wiki/Portal/N' + i + '">N</a>').join('');
  const seen = [];
  const open = await setup(t, async (url) => {
    const page = new URL(url).searchParams.get('page');
    if (!page) return Response.json({ query: { pages: [] } });
    if (page === 'Portal/N1' && !seen.includes(page)) {
      seen.push(page);
      throw Error('timeout');
    }
    seen.push(page);
    return Response.json({
      parse: { title: page, text: page === title ? '<p>Introducción</p>' + links : '<p>Contenido de ' + page + '</p>' }
    });
  });
  const g = open();
  const a = await g.downloadStrategyWiki(game, { pageTitle: title });
  assert.deepEqual(a.activeGuide.download, { total: 22, pending: 3, failed: 1 });
  await g.editSection(game.key, a.meta.id, 's01', { title: 'Mi índice' });
  const b = await open().downloadStrategyWiki(game, { pageTitle: title });
  assert.equal(b.activeGuide.download.pending, 0);
  assert.equal(b.activeGuide.sections.length, 23);
  assert.equal(b.activeGuide.sections[2].title, 'N1');
  assert.equal(b.activeGuide.sections[0].title, 'Mi índice');
  assert.equal(seen.filter((x) => x === 'Portal/N0').length, 1);
});
test('Fandom diferencia un error de red de una wiki inexistente', async () => {
  await assert.rejects(
    searchFandom(game, {
      fetchImpl: async () => {
        throw Error('timeout');
      }
    }),
    /conexión/
  );
  assert.equal((await searchFandom(game, { fetchImpl: async () => new Response(null, { status: 404 }) })).found, false);
});
test('catálogo incluido si el remoto responde 404', async (t) => {
  const g = (await setup(t, async () => new Response(null, { status: 404 })))();
  const catalog = await g.communityForGame(game);
  assert.ok(catalog.local);
  const a = await g.downloadCommunity(game, catalog.guides[0].file);
  assert.equal(a.activeGuide.sections.length, 3);
  assert.ok((await g.downloadCommunity(game, catalog.guides[0].file)).reused);
});
test('un PDF inválido no crea una guía vacía', async (t) => {
  const g = (await setup(t))();
  await assert.rejects(g.importFile(game, { filename: 'a.pdf', content: 'SG9sYQ==' }), /PDF/);
  assert.equal((await g.forGame(game)).guides.length, 0);
});

test('un artículo incompleto se puede guardar sin que aparezca en Con guía', async (t) => {
  const text =
    '<p>This article is a stub.</p><a href="/w/index.php?title=Portal/Walkthrough&amp;action=edit&amp;redlink=1">Walkthrough</a><a href="/w/index.php?title=Portal&amp;veaction=edit">edit</a><p>Descripción general del juego.</p>';
  const g = (
    await setup(t, async () =>
      Response.json({ parse: { title: 'Portal', text }, query: { pages: [{ title: 'Portal' }] } })
    )
  )();
  assert.equal((await g.checkAvailability([game])).found, 0);
  const result = await g.searchStrategyWikiForGame(game);
  assert.equal(result.quality, 'incomplete');
  const a = await g.downloadStrategyWiki(game, { pageTitle: 'Portal' });
  assert.equal(a.activeGuide.quality, 'incomplete');
  assert.doesNotMatch(a.activeGuide.sections[0].solution, /Walkthrough|action=edit|redlink/);
  assert.deepEqual((await g.summary()).withGuide, []);
  assert.deepEqual((await g.summary()).references, [game.key]);
  assert.equal(classifyWiki('Portal', '<p>Descripción general</p>'), 'reference');
  assert.equal(classifyWiki('Portal/Walkthrough', '<p>Entrá al ascensor y cruzá.</p>'), 'walkthrough');
  assert.equal(classifyWiki('Portal/Walkthrough', '<p>Work in progress</p>'), 'incomplete');
});

test('Fandom evita secuelas y material adicional y prioriza misiones de la entrega', async () => {
  const knight = { name: 'Hollow Knight', key: 'steam:367520' };
  const results = [
    { title: 'Quests', categories: [{ title: 'Category:Exploration (Silksong)' }] },
    { title: 'Hollow Knight: Silksong' },
    { title: 'Hollow Knight Gallery' },
    { title: 'Hornet' },
    { title: 'Grimm Troupe (Quest)', categories: [{ title: 'Category:Quests (Hollow Knight)' }] }
  ];
  assert.deepEqual(rankFandomPages(results, knight), ['Grimm Troupe (Quest)', 'Hornet']);
  assert.deepEqual(
    rankFandomPages(
      [{ title: 'Portal 2/Walkthrough' }, { title: 'Portal DLC' }, { title: 'Portal/Walkthrough' }],
      game
    ),
    ['Portal/Walkthrough']
  );
  const fetchImpl = async () =>
    Response.json({
      query: { general: { sitename: 'Hollow Knight Wiki' }, rightsinfo: { text: 'CC BY-SA 3.0' } },
      parse: { title: 'Quests', text: '<p>Información</p>', categories: [{ category: 'Exploration_(Silksong)' }] }
    });
  await assert.rejects(
    downloadFandomPage(knight, { sub: 'hollowknight', pageTitle: 'Quests', fetchImpl }),
    /otra entrega/
  );
});

test('Steam solo devuelve enlaces de la aplicación solicitada y nombres legibles', async () => {
  const item = (app, id, title) =>
    '<a data-appid="' +
    app +
    '" data-publishedfileid="' +
    id +
    '"><div class="workshopItemTitle">' +
    title +
    '</div></a>';
  const result = await steamGuides(game, {
    fetchImpl: async (url) => {
      assert.equal(new URL(url).pathname, '/app/400/guides/');
      return new Response(
        item(400, 25, 'Tips') +
          item(800, 36, 'Otro juego') +
          item(400, 69, 'Guía completa &amp; mapas') +
          item(400, 25, 'Tips')
      );
    }
  });
  assert.equal(result.pages.length, 2);
  assert.equal(result.pages[0].title, 'Guía completa & mapas');
  assert.equal(result.pages[0].url, 'https://steamcommunity.com/sharedfiles/filedetails/?id=69');
  await assert.rejects(steamGuides(game, { offline: true }), /conexión/);
});
