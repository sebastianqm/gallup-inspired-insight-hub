// Live weather for small talk, from the free Open-Meteo service (no key, no Lovable credits). Never blocks a reply for long.
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const WEATHER_Q = /\b(clima|tiempo hace|el tiempo|llover|lluvia|llueve|fr[ií]o|calor|temperatura|weather|rain|raining|temperature|hot|cold|sunny|soleado)\b/i;

const CODES: [number, string, string][] = [[0, "despejado", "clear"], [3, "parcialmente nublado", "partly cloudy"], [48, "con niebla", "foggy"], [57, "con llovizna", "drizzly"], [67, "lluvioso", "rainy"], [77, "con nieve", "snowy"], [82, "con chubascos", "showery"], [86, "con chubascos de nieve", "snow showers"], [99, "con tormenta", "stormy"]];

async function getJson(url: string) {
  const r = await fetch(url, { signal: AbortSignal.timeout(3500) });
  if (!r.ok) throw new Error(String(r.status));
  return r.json() as Promise<Record<string, unknown>>;
}

/** Current weather where the team works, or null if unknown/unavailable. */
export async function teamWeather(teamId: string, lang: "es" | "en") {
  try {
    const { data } = await supabaseAdmin.from("teams").select("location").eq("team_id", teamId).maybeSingle();
    const loc = (data?.location ?? "").trim();
    if (!loc || /remote|hybrid/i.test(loc)) return null;
    const city = loc.split(",")[0]!.trim();
    const g = await getJson(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&name=${encodeURIComponent(city)}&countryCode=US`);
    const hit = (g["results"] as { latitude: number; longitude: number }[] | undefined)?.[0];
    if (!hit) return null;
    const w = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${hit.latitude}&longitude=${hit.longitude}&current=temperature_2m,weather_code&temperature_unit=fahrenheit&daily=temperature_2m_max,temperature_2m_min&forecast_days=1&timezone=auto`);
    const cur = w["current"] as { temperature_2m: number; weather_code: number };
    const day = w["daily"] as { temperature_2m_max: number[]; temperature_2m_min: number[] };
    const sky = CODES.find(([max]) => cur.weather_code <= max) ?? CODES[CODES.length - 1]!;
    return { place: loc, now_f: Math.round(cur.temperature_2m), high_f: Math.round(day.temperature_2m_max[0]!), low_f: Math.round(day.temperature_2m_min[0]!), sky: lang === "es" ? sky[1] : sky[2] };
  } catch { return null; }
}
