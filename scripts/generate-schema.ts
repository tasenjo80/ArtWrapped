import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { CONFIG_SCHEMA_URL, configSchema } from '@artwrapped/config';

const schema = z.toJSONSchema(configSchema, {
  target: 'draft-2020-12',
  io: 'input',
});

const document = {
  $id: CONFIG_SCHEMA_URL,
  title: 'ArtWrapped config',
  description:
    'The full ArtWrapped config file. Defaults are filled on load, so every field is optional.',
  ...schema,
};

const outputPath = path.join(process.cwd(), 'docs', 'schema', 'config.schema.json');
await mkdir(path.dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
console.log(`Wrote ${path.relative(process.cwd(), outputPath)}`);
