const CACHE_KEY = "p26_chelem_weather_v1";
const CACHE_TTL_MS = 30 * 60 * 1000;

const WMO_LABELS = {
  0: "Despejado",
  1: "Mayormente despejado",
  2: "Parcialmente nublado",
  3: "Nublado",
  45: "Neblina",
  51: "Llovizna",
  61: "Lluvia ligera",
  63: "Lluvia",
  80: "Chubascos",
  95: "Tormenta"
};

export async function fetchChelemWeather() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      const cached = JSON.parse(raw);
      if (Date.now() - cached.ts < CACHE_TTL_MS) return cached.data;
    }
  } catch {}

  try {
    const url =
      "https://api.open-meteo.com/v1/forecast?latitude=21.2694&longitude=-89.7442&current=temperature_2m,weather_code&timezone=America%2FMerida";
    const res = await fetch(url);
    if (!res.ok) return null;
    const json = await res.json();
    const cur = json && json.current;
    if (!cur) return null;
    const data = {
      tempC: Math.round(Number(cur.temperature_2m)),
      label: WMO_LABELS[cur.weather_code] || "Brisa marina"
    };
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
    } catch {}
    return data;
  } catch {
    return null;
  }
}
