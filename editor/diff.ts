// Editor di sola lettura per i file `.gitdiff` generati dal worker: diff affiancato.
// Il file contiene JSON { title, file, diff } con `diff` in formato unified (contesto completo).
import { DIFF_CSS } from '../dom/diff';
import { parsePayload, type DiffPayload } from '../core/diff/diff';
import { makeT } from '../core/i18n/i18n';
import { renderWithPierre } from '../dom/pierre';

declare const orca: {
  document?: {
    session: <T>(options?: { merge?: (base: T, outside: T, mine: T) => T }) => Promise<{
      value: T;
      readOnly: boolean;
      onReplace: (cb: (v: T) => void) => void;
    }>;
  };
};

const parse = (text: string): DiffPayload =>
  parsePayload(text) ?? { title: makeT('en')('diffInvalid'), file: '', diff: '' };

const style = document.createElement('style');
style.textContent = DIFF_CSS;
document.head.append(style);
const root = document.createElement('div');
document.body.append(root);

if (!orca.document) throw new Error('document API unavailable');
const doc = await orca.document.session<string>({ merge: (_base, outside) => outside });
renderWithPierre(root, parse(doc.value));
doc.onReplace((v) => renderWithPierre(root, parse(v)));
