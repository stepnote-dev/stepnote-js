# @stepnote/core

The JavaScript implementation of [Stepnote](https://github.com/stepnote-dev/stepnote-spec), a
plain-text notation for dance footwork. It reads Stepnote blocks and turns them into footprint
diagrams, movement paths, timelines, step tables, animated playback and floor plans, and it
has graphical editors for figures and routines.

The [Dance Step](https://github.com/stepnote-dev/obsidian-dance-step) plugin for Obsidian is
built on it.

```stepnote
figure: Closed change (RF)
dance: waltz
timing: 1 2 3
---
1 RF fwd
2 LF fs
3 RF close
```

## Install

```bash
npm install @stepnote/core
```

## Use

```ts
import { build } from '@stepnote/core';
import { DEFAULT_RENDER_OPTIONS, effectiveOptions, mount, renderModel, toHTML } from '@stepnote/core/render';
import { mountPlayer } from '@stepnote/core/player';
import '@stepnote/core/styles.css';

const model = build(source, {}, { couple: true });
const view = renderModel(model, effectiveOptions(model, DEFAULT_RENDER_OPTIONS));

// in a browser: mount it and add playback controls
const host = document.createElement('div');
host.className = 'stepnote-block';
mount(view, host);
const player = mountPlayer(host, model, { speed: 0.5, sound: false });

// or anywhere, including Node: serialise it
const html = toHTML(view);
```

| Entry point                 | What it holds                                                           | Needs a DOM |
| --------------------------- | ----------------------------------------------------------------------- | ----------- |
| `@stepnote/core`            | parser, model builder, diagnostics, link lookup (`NoteLibrary`)         | no          |
| `@stepnote/core/render`     | views as a small virtual-DOM tree: `renderModel`, `toHTML`, `mount`     | `mount` only |
| `@stepnote/core/player`     | animated playback with a metronome                                      | yes         |
| `@stepnote/core/toolbar`    | the per-block toolbar (mode and View menus)                             | yes         |
| `@stepnote/core/editor`     | `StepEditor`, `RoutineEditor`, and `SourceDoc`, the text model they edit | the editors |
| `@stepnote/core/templates`  | basic figures for each dance, as Stepnote text                          | no          |
| `@stepnote/core/styles.css` | styles for everything above, scoped under `.stepnote-block`             | n/a         |

Links between figures (`[[Waltz turns#Natural turn]]`) are resolved through a `FigureSource`:
give `build` a `NoteLibrary` of your notes, or `makeLibrary` over a list of blocks.

The styles read a host's theme through CSS variables when they exist (`--text-normal`,
`--background-primary`, `--interactive-accent` and so on, the names Obsidian uses) and fall
back to a light theme.

The [syntax guide](docs/syntax.md) walks through the notation, and
[examples](docs/examples.md) has figures from waltz to line dance.

## Develop

```bash
npm install
```

```bash
npm test           # unit tests, conformance suite, and every docs example
```

The conformance suite comes from
[stepnote-spec](https://github.com/stepnote-dev/stepnote-spec), cloned next to this repository
(`../stepnote-spec`). Set `STEPNOTE_SPEC` to use a checkout somewhere else.

```bash
npm run build      # dist/: ES modules and type declarations
```

```bash
npm run check      # Biome lint, format and import order
```

```bash
npm run preview    # build dev/preview.html: every example rendered in a plain browser page
```

Layout:

```
src/core/       parser, model, and link lookup (no DOM, no dependencies; runs in Node or a browser)
src/render/     views as a small virtual-DOM tree (mounted with the DOM API, or serialised)
src/player.ts   playback
src/toolbar.ts  block toolbar
src/editor/     graphical step and routine editors
docs/           notation guide and examples
examples/notes  linked sample notes, used by the tests and the preview
```

## Release

Set the version and push its tag; the [publish workflow](.github/workflows/publish.yml) tests
the package and publishes it to npm through trusted publishing, with provenance. The one-time
setup is in [RELEASING.md](RELEASING.md).

```bash
npm version 0.1.1
```

```bash
git push origin main v0.1.1
```

## Licence

[AGPL-3.0-only](LICENSE)
