// Builds the package (dist/: ES modules and type declarations), or with "preview" the
// standalone browser bundle behind dev/preview.html.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import process from 'node:process';
import esbuild from 'esbuild';

if (process.argv[2] === 'preview') {
  await esbuild.build({
    entryPoints: ['dev/preview-entry.ts'],
    bundle: true,
    format: 'iife',
    target: 'es2020',
    outfile: 'dev/preview.js',
    logLevel: 'info',
  });
  process.exit(0);
}

fs.rmSync('dist', { recursive: true, force: true });
// one module per entry point; code they share goes into chunks
await esbuild.build({
  entryPoints: ['src/index.ts', 'src/render/index.ts', 'src/player.ts', 'src/toolbar.ts', 'src/editor/index.ts', 'src/templates.ts'],
  outbase: 'src',
  outdir: 'dist',
  bundle: true,
  splitting: true,
  format: 'esm',
  target: 'es2020',
  external: ['lucide'],
  chunkNames: 'chunks/[name]-[hash]',
  logLevel: 'info',
});
execFileSync('npx', ['tsc', '-p', 'tsconfig.build.json'], { stdio: 'inherit' });
