/**
 * Metin içi iç bağlantı motoru (saf fonksiyonlar). Metnin tek harfini değiştirmez; yalnızca paragraf ve madde
 * içindeki ifadeleri <a> ile sarar. Başlıklara, mevcut bağlantılara, tablolara, SSS / kaynak / ilgili rehber
 * bölümlerine dokunmaz. Bir hedefe sayfada bir kez, bir paragrafa bir bağlantı.
 */
export type LinkKind = "guide" | "category" | "page";
export type LinkEntry = { phrase: string; href: string; kind: LinkKind; rare?: boolean };
export type LinkOptions = {
  /** Sayfanın kendi adresi ve bağlantı verilmemesi gereken eşdeğer adresler. */
  self: string[];
  /** Öncelikli hedefler (ör. yazının ilgili rehberleri). */
  prefer?: string[];
  limits?: Partial<Record<LinkKind, number>>;
};

const LIMITS: Record<LinkKind, number> = { guide: 4, category: 2, page: 2 };
/** Bir başlık altındaki en fazla bağlantı (bağlantılar sayfaya yayılsın). */
const PER_SECTION = 2;
const SKIP_SECTION = /s(ı|i)k sorulan|rehber(i|in)den ilgili|kaynak/i;

type Match = { block: number; section: number; start: number; end: number; entry: LinkEntry };
type Block = { text: string; section: number };

const isLetter = (c: string | undefined) => Boolean(c && /[\p{L}\p{N}]/u.test(c));

/** Düz metindeki sözlük ifadeleri; aynı yerde en uzun ifade kazanır. tr küçük harf dönüşümü uzunluğu korur. */
function findMatches(text: string, entries: LinkEntry[]): Omit<Match, "block" | "section">[] {
  const low = text.toLocaleLowerCase("tr");
  if (low.length !== text.length) return [];
  const found: Omit<Match, "block" | "section">[] = [];
  for (const entry of entries) {
    for (let i = low.indexOf(entry.phrase); i >= 0; i = low.indexOf(entry.phrase, i + 1)) {
      if (isLetter(low[i - 1])) continue;
      // Çekim eki: kelimenin sonuna kadar tamamla ("bacası" → "bacasının", "showroom" → "showroom'da").
      const suffix = /^\p{L}*(?:['’]\p{L}+)?/u.exec(low.slice(i + entry.phrase.length))![0];
      if (suffix.length > 8) continue;
      found.push({ start: i, end: i + entry.phrase.length + suffix.length, entry });
    }
  }
  found.sort((a, b) => b.entry.phrase.length - a.entry.phrase.length || a.start - b.start);
  const kept: typeof found = [];
  for (const m of found) if (!kept.some((k) => m.start < k.end && k.start < m.end)) kept.push(m);
  return kept;
}

/** Metin parçalarında hangi ifadenin nereye bağlanacağını seçer (belirlenimci: aynı metin → aynı sonuç). */
function choose(blocks: Block[], entries: LinkEntry[], taken: Set<string>, opts: LinkOptions): Match[] {
  const limits = { ...LIMITS, ...opts.limits };
  const prefer = new Set(opts.prefer ?? []);
  const all: Match[] = blocks.flatMap((b, block) => findMatches(b.text, entries).map((m) => ({ ...m, block, section: b.section })));
  // Bu sayfada az geçen ifade o paragrafın konusunu daha iyi anlatır; ilgili rehberler öne alınır.
  const freq = new Map<string, number>();
  for (const m of all) freq.set(m.entry.href, (freq.get(m.entry.href) ?? 0) + 1);
  const score = (m: Match) => (prefer.has(m.entry.href) ? 60 : 0) + (m.entry.rare ? 80 : 0) + m.entry.phrase.length - Math.min(freq.get(m.entry.href)!, 8) / 10;
  all.sort((a, b) => score(b) - score(a) || a.block - b.block || a.start - b.start);

  const count: Record<LinkKind, number> = { guide: 0, category: 0, page: 0 };
  const usedBlocks = new Set<number>();
  const perSection = new Map<number, number>();
  const out: Match[] = [];
  for (const m of all) {
    const { href, kind } = m.entry;
    if (taken.has(href) || usedBlocks.has(m.block) || count[kind] >= limits[kind] || (perSection.get(m.section) ?? 0) >= PER_SECTION) continue;
    taken.add(href);
    usedBlocks.add(m.block);
    count[kind]++;
    perSection.set(m.section, (perSection.get(m.section) ?? 0) + 1);
    out.push(m);
  }
  return out;
}

/** Zengin metin HTML'i: <p> ve <li> içindeki düz metne bağlantı ekler. */
export function linkHtml(html: string, entries: LinkEntry[], opts: LinkOptions): string {
  const taken = new Set([...opts.self, ...[...html.matchAll(/<a\b[^>]*href="([^"#?]*)/g)].map((m) => m[1]!)]);
  const tokens = html.split(/(<[^>]+>)/);
  const blocks: (Block & { token: number })[] = [];
  let section = 0;
  let heading = "";
  let inHeading = false;
  let inText = 0;
  let blocked = 0;
  let skip = false;
  tokens.forEach((t, token) => {
    const tag = /^<(\/?)([a-z][a-z0-9]*)/i.exec(t);
    if (!tag) {
      if (inHeading) heading += t;
      else if (inText && !blocked && !skip && t.trim()) blocks.push({ text: t, section, token });
      return;
    }
    const close = Boolean(tag[1]);
    const name = tag[2]!.toLowerCase();
    if (name === "h2") {
      inHeading = !close;
      if (close) skip = SKIP_SECTION.test(heading);
      else {
        section++;
        heading = "";
      }
    } else if (/^(h3|h4|a|table|blockquote)$/.test(name)) blocked = Math.max(0, blocked + (close ? -1 : 1));
    else if (name === "p" || name === "li") inText = Math.max(0, inText + (close ? -1 : 1));
  });
  for (const m of choose(blocks, entries, taken, opts)) {
    const b = blocks[m.block]!;
    tokens[b.token] = `${b.text.slice(0, m.start)}<a href="${m.entry.href}">${b.text.slice(m.start, m.end)}</a>${b.text.slice(m.end)}`;
  }
  return tokens.join("");
}

export type TextPart = string | { text: string; href: string };

/** Düz metin paragrafları (bölge sayfaları): paragraf → parçalar. `section` aynı başlık altındakileri gruplar. */
export function linkParagraphs(blocks: Block[], entries: LinkEntry[], opts: LinkOptions): TextPart[][] {
  const out: TextPart[][] = blocks.map((b) => [b.text]);
  for (const m of choose(blocks, entries, new Set(opts.self), opts)) {
    const t = blocks[m.block]!.text;
    out[m.block] = [t.slice(0, m.start), { text: t.slice(m.start, m.end), href: m.entry.href }, t.slice(m.end)];
  }
  return out;
}
