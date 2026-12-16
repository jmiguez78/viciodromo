// Una página de una wiki no implica que haya instrucciones para terminar el juego.
const draft =
  /\b(?:stub|stubs|under construction|work in progress|esbozo|en construcción|artículo incompleto|section is incomplete|missing information)\b|perfect_stub_article/i;
const walkthrough = /\b(?:walkthroughs?|step.by.step|gu[ií]a paso a paso|recorrido completo|soluci[oó]n completa)\b/i;
const redLink = /(?:\/|%2f)walkthrough[^"'<>\s)]*redlink=1/i;
export function classifyWiki(title, content = '') {
  const text = String(content);
  const plain = text
    .replace(/<[^>]*>/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (redLink.test(text) || draft.test(plain) || /(?:class|alt)=["'][^"']*\bstub\b/i.test(text)) return 'incomplete';
  if (!plain) return 'reference';
  const headings = [...text.matchAll(/<h([1-4])\b[^>]*>([\s\S]*?)<\/h\1>/gi)].map((m) => m[2].replace(/<[^>]*>/g, ''));
  if (walkthrough.test(title) || headings.some((h) => walkthrough.test(h))) return 'walkthrough';
  return 'reference';
}

export function savedQuality(item) {
  if (!['strategywiki', 'fandom'].includes(item?.source?.type)) return 'guide';
  if (item.quality) return item.quality;
  // Las guías guardadas antes de 0.50 no tenían clasificación.
  const sections = item.sections ?? [];
  const body = sections.map((s) => s.solution).join('\n');
  return classifyWiki(item.source.pageTitle ?? item.title, body);
}

export function cleanWikiMarkdown(text) {
  return String(text ?? '')
    .replace(/\[[^\]\n]*\]\(https?:\/\/[^)\s]*[?&](?:veaction=edit|action=edit|redlink=1)\b[^)\s]*\)/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
