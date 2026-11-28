import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  downloadFandomPage,
  fandomLicense,
  fandomSubdomains,
  rankFandomPages,
  searchFandom,
  wikiMatchesGame
} from '../src/guide-sources/fandom.mjs';
import {
  exportGuide,
  importVicioguia,
  isFreeLicense,
  isShareable,
  matchCommunityGuides,
  validateCommunityIndex
} from '../src/guide-share.mjs';
import { createGuides } from '../src/guides.mjs';
import { buildCommunityIndex } from '../tools/guias-index.mjs';

const plague = { key: 'steam:1182900', id: '1182900', name: 'A Plague Tale: Requiem', platform: 'Steam' };
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

// Wiki simulada: sólo existe aplaguetale.fandom.com, con la licencia que se le pase.
function fakeFandom({ rights = { url: 'https://www.fandom.com/licensing', text: 'CC-BY-SA' } } = {}) {
  const calls = [];
  const fetchImpl = async (url) => {
    const u = new URL(url);
    calls.push(
      u.hostname +
        ' ' +
        u.searchParams.get('action') +
        ' ' +
        (u.searchParams.get('srsearch') ?? u.searchParams.get('page') ?? '')
    );
    if (u.hostname !== 'aplaguetale.fandom.com')
      return new Response('', { status: 302, headers: { location: 'https://www.fandom.com/' } });
    const action = u.searchParams.get('action');
    if (action === 'query' && u.searchParams.get('meta') === 'siteinfo') {
      return json({ query: { general: { sitename: 'A Plague Tale Wiki', lang: 'en' }, rightsinfo: rights } });
    }
    if (action === 'query' && u.searchParams.get('list') === 'search') {
      return json({
        query: {
          search: [
            { title: 'Amicia de Rune', snippet: 'Protagonist of A Plague Tale: Requiem' },
            { title: 'A Plague Tale: Requiem/Walkthrough', snippet: '' },
            { title: 'Chapter I: Under a New Sun', snippet: '' },
            { title: 'Category:Characters', snippet: '' }
          ]
        }
      });
    }
    if (action === 'parse') {
      return json({
        parse: {
          title: u.searchParams.get('page'),
          revid: 4321,
          text:
            '<div><h2>Escape</h2><p>' +
            'Seguí a Lucas por el muelle. '.repeat(5) +
            '</p><h2>The Market</h2><p>' +
            'Esquivá a los guardias. '.repeat(5) +
            '</p></div>'
        }
      });
    }
    return json({});
  };
  return { fetchImpl, calls };
}

test('Fase 5: subdominios, licencia y pertinencia de las wikis de Fandom', () => {
  assert.deepEqual(fandomSubdomains(plague).slice(0, 2), ['aplaguetalerequiem', 'a-plague-tale-requiem']);
  assert.ok(fandomSubdomains(plague).includes('aplaguetale'));
  assert.equal(fandomLicense({ url: 'https://www.fandom.com/licensing', text: 'CC-BY-SA' }).allowed, true);
  assert.equal(
    fandomLicense({ url: 'https://creativecommons.org/licenses/by-nc-sa/3.0/', text: 'CC BY-NC-SA' }).allowed,
    false
  );
  assert.equal(fandomLicense({}).allowed, false);
  assert.equal(wikiMatchesGame({ sitename: 'A Plague Tale Wiki' }, plague), true);
  assert.equal(
    wikiMatchesGame({ sitename: 'Zero Wiki' }, { name: 'Zero Parades: For Dead Spies' }, [{ title: 'Zero' }]),
    false
  );
  assert.deepEqual(
    rankFandomPages(
      [{ title: 'Amicia' }, { title: 'A Plague Tale: Requiem/Walkthrough' }, { title: 'Category:X' }],
      plague
    )[0],
    'A Plague Tale: Requiem/Walkthrough'
  );
});

