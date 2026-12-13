import { isAbsolute } from 'node:path';

import type { FileGroup } from '../protocol/protocol';

import {
  commitDiffArgs as coreCommitDiffArgs,
  diffArgs as coreDiffArgs,
  discardArgs as coreDiscardArgs,
  isHash,
  isRelPath,
  stageArgs as coreStageArgs,
  type ArgsError,
} from '../core/git/args';
import type { Result } from '../core/result';

// Arguments from the panel: a value that breaks the contract throws.

const ARGS_ERROR_MESSAGE: Readonly<Record<ArgsError, string>> = {
  'invalid-path': 'invalid path',
  'invalid-operation': 'invalid operation',
};

const unwrap = <T>(result: Result<T, ArgsError>): T => {
  if (!result.ok) throw new Error(ARGS_ERROR_MESSAGE[result.error]);
  return result.value;
};

export const assertHash = (hash: string): string => {
  if (!isHash(hash)) throw new Error('invalid commit hash');
  return hash;
};

export const assertRel = (file: string): string => {
  if (!isRelPath(file, isAbsolute)) throw new Error('invalid path');
  return file;
};

export const stageArgs = (op: string, files: readonly string[]): readonly string[] =>
  unwrap(coreStageArgs(op, files, isAbsolute));

export const discardArgs = (group: string, files: readonly string[]): readonly string[] =>
  unwrap(coreDiscardArgs(group, files, isAbsolute));

export const diffArgs = (file: string, group: FileGroup): readonly string[] => {
  return coreDiffArgs(assertRel(file), group);
};

export const commitDiffArgs = (hash: string, file: string, origFile?: string): readonly string[] => {
  if (origFile !== undefined && origFile !== '' && origFile !== file) assertRel(origFile);
  assertRel(file);
  return coreCommitDiffArgs(assertHash(hash), file, origFile);
};
