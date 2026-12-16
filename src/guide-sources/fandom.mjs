// Wikis de Fandom como fuente de guías sin conexión (Fase 5). Fandom publica el texto de sus wikis bajo CC BY-SA
// salvo excepciones por wiki: antes de descargar se lee la licencia de esa wiki por la API de MediaWiki
// (siteinfo → rightsinfo) y sólo se aceptan CC BY-SA y CC BY; las NonCommercial o sin licencia declarada se rechazan.
// Las imágenes de las wikis no son libres: se muestran enlazadas al sitio y no se guardan.
import { classifyWiki } from '../guide-quality.mjs';
import crypto from 'node:crypto';
import { sanitizeSectionTitle, splitHtmlIntoSections } from '../guide-sanitize.mjs';
import { candidateNames, normalizeTitle } from './strategywiki.mjs';

const USER_AGENT = 'Viciodromo/0.49 (lanzador de juegos para Windows; https://github.com/jmiguez78/viciodromo)';
const SUBDOMAIN = /^[a-z0-9][a-z0-9-]{0,62}$/;
const MAX_CANDIDATES = 8;
const NAMESPACE =
  /^(Category|File|Image|Template|User|Talk|Help|Special|Module|MediaWiki|Forum|Blog|User blog|Message Wall|Thread|Board|Map)( talk)?:/i;
const GUIDE_WORDS =
  /\b(?:walkthroughs?|guides?|gu[ií]as?|chapters?|cap[ií]tulos?|missions?|misi[oó]n|misiones|levels?|niveles?|nivel|quests?|acts?|episodes?|puzzles?|bosses|collectibles|objetivos?|solutions?)\b/i;
const secondary =
  /\b(?:soundtrack|gallery|galer[ií]a|artbook|art of|banda sonora|kickstarter|trailer|beta|wiki|merchandise|music|credits|wallpapers?)\b/i;
const categoryNames = (items) =>
  (items ?? []).map((c) =>
    String(c.title ?? c['*'] ?? c.category ?? c)
      .replace(/^Category:/i, '')
      .replaceAll('_', ' ')
  );

// A diferencia de los títulos de tienda, los paréntesis en las categorías indican la entrega.
const normalizeContext = (value) => normalizeTitle(value.replace(/[()]/g, ' '));
function belongsElsewhere(game, title, categories = [], lead = '') {
  const name = normalizeTitle(candidateNames(game)[0] ?? game.name);
  const series = normalizeTitle(game.name.split(/\s*[:–—]\s*/)[0]);
  const text = normalizeTitle(title);
  const labels = categoryNames(categories);
  const context = normalizeContext([title, ...labels].join(' '));
  // Las wikis de una saga usan categorías por entrega, incluso para páginas de título genérico.
  if (name === 'hollow knight' && /\bsilksong\b/.test(context + ' ' + normalizeTitle(lead))) return true;
  if (name.includes('silksong') && labels.some((c) => /\(Hollow Knight\)$/i.test(c)) && !context.includes('silksong'))
    return true;
  const gameCategories = labels.filter((c) => GUIDE_WORDS.test(c));
  if (gameCategories.some((c) => normalizeContext(c).includes(name)) && name !== series) return false;
  if (
    name !== series &&
    labels.some(
      (c) => normalizeTitle(c).startsWith(series + ' ') && GUIDE_WORDS.test(c) && !normalizeContext(c).includes(name)
    )
  )
    return true;
  const numbered = /^(.*) (?:\d+|ii|iii|iv|v|vi|vii|viii|ix|x)$/;
  const root = name.match(numbered)?.[1] ?? name;
  for (const part of [text, ...labels.map(normalizeContext)]) {
    const pos = (' ' + part + ' ').indexOf(' ' + root + ' ');
    if (pos < 0) continue;
    const suffix = part.slice(pos + root.length).trim();
    const edition = suffix.match(/^(\d+|ii|iii|iv|v|vi|vii|viii|ix|x)\b/)?.[1];
    if (edition && root + ' ' + edition !== name && !name.startsWith(root + ' ' + edition + ' ')) return true;
    if (/^(dlc|expansion|expansion pack|expansi[oó]n)\b/i.test(suffix)) return true;
  }
  return (
    title.toLowerCase().startsWith(game.name.toLowerCase() + ': ') && !GUIDE_WORDS.test(title.slice(game.name.length))
  );
}