test('Fase 5: buscar y descargar de Fandom suma páginas y respeta la licencia', async () => {
  const { fetchImpl } = fakeFandom();
  const found = await searchFandom(plague, { fetchImpl });
  assert.equal(found.found, true);
  assert.equal(found.wiki.sub, 'aplaguetale');
  assert.equal(found.wiki.license, 'CC BY-SA 3.0');
  assert.equal(found.pages[0].title, 'A Plague Tale: Requiem/Walkthrough');
  assert.ok(!found.pages.some((p) => p.title.startsWith('Category:')));

  const first = await downloadFandomPage(plague, {
    sub: 'aplaguetale',
    pageTitle: found.pages[0].title,
    fetchImpl,
    now: () => Date.parse('2026-11-28T12:00:00Z')
  });
  assert.equal(first.added, 2);
  assert.equal(first.guide.source.type, 'fandom');
  assert.equal(first.guide.source.license, 'CC BY-SA 3.0');
  assert.equal(first.guide.source.authors, 'Colaboradores de A Plague Tale Wiki');
  const second = await downloadFandomPage(plague, {
    sub: 'aplaguetale',
    pageTitle: 'Chapter I: Under a New Sun',
    existing: first.guide,
    fetchImpl
  });
  assert.deepEqual(
    second.guide.sections.map((s) => s.id),
    ['s01', 's02', 's03', 's04']
  );
  const again = await downloadFandomPage(plague, {
    sub: 'aplaguetale',
    pageTitle: 'Chapter I: Under a New Sun',
    existing: second.guide,
    fetchImpl
  });
  assert.equal(again.already, true);

  const nc = fakeFandom({ rights: { url: 'https://creativecommons.org/licenses/by-nc-sa/3.0/', text: 'CC BY-NC-SA' } });
  const blocked = await searchFandom(plague, { fetchImpl: nc.fetchImpl });
  assert.equal(blocked.wiki.allowed, false);
  assert.deepEqual(blocked.pages, []);
  await assert.rejects(
    () => downloadFandomPage(plague, { sub: 'aplaguetale', pageTitle: 'X', fetchImpl: nc.fetchImpl }),
    /no se puede descargar/
  );

  const none = await searchFandom({ key: 'steam:2', name: 'Zero Parades: For Dead Spies' }, { fetchImpl });
  assert.equal(none.found, false);
});

test('Fase 5: exportar e importar .vicioguia.json conserva pistas y atribución; las copias personales no se exportan', () => {
  const guide = {
    id: 'sw-x',
    gameKey: plague.key,
    title: 'A Plague Tale: Requiem',
    lang: 'en',
    source: {
      type: 'strategywiki',
      url: 'https://strategywiki.org/wiki/X',
      authors: 'Colaboradores de StrategyWiki',
      license: 'CC BY-SA 4.0',
      revision: 9
    },
    sections: [
      {
        id: 's01',
        title: 'El muelle',
        solution: 'Seguí a Lucas.',
        translation: { title: 'no viaja' },
        questions: [
          {
            id: 'q1',
            title: '¿Por dónde salgo?',
            hints: ['Mirá el agua.', 'Hay un bote.'],
            answerQuote: 'Seguí a Lucas.',
            origin: 'ai',
            edited: true
          }
        ]
      }
    ]
  };
  assert.equal(isShareable(guide), true);
  const doc = exportGuide(guide, plague, { now: () => 0, appVersion: '0.49.0' });
  assert.equal(doc.format, 'vicioguia');
  assert.equal(doc.game.steamAppId, 1182900);
  assert.equal(doc.license, 'CC BY-SA 4.0');
  assert.match(doc.attribution, /StrategyWiki.*CC BY-SA 4\.0/);
  assert.equal(doc.sections[0].questions[0].edited, true);
  assert.equal(doc.sections[0].translation, undefined);

  const back = importVicioguia(JSON.stringify(doc), { gameKey: 'steam:1182900', origin: 'comunidad' });
  assert.equal(back.source.type, 'shared');
  assert.equal(back.source.via, 'comunidad');
  assert.equal(back.source.original.type, 'strategywiki');
  assert.equal(back.sections[0].questions[0].hints.length, 2);
  assert.equal(isShareable(back), true);

  assert.throws(
    () => exportGuide({ ...guide, source: { type: 'web', license: 'Copia personal' } }, plague),
    /copias personales/
  );
  assert.throws(
    () =>
      importVicioguia(JSON.stringify({ ...doc, license: 'CC BY-NC-SA 4.0', source: { license: 'CC BY-NC-SA 4.0' } }), {
        gameKey: 'x'
      }),
    /licencia libre/
  );
  assert.throws(() => importVicioguia('{"format":"otra"}', { gameKey: 'x' }), /no es una guía/);
  assert.equal(isFreeLicense('CC0'), true);
  assert.equal(isFreeLicense('Copia personal'), false);
});

