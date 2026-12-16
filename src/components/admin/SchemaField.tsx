"use client";

import { useRef, useState } from "react";
import { useMarkDirty } from "@/components/admin/AdminForm";
import { Section, TextArea } from "@/components/admin/fields";

const mono = { fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", fontSize: 13 } as const;

/**
 * Blog ve kategori formlarındaki schema alanı. Sayfanın şu an otomatik ürettiği schema salt okunur
 * gösterilir; "Düzenlemek için kopyala" ile düzenlenebilir alana aktarılır. Kaydedilen koddaki her tür
 * sitede otomatik karşılığının yerine geçer (src/lib/seo/page-schema.ts → mergeSchema).
 */
export function SchemaField({ defaultValue, preview }: { defaultValue?: string | null; preview?: string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const markDirty = useMarkDirty();
  const [copied, setCopied] = useState(false);

  function copyToField() {
    const ta = ref.current?.querySelector<HTMLTextAreaElement>('textarea[name="schemaJsonLd"]');
    if (!ta || !preview) return;
    if (ta.value.trim() && !window.confirm("Schema kutusundaki mevcut kodun yerine otomatik schema yazılsın mı?")) return;
    ta.value = preview;
    markDirty();
    setCopied(true);
    ta.focus();
  }

  return (
    <Section
      title="Schema (JSON-LD)"
      description="Sayfanın schema’sı otomatik üretilir. Değiştirmek için mevcut kodu aşağıdaki kutuya kopyalayıp düzenleyin ve kaydedin: kutudaki her tür (ör. FAQPage, BreadcrumbList) sayfada otomatik halinin yerine geçer, yeni türler (ör. HowTo) eklenir. Kutuyu boşaltırsanız her şey yeniden otomatiğe döner."
    >
      <div ref={ref} className="space-y-5">
        {preview ? (
          <details className="border border-neutral-200 bg-neutral-50">
            <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-neutral-800">Sayfanın şu anki otomatik schema’sı</summary>
            <div className="space-y-3 border-t border-neutral-200 p-4">
              <textarea readOnly value={preview} rows={14} aria-label="Otomatik schema (salt okunur)" className="block w-full resize-y border border-neutral-200 bg-white px-3 py-2 text-neutral-700" style={mono} />
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={copyToField} className="min-h-11 bg-ink px-4 text-sm text-white">
                  Düzenlemek için kutuya kopyala
                </button>
                {copied ? <span className="text-sm text-emerald-700">Kopyalandı — düzenleyip kaydedin.</span> : null}
              </div>
              <p className="text-xs text-neutral-500">
                Kurum (Organization) ve WebSite bilgisi tüm sayfalarda ayrıca üretilir; burada görünmez ve buradan değiştirilemez. Kopyalayıp kaydettiğiniz türler artık otomatik güncellenmez (ör. içerikteki SSS değişirse ya da ürün eklenirse); otomatiğe döndürmek için o türü kutudan silin.
              </p>
            </div>
          </details>
        ) : null}
        <TextArea
          name="schemaJsonLd"
          label="Düzenlenmiş / ek schema kodu"
          rows={12}
          spellCheck={false}
          defaultValue={defaultValue ?? ""}
          placeholder={`<script type="application/ld+json">\n{\n  "@context": "https://schema.org",\n  "@type": "HowTo",\n  ...\n}\n</script>`}
          style={mono}
          hint="JSON veya <script type=&quot;application/ld+json&quot;> bloğu yapıştırabilirsiniz; kayıtta doğrulanır, hatalıysa kaydedilmez. İçerik editörünün HTML modunda yapıştırılan schema kodu da otomatik olarak buraya taşınır."
        />
      </div>
    </Section>
  );
}
