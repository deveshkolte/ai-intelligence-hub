import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { FeedSchema } from '../lib/schema.ts';

const target = process.argv[2] ?? '../data/feed.json';
const fullPath = resolve(process.cwd(), target);
const raw = JSON.parse(readFileSync(fullPath, 'utf8'));
const result = FeedSchema.safeParse(raw);

if (!result.success) {
  console.error(`FEED_SCHEMA_INVALID: ${fullPath}`);
  for (const issue of result.error.issues.slice(0, 10)) {
    console.error(`  - ${issue.path.join('.') || '<root>'}: ${issue.message}`);
  }
  process.exit(1);
}

console.log(
  `FEED_SCHEMA_OK: ${result.data.items.length} items, ${result.data.health.length} sources, generated_at=${result.data.generated_at}`,
);
