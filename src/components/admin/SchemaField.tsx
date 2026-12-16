import { Section, TextArea } from "@/components/admin/fields";

/** Blog ve kategori formlarındaki "Ek schema (JSON-LD)" alanı. */
export function SchemaField({ defaultValue, auto }: { defaultValue?: string | null; auto: string }) {
  return (
    <Section
      title="Ek schema (JSON-LD)"
      description={`Bu sayfa şunları zaten otomatik üretir: ${auto}. Buraya yalnızca ek türler girin (ör. HowTo, VideoObject); otomatik üretilen türler girilirse kayıt reddedilir.`}
    >
      <TextArea
        name="schemaJsonLd"
        label="Schema kodu"
        rows={10}
        spellCheck={false}
        defaultValue={defaultValue ?? ""}
        placeholder={`<script type="application/ld+json">\n{\n  "@context": "https://schema.org",\n  "@type": "HowTo",\n  ...\n}\n</script>`}
        style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", fontSize: 13 }}
        hint="JSON veya <script type=&quot;application/ld+json&quot;> bloğu yapıştırabilirsiniz; kayıtta doğrulanır, hatalıysa kaydedilmez. İçerik editörünün HTML modunda yapıştırılan schema kodu da otomatik olarak buraya taşınır."
      />
    </Section>
  );
}
