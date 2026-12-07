// Weather: live conditions from Open-Meteo (free, no key), or a preset. Wind grows with height and
// gusts are smooth random turbulence around it.
import { V3, clamp } from './math';

export type WeatherMode = 'live' | 'calm' | 'breezy' | 'stormy';
export const WEATHER_NAMES: Record<WeatherMode, string> = { live: '🌍 Live weather', calm: '☀️ Calm', breezy: '🍃 Breezy', stormy: '⛈️ Stormy' };

export interface Weather {
  /** Wind at 10 m: speed (m/s) and the direction it blows FROM (degrees true). */
  speed: number; from: number; gust: number;
  /** Temperature at the ground, °C, and the ground height it was measured at. */
  temp: number; elev: number;
  /** Dew point, °C, when known (sets the cloud base). */
  dew?: number;
  cloud: number; text: string; live: boolean;
}

const CODES: Record<number, string> = {
  0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Freezing fog',
  51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain',
  66: 'Freezing rain', 67: 'Freezing rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains',
  80: 'Showers', 81: 'Showers', 82: 'Violent showers', 85: 'Snow showers', 86: 'Snow showers',
  95: 'Thunderstorm', 96: 'Thunderstorm, hail', 99: 'Thunderstorm, hail',
};

export function preset(mode: Exclude<WeatherMode, 'live'>, elev = 0): Weather {
  if (mode === 'calm') return { speed: 0, from: 0, gust: 0, temp: 15, elev, cloud: 0, text: 'Calm', live: false };
  if (mode === 'breezy') return { speed: 7, from: 250, gust: 11, temp: 15, dew: 6, elev, cloud: 35, text: 'Breezy', live: false };
  return { speed: 14, from: 220, gust: 24, temp: 12, dew: 9, elev, cloud: 90, text: 'Stormy', live: false };
}

export async function fetchLive(lat: number, lon: number): Promise<Weather | null> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}`
    + '&current=temperature_2m,dew_point_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,cloud_cover,weather_code&wind_speed_unit=ms';
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const j = await r.json();
    const c = j.current;
    return {
      speed: c.wind_speed_10m, from: c.wind_direction_10m, gust: Math.max(c.wind_gusts_10m, c.wind_speed_10m),
      temp: c.temperature_2m, dew: c.dew_point_2m, elev: j.elevation ?? 0, cloud: c.cloud_cover, text: CODES[c.weather_code as number] ?? 'Unknown', live: true,
    };
  } catch {
    return null;
  }
}

/** Smooth noise: a sum of a few sine waves with odd periods, about -1..1. */
const noise = (t: number, seed: number) => (Math.sin(t * 0.63 + seed) + Math.sin(t * 1.71 + seed * 2.3) * 0.6 + Math.sin(t * 3.9 + seed * 4.1) * 0.3) / 1.9;

/** Wind (NED, the way the air moves) at a height above ground and a moment in time. */
export function windAt(w: Weather, agl: number, t: number): V3 {
  const grow = clamp(Math.pow(Math.max(agl, 1) / 10, 0.14), 0.6, 1.7);
  const base = w.speed * grow;
  const turb = Math.max(0, w.gust - w.speed) * 0.45 * (agl < 1000 ? 1 : 0.6);
  const to = ((w.from + 180) * Math.PI) / 180;
  return [
    Math.cos(to) * base + turb * noise(t, 1.3),
    Math.sin(to) * base + turb * noise(t, 7.1),
    turb * 0.35 * noise(t * 1.4, 3.7),
  ];
}

/** Temperature difference from the standard atmosphere, for air density. */
export const deltaT = (w: Weather) => w.temp - (15 - 0.0065 * w.elev);
