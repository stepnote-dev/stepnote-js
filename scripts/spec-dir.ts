// Where the Stepnote specification lives: STEPNOTE_SPEC, or a sibling checkout of stepnote-spec.
import fs from 'node:fs';
import path from 'node:path';

export const root = path.resolve(import.meta.dirname, '..');
export const specDir = path.resolve(root, process.env.STEPNOTE_SPEC ?? '../stepnote-spec');
export const conformanceDir = path.join(specDir, 'conformance');

if (!fs.existsSync(conformanceDir))
  throw new Error(
    `Stepnote spec not found at ${specDir}. Clone https://github.com/stepnote-dev/stepnote-spec next to this repository, or set STEPNOTE_SPEC to its path.`,
  );
