// Regenerates the spec repo's conformance/*.ast.json and *.model.json from the reference implementation.
// Review the diff before committing: these files define correct behaviour.
import fs from 'node:fs';
import path from 'node:path';
import { astOf, modelOf } from './conformance-lib';
import { conformanceDir } from './spec-dir';

const dir = conformanceDir;
for (const f of fs
  .readdirSync(dir)
  .filter((f) => f.endsWith('.stepnote'))
  .sort()) {
  const src = fs.readFileSync(path.join(dir, f), 'utf8');
  const base = path.join(dir, f.replace(/\.stepnote$/, ''));
  const ast = astOf(src);
  fs.writeFileSync(base + '.ast.json', JSON.stringify(ast, null, 2) + '\n');
  if (ast.kind === 'figure') fs.writeFileSync(base + '.model.json', JSON.stringify(modelOf(src), null, 2) + '\n');
  console.log('wrote', f);
}
