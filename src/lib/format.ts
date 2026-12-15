// pt-BR display helpers. Times are shown in Brasília time, whatever the server's timezone.
const TZ = "America/Sao_Paulo";

export function formatDateTime(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: TZ });
}

export function formatDate(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: TZ });
}

export function formatScore(gf: number | null, ga: number | null) {
  return gf == null || ga == null ? "— x —" : `${gf} x ${ga}`;
}

export const RESULT_LABEL: Record<string, string> = { W: "V", D: "E", L: "D" };

// 4.25 -> "4,3"
export const formatDecimal = (value: number) => value.toFixed(1).replace(".", ",");
