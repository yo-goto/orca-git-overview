import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { rolldown } from 'rolldown';

import { SCENARIOS } from './fixtures.ts';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const out = here('./out/');

const bundle = await rolldown({ input: here('entry.ts'), platform: 'browser' });
try {
  mkdirSync(out, { recursive: true });
  await bundle.write({ file: `${out}panel.js`, format: 'iife', codeSplitting: false });
} finally {
  await bundle.close();
}

// The editor entry awaits at the top level, so it is an ES module. Chrome does not load module files
// from file://, so the script goes into the page.
const editor = await rolldown({ input: here('editor-entry.ts'), platform: 'browser' });
try {
  const { output } = await editor.generate({ format: 'esm', codeSplitting: false });
  writeFileSync(
    `${out}editor.html`,
    `<!doctype html><html><head><meta charset="utf-8"><title>editor</title></head><body><script type="module">${output[0].code.replaceAll('</script', '<\\/script')}</script></body></html>\n`,
  );
} finally {
  await editor.close();
}

writeFileSync(
  `${out}panel.html`,
  '<!doctype html><html><head><meta charset="utf-8"><title>panel</title></head><body><script src="panel.js"></script></body></html>\n',
);

writeFileSync(
  `${out}frame.html`,
  `<!doctype html><html><head><meta charset="utf-8"><title>frame</title><style>body { margin:0; display:flex; justify-content:center } iframe { border:0; display:block; flex:none }</style></head><body>
<iframe></iframe>
<script>
const q = new URLSearchParams(location.search);
const f = document.querySelector('iframe');
f.width = q.get('w') ?? '380';
f.height = q.get('h') ?? '900';
f.src = 'panel.html' + location.search;
addEventListener('message', (e) => {
  const pre = document.createElement('pre');
  pre.id = 'dump';
  pre.hidden = true;
  pre.textContent = e.data;
  document.body.append(pre);
});
</script></body></html>
`,
);

const names = Object.keys(SCENARIOS);
const frames = names
  .flatMap((s) =>
    ['dark', 'light'].map(
      (theme) =>
        `<figure><figcaption>${s} · ${theme}</figcaption><iframe src="panel.html?s=${s}&theme=${theme}"></iframe></figure>`,
    ),
  )
  .join('\n');
writeFileSync(
  `${out}index.html`,
  `<!doctype html><html><head><meta charset="utf-8"><title>Panel preview</title><style>
body { margin:16px; font:13px system-ui, sans-serif; background:#888 }
main { display:flex; flex-wrap:wrap; gap:16px }
figure { margin:0 } figcaption { margin-bottom:4px }
iframe { width:var(--w, 380px); height:760px; border:0; resize:horizontal; overflow:auto; display:block }
</style></head><body>
<label>width <input type="range" min="260" max="900" value="380" oninput="document.body.style.setProperty('--w', this.value + 'px')"></label>
<main>
${frames}
</main></body></html>
`,
);
console.log(`built ${out}index.html (${names.length} scenarios)`);
