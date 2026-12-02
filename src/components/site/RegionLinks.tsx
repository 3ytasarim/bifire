import Link from "next/link";
import { PROVINCE_NAMES } from "@/content/service-areas/names";
import { routes } from "@/lib/catalog";

/** Rehber, kategori, ürün ve hizmet sayfalarının sonunda il sayfalarına giden kısa bağlantı satırı. */
export function RegionLinks() {
  return (
    <nav aria-labelledby="bolge-baglantilari" className="border-t border-sand bg-white py-12 sm:py-14">
      <div className="shell">
        <p id="bolge-baglantilari" className="text-[11px] font-semibold tracking-[0.2em] text-stone uppercase">
          Şömine hizmet bölgelerimiz
        </p>
        <ul className="mt-4 flex flex-wrap gap-2">
          {PROVINCE_NAMES.map((p) => (
            <li key={p.slug}>
              <Link href={routes.province(p.slug)} prefetch={false} className="inline-flex min-h-11 items-center rounded-full border border-linen bg-paper px-4 text-[14px] font-semibold text-ink transition-colors hover:border-ink">
                {p.name}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}
