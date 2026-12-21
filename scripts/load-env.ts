/** Match Next.js' env-file precedence for scripts run with tsx. Never print values. */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

for (const name of ['.env.local', '.env']) {
  const file = resolve(process.cwd(), name);
  if (existsSync(file)) process.loadEnvFile(file);
}
