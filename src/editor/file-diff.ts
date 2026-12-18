import type { PluginRequests } from 'orca';

import type { DiffCandidate } from '../protocol/protocol';

import { textDigest } from '../core/diff/match';
import { t } from '../core/i18n/i18n';

// The "Repo Deck Diff" view beside Source: the working-tree diff of the file open in the editor.
import { DIFF_CSS } from '../dom/diff';
import { disposeDiff, renderWithPierre } from '../dom/pierre';

declare const orca: {
  plugin: {
    request: <K extends keyof PluginRequests>(
      name: K,
      input: PluginRequests[K] extends { input: infer I } ? I : never,
    ) => Promise<PluginRequests[K]['output']>;
  };
  document?: {
    session: <T>(options?: { merge?: (base: T, outside: T, mine: T) => T }) => Promise<{
      value: T;
      onReplace: (cb: (v: T) => void) => void;
    }>;
  };
};

type Found = PluginRequests['file.diff.find']['output'];

const style = document.createElement('style');
style.textContent = DIFF_CSS;
document.head.append(style);
const root = document.createElement('div');
document.body.append(root);

// A newer document or pick makes the answers still on their way stale.
let latest = 0;

const message = (text: string): void => {
  disposeDiff();
  const el = document.createElement('div');
  el.className = 'msg';
  el.setAttribute('role', 'status');
  el.textContent = text;
  root.replaceChildren(el);
};

const fail =
  (ticket: number) =>
  (e: unknown): void => {
    if (ticket === latest) message(e instanceof Error ? e.message : String(e));
  };

const showDiff = async (found: Found, c: DiffCandidate): Promise<void> => {
  const ticket = ++latest;
  const { repoPath, repoName, file, changeGroup } = c;
  try {
    const answer = await orca.plugin.request('file.diff', { path: repoPath, file, changeGroup });
    if (ticket !== latest) return;
    const { layout, splitMinWidth } = found;
    renderWithPierre(root, { ...answer, title: `${repoName} · ${changeGroup}`, file, layout, splitMinWidth });
  } catch (e) {
    fail(ticket)(e);
  }
};

const offer = (found: Found): void => {
  message(t('fileDiffPick'));
  const list = document.createElement('div');
  list.className = 'pick';
  for (const c of found.candidates) {
    const btn = document.createElement('button');
    btn.textContent = `${c.repoName} · ${c.file}`;
    btn.addEventListener('click', () => void showDiff(found, c));
    list.append(btn);
  }
  root.append(list);
};

const show = async (text: string): Promise<void> => {
  const ticket = ++latest;
  message(t('fileDiffFinding'));
  try {
    const found = await orca.plugin.request('file.diff.find', textDigest(text));
    if (ticket !== latest) return;
    const [first, second] = found.candidates;
    if (!first) message(t('fileDiffNotFound'));
    else if (second) offer(found);
    else await showDiff(found, first);
  } catch (e) {
    fail(ticket)(e);
  }
};

if (!orca.document) throw new Error('document API unavailable');
// This view never edits: a document from outside always wins.
const doc = await orca.document.session<string>({ merge: (_base, outside) => outside });
void show(doc.value);
doc.onReplace((text) => void show(text));
