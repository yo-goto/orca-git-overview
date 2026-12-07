import { rolldown } from 'rolldown';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const keptThemes = /\/(github-dark-default|github-light-default|index)\.m?js$/;

const trim = {
  name: 'trim',
  async resolveId(id, importer) {
    if (id === 'shiki/langs') return here('langs.js');
    if (/^(@pierre\/highlights(\/.*)?)$/.test(id)) return '\0empty';
    if (id.startsWith('@shikijs/langs/') && importer === here('langs.js'))
      return this.resolve(id, here('../node_modules/.pnpm/node_modules/_.js'), { skipSelf: true });
    return null;
  },
  load(id) {
    if (id === '\0empty') return { code: 'module.exports = {};', moduleType: 'js' };
    if (/(@shikijs\/themes|@pierre\/theme)\/dist\/.*\.m?js$/.test(id) && !keptThemes.test(id))
      return 'export default {};';
    return null;
  },
};

const bundle = await rolldown({ input: here('entry.js'), platform: 'browser', plugins: [trim] });
const { output } = await bundle.write({
  file: here('../vendor/pierre-diffs.js'),
  format: 'esm',
  minify: true,
  codeSplitting: false,
  comments: { legal: true },
});
await bundle.close();
console.log('total', Math.round(Buffer.byteLength(output[0].code) / 1024), 'KB');
const by = {};
for (const [f, m] of Object.entries(output[0].modules)) {
  const parts = f.split('node_modules/').pop().split('/');
  const k = parts.slice(0, parts[0].startsWith('@') ? 2 : 1).join('/');
  by[k] = (by[k] ?? 0) + m.renderedLength;
}
for (const [k, v] of Object.entries(by)
  .sort((a, b) => b[1] - a[1])
  .slice(0, 8))
  console.log(Math.round(v / 1024), k);
