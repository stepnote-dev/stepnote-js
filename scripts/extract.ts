const FENCE = /^(```|~~~)[ \t]*stepnote[^\n]*\n([\s\S]*?)^\1[ \t]*$/gm;
export function extractBlocks(text: string): string[] {
  const out: string[] = [];
  for (const m of text.replace(/\r/g, '').matchAll(FENCE)) out.push(m[2]);
  return out;
}
