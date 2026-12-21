const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

export function formatInr(amount: number): string {
  return `₹${inr.format(Math.round(amount))}`;
}

const IST_TIME = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

const IST_DATETIME = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

export function formatIstTime(date: Date): string {
  return IST_TIME.format(date);
}

export function formatIstDateTime(date: Date): string {
  return IST_DATETIME.format(date);
}

/** Hour of day (0-23) in India. */
export function istHour(date: Date = new Date()): number {
  return Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false }).format(date),
  ) % 24;
}

export type MealPeriod = 'breakfast' | 'lunch' | 'snacks' | 'dinner' | 'late-night';

export function mealPeriod(date: Date = new Date()): MealPeriod {
  const h = istHour(date);
  if (h >= 5 && h < 11) return 'breakfast';
  if (h >= 11 && h < 16) return 'lunch';
  if (h >= 16 && h < 19) return 'snacks';
  if (h >= 19 && h < 23) return 'dinner';
  return 'late-night';
}
