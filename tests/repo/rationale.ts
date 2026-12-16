import { existsSync } from 'node:fs';
import { join } from 'node:path';

// The plugin's worktree sits at <workspace>/<project>/repos/<name>. The project root has its own rules; shared rules and
// all issue notes sit one level above it, in the workspace.
const PROJECT = join(import.meta.dirname, '..', '..', '..', '..');

// Paths a message gives after "Why: ", relative to the project root.
export const rationalePaths = (message: string): string[] => [...message.matchAll(/Why: (\S+\.md)/g)].map((m) => m[1]!);

// Outside that layout (a bare clone of the plugin) the files are not there, so the existence checks are skipped.
export const HAS_PROJECT_NOTES = existsSync(join(PROJECT, '.claude', 'rules'));

export const rationaleExists = (path: string): boolean => existsSync(join(PROJECT, path));
