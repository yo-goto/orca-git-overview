# Development

[← README](../README.md)

```sh
orca plugin validate .
orca plugin dev watch .     # load into Orca with logs
pnpm install && pnpm run typecheck # also writes the API typings into .orca/
pnpm test                   # Vitest: parsers, layout, validation, panel and editor DOM (happy-dom)
pnpm run lint               # Oxlint with type-aware rules
pnpm run format             # Oxfmt (format:check only reports)
```

`src/core/fileicon/data.ts` is generated. To update the icons, run the generator on a checkout of
`plugins/material-icons` from [stablyai/orca-plugins](https://github.com/stablyai/orca-plugins), passing the commit:

```sh
node tools/gen-fileicons.mjs <orca-plugins>/plugins/material-icons src/core/fileicon/data.ts <commit>
```

It fails if an SVG contains scripts, event handlers or external references.

To regenerate the Pierre diff bundle and its license notices after installing dependencies, run
`node tools/pierre/build.mjs` and commit the updated files in `vendor/`.
The bundle of markdown-it and Pele (the rendered diff) is regenerated the same way with
`node tools/markdown/build.mjs`.

## Anatomy images

[Anatomy of the panel](anatomy.md) numbers the parts of the panel and names them with the words of
`GLOSSARY.md`. It is generated, with its images, by `node tools/preview/anatomy.mjs` (needs Google Chrome).
Run it whenever you want the images brought up to date; nothing fails when they are behind. The table of
parts is `tools/preview/anatomy-parts.ts`, which the tests keep in step with the panel and `GLOSSARY.md`.

