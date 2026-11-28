// Guías compartidas (Fase 5): formato abierto .vicioguia.json para exportar e importar guías con sus pistas, y el
// catálogo comunitario del repositorio (carpeta guias/). Sólo viajan guías de licencia libre (StrategyWiki, Fandom
// con CC BY-SA o CC BY, o guías compartidas que ya lo eran): las copias personales (archivos propios y páginas
// guardadas) nunca se exportan. Quien comparte pistas armadas sobre un texto CC BY-SA las comparte bajo la misma
// licencia y con la atribución original.
import crypto from 'node:crypto';
import { cleanQuestion } from './guide-hints.mjs';
import { sanitizeSectionTitle } from './guide-sanitize.mjs';
import { normalizeTitle } from './guide-sources/strategywiki.mjs';

export const VICIOGUIA_FORMAT = 'vicioguia';
export const VICIOGUIA_VERSION = 1;
export const COMMUNITY_INDEX_URL = 'https://raw.githubusercontent.com/jmiguez78/viciodromo/main/guias/index.json';
export const COMMUNITY_BASE_URL = 'https://raw.githubusercontent.com/jmiguez78/viciodromo/main/guias/';
export const SHAREABLE_TYPES = new Set(['strategywiki', 'fandom', 'shared']);
const MAX_SECTIONS = 400;
const MAX_SOLUTION = 200_000;
const MAX_BYTES = 4_000_000;

export function isFreeLicense(license) {
  const text = String(license ?? '').toLowerCase();
  if (!text || /\bnc\b|non-?commercial|\bnd\b|noderiv/.test(text)) return false;
  return /cc by(-sa)?\b|cc-by(-sa)?\b|cc0|dominio p[uú]blico|public domain/.test(text);
}

export function isShareable(guide) {
  return SHAREABLE_TYPES.has(guide?.source?.type) && isFreeLicense(guide?.source?.license);
}

// Atribución de una línea, la misma que muestra el lector.
export function attributionText(source = {}) {
  const origin = source.original ?? source;
  const where =
    origin.sitename || origin.site || (origin.type === 'strategywiki' ? 'StrategyWiki' : 'la fuente original');
  const parts = [`Texto: ${origin.authors || 'colaboradores de ' + where}`, origin.license, origin.url].filter(Boolean);
  return parts.join(' · ');
}

const cleanSection = (section, index) => {
  const questions = [];
  for (const q of Array.isArray(section?.questions) ? section.questions : []) {
    try {
      questions.push(cleanQuestion(q, { origin: q?.origin === 'ai' ? 'ai' : 'manual' }));
    } catch {
      /* una pregunta incompleta no frena el resto */
    }
  }
  return {
    id: 's' + String(index + 1).padStart(2, '0'),
    order: index + 1,
    title: sanitizeSectionTitle(section?.title, `Tramo ${index + 1}`),
    solution: String(section?.solution ?? '')
      .slice(0, MAX_SOLUTION)
      .trim(),
    questions
  };
};

// Guía guardada → documento .vicioguia.json (sin progreso, notas ni traducciones de IA).
export function exportGuide(guide, game, { now = Date.now, appVersion = '' } = {}) {
  if (!isShareable(guide)) {
    throw new Error(
      'Sólo se pueden exportar guías de licencia libre (StrategyWiki, Fandom o compartidas). Las copias personales se quedan en esta PC.'
    );
  }
  const source = guide.source.original ?? guide.source;
  return {
    format: VICIOGUIA_FORMAT,
    version: VICIOGUIA_VERSION,
    exportedAt: new Date(now()).toISOString(),
    exportedWith: appVersion ? `Viciódromo ${appVersion}` : 'Viciódromo',
    game: {
      name: game?.name ?? guide.title,
      ...(game?.platform ? { platform: game.platform } : {}),
      ...(steamAppId(game) ? { steamAppId: steamAppId(game) } : {}),
      ...(game?.arcade?.name ? { mameSet: game.arcade.name } : {})
    },
    title: guide.title,
    lang: guide.lang || 'en',
    license: source.license,
    attribution: attributionText(guide.source),
    source: {
      type: source.type,
      url: source.url ?? null,
      authors: source.authors ?? null,
      license: source.license,
      ...(source.licenseUrl ? { licenseUrl: source.licenseUrl } : {}),
      ...(source.revision ? { revision: source.revision } : {}),
      ...(source.sitename ? { sitename: source.sitename } : {}),
      ...(source.site ? { site: source.site } : {})
    },
    sections: (guide.sections ?? []).map(cleanSection)
  };
}

