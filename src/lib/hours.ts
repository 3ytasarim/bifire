/**
 * Çalışma saatleri: Site Ayarları'ndaki tek metin alanı hem görünür tablonun hem JSON-LD'nin kaynağıdır.
 * Her satır bir kural: "Pazartesi – Cuma: 09.00 – 18.00", "Pazar: Kapalı".
 */
const DAYS = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
const SCHEMA_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const CLOSED = "Kapalı";

/** opens/closes null ise o günler kapalıdır. */
export type HoursRule = { label: string; value: string; days: string[]; opens: string | null; closes: string | null };

const lower = (s: string) => s.trim().toLocaleLowerCase("tr");
const dayIndex = (s: string) => DAYS.findIndex((d) => lower(d) === lower(s));

function parseTime(s: string): string | null {
  const m = s.trim().match(/^([01]?\d|2[0-3])[.:]([0-5]\d)$/);
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : null;
}

/** Biçime uymayan satır ya da iki kez geçen gün varsa null döner (yanlış saat yayınlanmaz). */
export function parseHours(text: string | null | undefined): HoursRule[] | null {
  const lines = (text ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return null;
  const seen = new Set<number>();
  const rules: HoursRule[] = [];
  for (const line of lines) {
    const cut = line.indexOf(":");
    if (cut < 0) return null;
    const range = line.slice(0, cut).split(/[–-]/).map(dayIndex);
    const [from, to = from] = range;
    if (range.length > 2 || from < 0 || to < from) return null;
    for (let i = from; i <= to; i++) {
      if (seen.has(i)) return null;
      seen.add(i);
    }
    const label = from === to ? DAYS[from] : `${DAYS[from]} – ${DAYS[to]}`;
    const days = SCHEMA_DAYS.slice(from, to + 1);
    const value = line.slice(cut + 1).trim();
    if (lower(value) === lower(CLOSED)) {
      rules.push({ label, value: CLOSED, days, opens: null, closes: null });
      continue;
    }
    const times = value.split(/[–-]/).map(parseTime);
    const [opens, closes] = times;
    if (times.length !== 2 || !opens || !closes || closes <= opens) return null;
    rules.push({ label, value: `${opens} – ${closes}`.replaceAll(":", "."), days, opens, closes });
  }
  return rules;
}