test('Fase 5: catálogo comunitario por App ID, set de MAME o nombre', () => {
  const entries = validateCommunityIndex({
    guides: [
      {
        file: 'plague.vicioguia.json',
        title: 'Requiem',
        game: 'A Plague Tale: Requiem',
        steamAppId: 1182900,
        license: 'CC BY-SA 4.0'
      },
      {
        file: 'mslug.vicioguia.json',
        title: 'Metal Slug',
        game: 'Metal Slug',
        mameSet: 'mslug',
        license: 'CC BY-SA 3.0'
      },
      { file: 'mal.vicioguia.json', title: 'NC', game: 'X', license: 'CC BY-NC 4.0' },
      { file: '../escape.json', title: 'Mal', game: 'X', license: 'CC0' }
    ]
  });
  assert.deepEqual(
    entries.map((e) => e.file),
    ['plague.vicioguia.json', 'mslug.vicioguia.json']
  );
  assert.equal(matchCommunityGuides(entries, plague).length, 1);
  assert.equal(
    matchCommunityGuides(entries, { key: 'epic:x', name: 'A Plague Tale: Requiem', platform: 'Epic Games' }).length,
    1
  );
  assert.equal(
    matchCommunityGuides(entries, {
      key: 'arcade:mslug',
      name: 'Metal Slug - Super Vehicle-001',
      arcade: { name: 'mslug' }
    }).length,
    1
  );
});

test('Fase 5: createGuides importa .vicioguia.json, exporta y baja guías de la comunidad', async () => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vicio-f5-'));
  const doc = {
    format: 'vicioguia',
    version: 1,
    title: 'Requiem con pistas',
    lang: 'es',
    license: 'CC BY-SA 4.0',
    game: { name: plague.name, steamAppId: 1182900 },
    source: {
      type: 'fandom',
      url: 'https://aplaguetale.fandom.com/wiki/X',
      authors: 'Colaboradores',
      license: 'CC BY-SA 4.0'
    },
    sections: [
      {
        title: 'Uno',
        solution: 'Texto del tramo.',
        questions: [{ title: '¿Qué hago?', hints: ['Pista'], answerQuote: 'Texto del tramo.' }]
      }
    ]
  };
  const fetchImpl = async (url) =>
    String(url).endsWith('index.json')
      ? json({
          version: 1,
          guides: [
            {
              file: 'requiem.vicioguia.json',
              title: 'Requiem con pistas',
              game: plague.name,
              steamAppId: 1182900,
              license: 'CC BY-SA 4.0'
            }
          ]
        })
      : String(url).endsWith('requiem.vicioguia.json')
        ? new Response(JSON.stringify(doc))
        : json({}, 404);
  try {
    const guides = createGuides({ dataDir, fetchImpl, appVersion: '0.49.0' });
    const imported = await guides.importFile(plague, {
      filename: 'requiem.vicioguia.json',
      content: JSON.stringify(doc)
    });
    assert.equal(imported.activeGuide.source.type, 'shared');
    assert.equal(imported.activeGuide.shareable, true);
    const exported = await guides.exportGuide(plague, imported.activeGuide.id);
    assert.equal(exported.sections[0].questions[0].title, '¿Qué hago?');

    const community = await guides.communityForGame(plague);
    assert.equal(community.guides.length, 1);
    const downloaded = await guides.downloadCommunity(plague, 'requiem.vicioguia.json');
    assert.equal(downloaded.activeGuide.source.via, 'comunidad');
    await assert.rejects(() => guides.downloadCommunity(plague, 'otra.vicioguia.json'), /catálogo/);
  } finally {
    await fs.rm(dataDir, { recursive: true, force: true });
  }
});

test('Fase 5: npm run guias valida la carpeta comunitaria', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'vicio-guias-'));
  try {
    const good = {
      format: 'vicioguia',
      version: 1,
      title: 'Buena',
      license: 'CC BY-SA 4.0',
      game: { name: 'Juego', steamAppId: 10 },
      source: { license: 'CC BY-SA 4.0' },
      sections: [{ title: 'T', solution: 'Texto.' }]
    };
    await fs.writeFile(path.join(folder, 'buena.vicioguia.json'), JSON.stringify(good));
    await fs.writeFile(
      path.join(folder, 'mala.vicioguia.json'),
      JSON.stringify({ ...good, license: 'Uso personal', source: {} })
    );
    await fs.writeFile(path.join(folder, 'Con Espacios.vicioguia.json'), JSON.stringify(good));
    const { index, errors } = await buildCommunityIndex(folder);
    assert.deepEqual(
      index.guides.map((g) => g.file),
      ['buena.vicioguia.json']
    );
    assert.equal(index.guides[0].steamAppId, 10);
    assert.equal(errors.length, 2);
    // La carpeta real del repositorio tiene que validar sin errores.
    const real = await buildCommunityIndex();
    assert.deepEqual(real.errors, []);
  } finally {
    await fs.rm(folder, { recursive: true, force: true });
  }
});
