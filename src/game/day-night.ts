export type DayPhase = 'DAWN' | 'DAY' | 'DUSK' | 'NIGHT';
export interface TimeOfDay { clock: string; phase: DayPhase; daylight: number; hours: number }
export const DAY_LENGTH = 300;
export const START_HOUR = 17.5;

export function readTimeOverride(value: string | null): number | null {
  if (!value) return null;
  const match = /^(\d{1,2})(?::(\d{2}))?$/.exec(value);
  if (!match) return null;
  const hours = Number(match[1]), minutes = Number(match[2] || 0);
  return hours < 24 && minutes < 60 ? hours + minutes / 60 : null;
}

export function timeAt(elapsed: number, override: number | null = null): TimeOfDay {
  const hours = ((override ?? START_HOUR + elapsed / DAY_LENGTH * 24) % 24 + 24) % 24;
  const smooth = (value: number) => { const t = Math.max(0, Math.min(1, value)); return t * t * (3 - 2 * t); };
  const daylight = smooth((hours - 5) / 3) * (1 - smooth((hours - 18) / 3));
  const phase: DayPhase = hours >= 8 && hours < 18 ? 'DAY' : hours >= 5 && hours < 8 ? 'DAWN' : hours >= 18 && hours < 21 ? 'DUSK' : 'NIGHT';
  // Normalize once in minutes so decimal hour precision cannot lose an exact minute.
  const totalMinutes = Math.floor(hours * 60 + 1e-9) % 1440;
  const whole = Math.floor(totalMinutes / 60), minutes = totalMinutes % 60;
  return { hours, daylight, phase, clock: `${String(whole).padStart(2, '0')}:${String(minutes).padStart(2, '0')}` };
}
