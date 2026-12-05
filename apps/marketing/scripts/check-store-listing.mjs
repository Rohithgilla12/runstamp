// Checks the App Store Connect copy in STORE-LISTING.md against Apple's field limits.
import { readFileSync } from 'node:fs';

const md = readFileSync(new URL('../STORE-LISTING.md', import.meta.url), 'utf8');

const LIMITS = { promo: 170, keywords: 100, description: 4000, whatsnew: 4000 };
const BANNED = /strava|android|google play|free\b/i;

let failed = false;
for (const [field, max] of Object.entries(LIMITS)) {
  const match = md.match(new RegExp(`<!-- aso:${field} -->\\n\`\`\`\\n([\\s\\S]*?)\\n\`\`\``));
  if (!match) {
    console.error(`${field}: block not found`);
    failed = true;
    continue;
  }
  const text = match[1];
  const len = [...text].length;
  const problems = [];
  if (len > max) problems.push(`over limit`);
  if (BANNED.test(text)) problems.push(`mentions ${text.match(BANNED)[0]}`);
  if (field === 'keywords' && /,\s|\s,/.test(text)) problems.push('spaces around commas');
  console.log(`${field}: ${len}/${max}${problems.length ? '  FAIL ' + problems.join(', ') : ''}`);
  if (problems.length) failed = true;
}

for (const [label, value, max] of [
  ['name', 'Runstamp', 30],
  ['subtitle', 'Collect a stamp for every run', 30],
]) {
  console.log(`${label}: ${value.length}/${max}`);
  if (value.length > max) failed = true;
}

process.exit(failed ? 1 : 0);