function steamAppId(game) {
  const id = game?.platform === 'Steam' ? String(game.id ?? '') : '';
  return /^\d+$/.test(id) ? Number(id) : null;
}

// Documento .vicioguia.json (archivo o catálogo comunitario) → guía guardada de tipo «shared» para este juego.
export function importVicioguia(text, { gameKey, origin = 'archivo', now = Date.now } = {}) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('El archivo está vacío.');
  if (Buffer.byteLength(text, 'utf8') > MAX_BYTES) throw new Error('La guía supera el límite de 4 MB.');
  let doc;
  try {
    doc = JSON.parse(text);
  } catch {
    throw new Error('El archivo no es un .vicioguia.json válido.');
  }
  if (doc?.format !== VICIOGUIA_FORMAT) throw new Error('El archivo no es una guía de Viciódromo (.vicioguia.json).');
  if (Number(doc.version) > VICIOGUIA_VERSION)
    throw new Error('La guía es de una versión más nueva de Viciódromo: actualizá la aplicación.');
  const license = String(doc.license ?? doc.source?.license ?? '');
  if (!isFreeLicense(license))
    throw new Error('La guía no declara una licencia libre (CC BY-SA, CC BY o CC0): no se importa.');
  const rawSections = Array.isArray(doc.sections) ? doc.sections.slice(0, MAX_SECTIONS) : [];
  const sections = rawSections.map(cleanSection).filter((s) => s.solution || s.questions.length);
  if (!sections.length) throw new Error('La guía no tiene tramos legibles.');
  const title = sanitizeSectionTitle(doc.title || doc.game?.name, 'Guía compartida');
  const digest = crypto
    .createHash('sha1')
    .update(`${gameKey}:${title}:${doc.source?.url ?? ''}`)
    .digest('hex')
    .slice(0, 12);
  return {
    id: 'vg-' + digest,
    gameKey,
    title,
    lang: typeof doc.lang === 'string' ? doc.lang.slice(0, 12) : 'en',
    source: {
      type: 'shared',
      via: origin,
      license,
      authors: String(doc.source?.authors ?? 'Autores de la guía original'),
      url: typeof doc.source?.url === 'string' && /^https:\/\//.test(doc.source.url) ? doc.source.url : null,
      attribution: String(doc.attribution ?? '').slice(0, 500),
      original: {
        type: String(doc.source?.type ?? 'desconocido'),
        url: typeof doc.source?.url === 'string' ? doc.source.url : null,
        authors: doc.source?.authors ?? null,
        license,
        sitename: doc.source?.sitename ?? null,
        site: doc.source?.site ?? null
      },
      retrievedAt: new Date(now()).toISOString().slice(0, 10)
    },
    sections
  };
}

// Catálogo comunitario: { version, guides: [{ file, title, game, names[], steamAppId?, mameSet?, license, sections }] }.
export function validateCommunityIndex(data) {
  const list = Array.isArray(data?.guides) ? data.guides : [];
  return list.filter(
    (item) =>
      typeof item?.file === 'string' &&
      /^[a-z0-9][a-z0-9._-]{0,120}\.vicioguia\.json$/.test(item.file) &&
      typeof item.title === 'string' &&
      isFreeLicense(item.license)
  );
}

export function matchCommunityGuides(entries = [], game) {
  const names = [game?.name, game?.originalName, game?.arcade?.description].filter(Boolean).map(normalizeTitle);
  const appId = steamAppId(game);
  return entries.filter((entry) => {
    if (appId && Number(entry.steamAppId) === appId) return true;
    if (game?.arcade?.name && entry.mameSet === game.arcade.name) return true;
    const entryNames = [entry.game, ...(Array.isArray(entry.names) ? entry.names : [])]
      .filter(Boolean)
      .map(normalizeTitle);
    return entryNames.some((name) => name && names.includes(name));
  });
}

export function communityFileUrl(file) {
  if (!/^[a-z0-9][a-z0-9._-]{0,120}\.vicioguia\.json$/.test(String(file ?? '')))
    throw new Error('Archivo de guía no válido.');
  return COMMUNITY_BASE_URL + file;
}