export const fandomBase = (sub) => `https://${sub}.fandom.com`;
export const fandomPageUrl = (sub, pageTitle) =>
  `${fandomBase(sub)}/wiki/${encodeURIComponent(String(pageTitle ?? '').replace(/ /g, '_')).replace(/%2F/g, '/')}`;

// Subdominios posibles para la wiki del juego: «A Plague Tale: Requiem» → aplaguetalerequiem, a-plague-tale-requiem,
// aplaguetale (la saga), plaguetale (sin artículo)… Las wikis de una saga suelen cubrir todos sus juegos.
export function fandomSubdomains(game) {
  const out = [];
  const add = (text) => {
    const words = normalizeTitle(text).split(' ').filter(Boolean);
    if (!words.length) return;
    for (const candidate of [words.join(''), words.join('-')]) {
      if (SUBDOMAIN.test(candidate) && candidate.length >= 3 && !out.includes(candidate)) out.push(candidate);
    }
    if (/^(a|an|the)$/.test(words[0]) && words.length > 1) add(words.slice(1).join(' '));
  };
  for (const name of candidateNames(game)) {
    add(name);
    const series = name.split(/\s*[:\-–—]\s+/)[0];
    if (series && series !== name) add(series);
  }
  for (const name of candidateNames(game)) {
    const first = normalizeTitle(name)
      .split(' ')
      .find((word) => word.length >= 4 && !/^(the|and)$/.test(word));
    if (first && !out.includes(first)) out.push(first);
  }
  return out.slice(0, MAX_CANDIDATES);
}

// Licencia de una wiki a partir de siteinfo.rightsinfo: { allowed, license, url }.
export function fandomLicense(rightsinfo) {
  const url = String(rightsinfo?.url ?? '').trim();
  const text = String(rightsinfo?.text ?? '').trim();
  const haystack = (url + ' ' + text).toLowerCase();
  if (!haystack.trim()) return { allowed: false, license: 'sin licencia declarada', url: null };
  if (/\bnc\b|non-?commercial|by-nc|\bnd\b|noderiv|by-nd/.test(haystack)) {
    return { allowed: false, license: text || url, url: url || null };
  }
  const version = haystack.match(/(\d\.\d)/)?.[1] ?? '3.0';
  if (/by-sa|attribution-share ?alike|cc-by-sa|cc by-sa/.test(haystack)) {
    return { allowed: true, license: `CC BY-SA ${version}`, url: url || 'https://www.fandom.com/licensing' };
  }
  if (/licenses\/by\/|attribution(?!-)|\bcc[- ]by\b/.test(haystack)) {
    return { allowed: true, license: `CC BY ${version}`, url: url || null };
  }
  return { allowed: false, license: text || url, url: url || null };
}

async function wikiApi(sub, params, { fetchImpl = globalThis.fetch, offline = false } = {}) {
  if (offline) throw new Error('Sin conexión (modo de prueba).');
  if (!SUBDOMAIN.test(sub)) throw new Error('Wiki de Fandom no válida.');
  const url = `${fandomBase(sub)}/api.php?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`;
  const response = await fetchImpl(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    redirect: 'manual',
    signal: AbortSignal.timeout(15000)
  });
  // Una wiki inexistente redirige a fandom.com («Not a valid community»): se toma como «no está».
  if (response.status >= 300 && response.status < 400) return null;
  if (response.status === 404 || response.status === 410) return null;
  if (!response.ok) throw new Error(`Fandom respondió ${response.status}.`);
  const data = await response.json();
  if (data.error) throw Error('Fandom no pudo responder. Volvé a intentar.');
  return data;
}

