/**
 * Yönetim panelinden girilen ek schema (JSON-LD) kodu.
 *
 * Kullanıcı ya saf JSON ya da `<script type="application/ld+json">…</script>` bloklarını yapıştırabilir;
 * içerik editörünün HTML modunda yapıştırılan bloklar da buraya taşınır (sanitize-html script'i siler).
 * Saklanan değer her zaman geçerli, girintili JSON'dur (tek nesne veya nesne dizisi).
 */

export const JSON_LD_MAX = 50_000;

const SCRIPT_RE = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script\s*>/gi;

type Node = Record<string, unknown>;
export type JsonLdResult = { ok: true; nodes: Node[] } | { ok: false; error: string };

/** HTML içindeki JSON-LD script bloklarını ayırır; kalan HTML ve blok gövdelerini döndürür. */
export function extractJsonLdScripts(html: string): { html: string; blocks: string[] } {
  const blocks: string[] = [];
  const rest = html.replace(SCRIPT_RE, (_m, body: string) => {
    blocks.push(decodeEntities(body));
    return "";
  });
  return { html: rest, blocks };
}

/** Editörün HTML modunda yazılan kod `&quot;` gibi kaçışlarla gelebilir. */
function decodeEntities(s: string): string {
  return s.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
}

/** Metni (saf JSON veya script blokları) doğrular ve schema düğümlerine çevirir. */
export function parseJsonLd(raw: string): JsonLdResult {
  const text = raw.trim();
  if (!text) return { ok: true, nodes: [] };
  if (text.length > JSON_LD_MAX) return { ok: false, error: `Schema kodu en fazla ${JSON_LD_MAX.toLocaleString("tr-TR")} karakter olabilir.` };
  const { html, blocks } = extractJsonLdScripts(text);
  const sources = blocks.length ? blocks : [text];
  if (blocks.length && html.trim()) return { ok: false, error: "Yalnızca JSON-LD kodu girin; script bloklarının dışında başka içerik var." };
  const nodes: Node[] = [];
  for (const src of sources) {
    let value: unknown;
    try {
      value = JSON.parse(src.trim());
    } catch (e) {
      return { ok: false, error: `Geçerli bir JSON değil: ${(e as Error).message}` };
    }
    for (const item of Array.isArray(value) ? value : [value]) {
      if (!item || typeof item !== "object" || Array.isArray(item)) return { ok: false, error: "Her schema öğesi bir JSON nesnesi ({ … }) olmalı." };
      const n = item as Node;
      if (!("@type" in n) && !("@graph" in n)) return { ok: false, error: "Her schema öğesinde \"@type\" (veya \"@graph\") bulunmalı." };
      nodes.push(n);
    }
  }
  return { ok: true, nodes };
}

/** Düğümleri saklama biçimine çevirir (boşsa null). */
export function formatJsonLd(nodes: Node[]): string | null {
  if (!nodes.length) return null;
  return JSON.stringify(nodes.length === 1 ? nodes[0] : nodes, null, 2);
}

/** Sitede basmak için: saklanan değeri okur; bozuksa hiçbir şey basılmaz. */
export function storedJsonLd(stored: string | null | undefined): Node[] {
  if (!stored) return [];
  const r = parseJsonLd(stored);
  return r.ok ? r.nodes.map((n) => ("@context" in n ? n : { "@context": "https://schema.org", ...n })) : [];
}

/** Sayfa türüne göre sitenin zaten otomatik ürettiği schema türleri (ek alana girilirse çakışır). */
export const AUTO_SCHEMA_TYPES = {
  common: ["Organization", "LocalBusiness", "HomeAndConstructionBusiness", "WebSite"],
  post: ["WebPage", "BreadcrumbList", "Article", "BlogPosting", "NewsArticle", "FAQPage"],
  category: ["WebPage", "CollectionPage", "BreadcrumbList", "ItemList", "FAQPage"],
} as const;

function flatten(nodes: Node[]): Node[] {
  return nodes.flatMap((n) => (Array.isArray(n["@graph"]) ? flatten(n["@graph"] as Node[]) : [n]));
}

/**
 * Site zaten aynı türü (veya aynı @id'yi) üretiyorsa ek schema reddedilir: çift FAQPage Search Console'da
 * hata verir, aynı @id ile çelişen değerler Google'ın birleştirdiği varlığı bozar.
 */
export function rejectAutoSchema(nodes: Node[], page: "post" | "category"): string | null {
  const blocked = new Set<string>([...AUTO_SCHEMA_TYPES.common, ...AUTO_SCHEMA_TYPES[page]]);
  const clash = new Set<string>();
  for (const n of flatten(nodes)) {
    for (const t of [n["@type"]].flat()) if (typeof t === "string" && blocked.has(t)) clash.add(t);
    const id = typeof n["@id"] === "string" ? n["@id"] : "";
    if (/#(organization|website|webpage|breadcrumb|itemlist|faq|primaryimage|article|logo)$/i.test(id)) clash.add(`@id ${id.replace(/^.*#/, "#")}`);
  }
  if (!clash.size) return null;
  return `Bu sayfa şu schema'ları zaten otomatik üretiyor: ${[...clash].join(", ")}. Bunları kaldırıp yalnızca ek türleri girin (ör. HowTo, VideoObject); aynı tür ikinci kez basılırsa Google'da hata/çakışma oluşur.`;
}

/**
 * Formdaki schema alanı + içerik editörüne yapıştırılmış ld+json bloklarını birleştirip doğrular.
 * Dönüş: saklanacak değer ve script'lerden arındırılmış içerik HTML'i; ya da alan hatası.
 */
export function collectSchemaInput(rawField: string, contentHtml: string, page: "post" | "category"):
  | { ok: true; schemaJsonLd: string | null; contentHtml: string }
  | { ok: false; field: "schemaJsonLd" | "content"; error: string } {
  const moved = extractJsonLdScripts(contentHtml);
  const fromField = parseJsonLd(rawField);
  if (!fromField.ok) return { ok: false, field: "schemaJsonLd", error: fromField.error };
  const fromContent = parseJsonLd(moved.blocks.map((b) => `<script type="application/ld+json">${b}</script>`).join(""));
  if (!fromContent.ok) return { ok: false, field: "content", error: `İçerikteki schema kodu: ${fromContent.error}` };
  const nodes = [...fromField.nodes, ...fromContent.nodes];
  const dup = rejectAutoSchema(nodes, page);
  if (dup) return { ok: false, field: fromField.nodes.length ? "schemaJsonLd" : "content", error: dup };
  return { ok: true, schemaJsonLd: formatJsonLd(nodes), contentHtml: moved.html };
}
