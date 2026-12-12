export interface CityTimezone {
  label: string;
  offsetMinutes: number;
}

const CITY_TIMEZONE_MAP: Record<string, CityTimezone> = {
  // India (IST = UTC+5:30)
  Delhi: { label: 'IST', offsetMinutes: 330 },
  Mumbai: { label: 'IST', offsetMinutes: 330 },
  Bengaluru: { label: 'IST', offsetMinutes: 330 },
  Chennai: { label: 'IST', offsetMinutes: 330 },

  // Thailand (ICT = UTC+7:00)
  Bangkok: { label: 'ICT', offsetMinutes: 420 },
  Phuket: { label: 'ICT', offsetMinutes: 420 },
  Krabi: { label: 'ICT', offsetMinutes: 420 },

  // Singapore (SGT = UTC+8:00)
  Singapore: { label: 'SGT', offsetMinutes: 480 },

  // Bali (WITA = UTC+8:00)
  Ubud: { label: 'WITA', offsetMinutes: 480 },
  Seminyak: { label: 'WITA', offsetMinutes: 480 },
  Denpasar: { label: 'WITA', offsetMinutes: 480 },

  // Europe winter CET (UTC+1:00)
  Paris: { label: 'CET', offsetMinutes: 60 },
  Interlaken: { label: 'CET', offsetMinutes: 60 },
  Amsterdam: { label: 'CET', offsetMinutes: 60 },
  Zurich: { label: 'CET', offsetMinutes: 60 },
};

export function getCityTimezone(city: string): CityTimezone {
  return CITY_TIMEZONE_MAP[city] ?? { label: 'IST', offsetMinutes: 330 };
}

/**
 * Parses "YYYY-MM-DD HH:mm" or "YYYY-MM-DD" in a fixed UTC offset (minutes)
 * and returns UTC epoch milliseconds.
 */
export function parseLocalDateTimeToUtcMs(
  dateStr: string,
  timeStr: string,
  offsetMinutes: number
): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = (timeStr || '00:00').split(':').map(Number);
  const localAsUtc = Date.UTC(y, m - 1, d, hh || 0, mm || 0, 0, 0);
  return localAsUtc - offsetMinutes * 60_000;
}

/**
 * Formats a UTC epoch ms timestamp in a given UTC offset as "YYYY-MM-DD HH:mm".
 */
export function formatUtcMsInOffset(
  utcMs: number,
  offsetMinutes: number
): { date: string; time: string; dateTime: string } {
  const shifted = new Date(utcMs + offsetMinutes * 60_000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0');
  return {
    date: `${y}-${m}-${d}`,
    time: `${hh}:${mm}`,
    dateTime: `${y}-${m}-${d} ${hh}:${mm}`,
  };
}

export function diffCalendarDays(laterDateStr: string, earlierDateStr: string): number {
  const [y1, m1, d1] = laterDateStr.split('-').map(Number);
  const [y2, m2, d2] = earlierDateStr.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t1 - t2) / 86_400_000);
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function parseRequestIstToUtcMs(requestedAtIst: string): number {
  const [datePart, timePart] = requestedAtIst.trim().split(' ');
  return parseLocalDateTimeToUtcMs(datePart, timePart || '00:00', 330);
}
