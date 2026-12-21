/** Scan tracked source and every reachable Git blob without printing matched secrets. */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const patterns = [
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /\bAIza[0-9A-Za-z_-]{30,}\b/,
  /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/,
  /\b(?:sk-(?:proj-|or-v1-)?[A-Za-z0-9_-]{24,}|gsk_[A-Za-z0-9]{30,})\b/,
  /postgres(?:ql)?:\/\/[^\s:@/]+:[^\s@/]+@[^\s/]+/,
];
let problems = 0;
const check = (label: string, value: string) => {
  if (patterns.some((pattern) => pattern.test(value))) {
    console.error(`Potential secret in ${label}; inspect locally (value redacted).`);
    problems++;
  }
};

const files = git('ls-files', '-z').split('\0').filter(Boolean);
for (const file of files) {
  if (/^\.env(?:\.|$)/.test(file) && file !== '.env.example') {
    console.error(`Environment file tracked: ${file}`);
    problems++;
  }
  check(file, readFileSync(file, 'utf8'));
}

const objects = git('rev-list', '--objects', '--all').trim().split('\n').filter(Boolean);
const paths = new Map(objects.map((line) => {
  const [oid, ...parts] = line.split(' ');
  return [oid, parts.join(' ')];
}));
const batch = execFileSync('git', ['cat-file', '--batch'], {
  input: [...paths.keys()].join('\n') + '\n', maxBuffer: 64 * 1024 * 1024,
});
let offset = 0;
let blobs = 0;
while (offset < batch.length) {
  const end = batch.indexOf(10, offset);
  const [oid, type, sizeText] = batch.subarray(offset, end).toString().split(' ');
  const size = Number(sizeText);
  if (!Number.isFinite(size)) throw new Error('Unexpected Git batch output');
  offset = end + 1;
  if (type === 'blob') {
    check(`history blob ${oid.slice(0, 12)} (${paths.get(oid)})`, batch.subarray(offset, offset + size).toString());
    blobs++;
  }
  offset += size + 1;
}
console.log(`Checked ${files.length} tracked files and ${blobs} history blobs; ${problems} potential secrets.`);
console.log('Pattern-based check; not an exhaustive audit.');
if (problems) process.exitCode = 1;
