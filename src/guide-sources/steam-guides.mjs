// Solo se muestran títulos y enlaces públicos. El contenido sigue en Steam.
import { decodeEntities } from '../guide-sanitize.mjs';
import { steamAppIdFor } from './links.mjs';

export async function steamGuides(game, { fetchImpl = globalThis.fetch, offline = false } = {}) {
  const id = steamAppIdFor(game);
  if (!id) throw Error('El juego no tiene identificador de Steam.');
  if (offline) throw Error('Necesitás conexión para buscar en Steam.');
  const url = new URL('https://steamcommunity.com/app/' + id + '/guides/');
  url.search = new URLSearchParams({ browsefilter: 'toprated', 'requiredtags[]': 'Walkthroughs', l: 'spanish' });
  const response = await fetchImpl(url.href, { signal: AbortSignal.timeout(15000), redirect: 'error' });
  if (!response.ok) throw Error('Steam no pudo devolver las guías. Volvé a intentar.');
  const html = await response.text();
  const pages = new Map();
  for (const [, attrs, inner] of html.matchAll(/<a\b([^>]*\bdata-publishedfileid="\d+"[^>]*)>([\s\S]*?)<\/a>/gi)) {
    const file = attrs.match(/\bdata-publishedfileid="(\d+)"/i)?.[1];
    const title = inner.match(/<div\b[^>]*class="workshopItemTitle"[^>]*>([\s\S]*?)<\/div>/i)?.[1];
    if (!file || !title || attrs.match(/\bdata-appid="(\d+)"/i)?.[1] !== id) continue;
    const text = decodeEntities(title.replace(/<[^>]*>/g, ''))
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 180);
    if (text) pages.set(file, { title: text, url: 'https://steamcommunity.com/sharedfiles/filedetails/?id=' + file });
  }
  return { pages: [...pages.values()].sort((a, b) => score(b.title) - score(a.title)).slice(0, 10), url: url.href };
}
function score(title) {
  return (
    (/walkthrough|paso a paso|complete guide|guía completa|story|misiones/i.test(title) ? 5 : 0) +
    (/español|castellano|guía/i.test(title) ? 3 : 0)
  );
}