async function wikiInfo(sub, opts) {
  const data = await wikiApi(sub, { action: 'query', meta: 'siteinfo', siprop: 'general|rightsinfo' }, opts);
  const general = data?.query?.general;
  if (!general?.sitename) return null;
  return {
    sub,
    sitename: String(general.sitename),
    lang: String(general.lang || 'en'),
    url: fandomBase(sub),
    ...fandomLicense(data.query.rightsinfo)
  };
}

// Páginas candidatas a guía dentro de la wiki: primero las que dicen Walkthrough/Guide/Chapter o el nombre del juego.
function rankedPages(results, game) {
  const names = candidateNames(game).map(normalizeTitle);
  const seen = new Set();
  const scored = [];
  for (const item of results) {
    const title = String(item.title ?? '').trim();
    const cats = categoryNames(item.categories);
    const snippet = String(item.snippet ?? '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 180);
    if (
      !title ||
      seen.has(title) ||
      NAMESPACE.test(title) ||
      secondary.test(title) ||
      belongsElsewhere(game, title, cats, snippet)
    )
      continue;
    seen.add(title);
    const norm = normalizeTitle(title);
    const related = cats.find((c) => GUIDE_WORDS.test(c));
    const specific = names.some((n) => [title, ...cats].some((c) => normalizeContext(c).includes(n)));
    const playable = /\b(?:missions?|quests?|chapters?|capítulos?|levels?|puzzles?)\b/i.test(
      [title, ...cats].join(' ')
    );
    const score =
      (playable ? 20 : 0) +
      (/walkthrough|gu[ií]a paso a paso/i.test(title) ? 100 : 0) +
      (GUIDE_WORDS.test(title) || related ? 55 : 0) +
      (specific ? 25 : 0) +
      (GUIDE_WORDS.test(snippet) ? 15 : 0);
    scored.push({ title, score, category: related ?? cats[0] ?? '', preview: snippet, verified: specific });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, 12);
}
export function rankFandomPages(results = [], game) {
  return rankedPages(results, game).map((p) => p.title);
}

// ¿La wiki es de este juego (o de su saga)? Su nombre contiene el del juego o de la saga, o su buscador encuentra el
// título completo. Evita que «zero.fandom.com» pase por la wiki de «Zero Parades».
export function wikiMatchesGame(info, game, results = []) {
  const site = normalizeTitle(String(info?.sitename ?? '').replace(/\bwiki\b/gi, ''));
  const names = candidateNames(game).map(normalizeTitle).filter(Boolean);
  const series = candidateNames(game)
    .map((name) => normalizeTitle(name.split(/\s*[:\-–—]\s+/)[0]))
    .filter((name) => name.split(' ').length >= 2 || name.length >= 6);
  if (site && [...names, ...series].some((name) => site.includes(name) || (name.includes(site) && site.length >= 6))) {
    return true;
  }
  return results.some((item) => {
    const text = normalizeTitle(`${item?.title ?? ''} ${String(item?.snippet ?? '').replace(/<[^>]+>/g, '')}`);
    return names.some((name) => name.split(' ').length >= 2 && text.includes(name));
  });
}

export async function searchFandom(game, opts = {}) {
  let failed = false;
  for (const sub of fandomSubdomains(game)) {
    let info;
    try {
      info = await wikiInfo(sub, opts);
    } catch {
      failed = true;
      continue;
    }
    if (!info) continue;
    const search = (srsearch) =>
      wikiApi(sub, { action: 'query', list: 'search', srnamespace: '0', srlimit: '20', srsearch }, opts)
        .then((data) => data?.query?.search ?? [])
        .catch(() => {
          failed = true;
          return [];
        });
    const byName = await search(candidateNames(game)[0] ?? '');
    if (!wikiMatchesGame(info, game, byName)) continue;
    if (!info.allowed) return { found: true, wiki: info, pages: [] };
    const results = [
      ...(await search(`${candidateNames(game)[0] ?? ''} walkthrough`)),
      ...(await search('walkthrough')),
      ...byName
    ];
    const titles = [
      ...new Set(results.map((r) => r.title).filter((t) => t && !NAMESPACE.test(t) && !secondary.test(t)))
    ].slice(0, 40);
    const categories = new Map();
    if (titles.length) {
      const details = await wikiApi(
        sub,
        { action: 'query', titles: titles.join('|'), prop: 'categories', cllimit: 'max' },
        opts
      );
      for (const p of details?.query?.pages ?? []) categories.set(p.title, p.categories);
    }
    const pages = rankedPages(
      results.map((r) => ({ ...r, categories: categories.get(r.title) ?? r.categories })),
      game
    ).map((p) => ({ ...p, url: fandomPageUrl(sub, p.title) }));
    if (!pages.length && failed) break;
    return { found: true, wiki: info, pages };
  }
  if (failed) throw Error('No se pudo consultar Fandom. Revisá la conexión y volvé a intentar.');
  return { found: false };
}

// Descarga una página de la wiki y la suma como tramos a la guía Fandom de ese juego (una por wiki).
export async function downloadFandomPage(game, { sub, pageTitle, existing = null, now = Date.now, ...opts }) {
  if (!SUBDOMAIN.test(String(sub ?? ''))) throw new Error('Wiki de Fandom no válida.');
  const title = String(pageTitle ?? '').trim();
  if (!title) throw new Error('Elegí una página de la wiki.');
  const info = await wikiInfo(sub, opts);
  if (!info) throw new Error('No se encontró esa wiki de Fandom.');
  if (!info.allowed) {
    throw new Error(
      `La wiki ${info.sitename} usa ${info.license}: no se puede descargar. Abrila en la ventana de guía y usá «Guardar página».`
    );
  }
  const data = await wikiApi(
    sub,
    { action: 'parse', page: title, prop: 'text|revid|displaytitle|categories', redirects: '1' },
    opts
  );
  if (!data?.parse?.text) throw new Error(data?.error?.info || 'No se pudo descargar esa página de Fandom.');
  const resolved = data.parse.title || title;
  const lead = data.parse.text
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .slice(0, 350);
  if (belongsElsewhere(game, resolved, data.parse.categories, lead))
    throw Error('Esta página corresponde a otra entrega. Elegí una página del juego actual.');
  const pageUrl = fandomPageUrl(sub, resolved);
  const id = 'fd-' + crypto.createHash('sha1').update(`${game.key}:${sub}`).digest('hex').slice(0, 12);
  const pages = Array.isArray(existing?.source?.pages) ? existing.source.pages : [];
  if (existing && pages.includes(pageUrl)) return { guide: existing, added: 0, already: true };
  const sections = splitHtmlIntoSections(data.parse.text, resolved, { baseUrl: fandomBase(sub) });
  if (!sections.length) throw new Error('La página de Fandom no tenía texto legible.');
  const previous = Array.isArray(existing?.sections) ? existing.sections : [];
  const lastNumber = previous.reduce((max, s) => Math.max(max, Number(String(s.id).replace(/\D/g, '')) || 0), 0);
  const appended = sections.map((section, index) => ({
    id: 's' + String(lastNumber + index + 1).padStart(2, '0'),
    order: previous.length + index + 1,
    title: sanitizeSectionTitle(sections.length === 1 ? resolved : section.title, resolved),
    solution: section.solution,
    page: pageUrl
  }));
  const quality = classifyWiki(resolved, data.parse.text);
  const guide = {
    quality: existing?.quality === 'walkthrough' || quality === 'walkthrough' ? 'walkthrough' : quality,
    id,
    gameKey: game.key,
    title: existing?.title || `${game.name} · ${info.sitename}`,
    lang: info.lang,
    source: {
      type: 'fandom',
      site: `${sub}.fandom.com`,
      wiki: sub,
      sitename: info.sitename,
      url: existing?.source?.url || pageUrl,
      pages: [...pages, pageUrl],
      authors: `Colaboradores de ${info.sitename}`,
      license: info.license,
      licenseUrl: info.url,
      revision: Number.isFinite(Number(data.parse.revid)) ? Number(data.parse.revid) : null,
      retrievedAt: new Date(now()).toISOString().slice(0, 10)
    },
    sections: [...previous, ...appended]
  };
  return { guide, added: appended.length, already: false };
}
