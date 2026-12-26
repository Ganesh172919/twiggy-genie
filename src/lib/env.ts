/** Runtime configuration. Read lazily so tests and scripts can set process.env first. */

function num(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export const env = {
  /** How much faster than real time the order simulator runs. */
  simSpeed: () => num('ORDER_SIM_SPEED', 5, 0.1, 600),
  confirmationTtlSeconds: () => num('CONFIRMATION_TTL_SECONDS', 600, 30, 3600),
  evalTokenEnabled: () => (process.env.EVAL_TOKEN_ENABLED ?? 'true').toLowerCase() !== 'false',
  evalTokenTtlDays: () => num('EVAL_TOKEN_TTL_DAYS', 30, 1, 90),
  apiTokenTtlDays: () => num('API_TOKEN_TTL_DAYS', 90, 1, 365),
  sessionTtlDays: () => num('SESSION_TTL_DAYS', 30, 1, 90),
  genieModel: () => process.env.GENIE_MODEL || 'google:gemini-3.5-flash-lite',
  genieModelIntervalMs: () => num('GENIE_MIN_MODEL_INTERVAL_MS', 5000, 0, 60000),
  genieMaxSteps: () => num('GENIE_MAX_STEPS', 12, 2, 30),
  isProduction: () => process.env.NODE_ENV === 'production',
};
