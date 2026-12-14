import { isAbsolute } from 'node:path';

import type { ChangeGroup } from '../protocol/protocol';

import {
  commitDiffArgs as coreCommitDiffArgs,
  diffArgs as coreDiffArgs,
  discardArgs as coreDiscardArgs,
  isHash,
  isRefName,
  isRelPath,
  stageArgs as coreStageArgs,
  type ArgsError,
} from '../core/git/args';
import { grepArgs as coreGrepArgs, type GrepError } from '../core/git/grep';
import type { GitArg, Hash, RefName, RelPath } from '../core/git/types';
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

export const assertHash = (hash: string): Hash => {
  if (!isHash(hash)) throw new Error('invalid commit hash');
  return hash;
};

export const assertRefName = (name: string): RefName => {
  if (!isRefName(name)) throw new Error('invalid branch');
  return name;
};

export const assertRel = (file: string): RelPath => {
  if (!isRelPath(file, isAbsolute)) throw new Error('invalid path');
  return file;
};

export const stageArgs = (op: string, files: readonly string[]): readonly GitArg[] =>
  unwrap(coreStageArgs(op, files, isAbsolute));

export const discardArgs = (changeGroup: string, files: readonly string[]): readonly GitArg[] =>
  unwrap(coreDiscardArgs(changeGroup, files, isAbsolute));

export const diffArgs = (file: string, changeGroup: ChangeGroup): readonly GitArg[] => {
  return coreDiffArgs(assertRel(file), changeGroup);
};

export const commitDiffArgs = (hash: string, file: string, origFile?: string): readonly GitArg[] => {
  const orig = origFile !== undefined && origFile !== '' && origFile !== file ? assertRel(origFile) : undefined;
  const rel = assertRel(file);
  return coreCommitDiffArgs(assertHash(hash), rel, orig);
};

const GREP_ERROR_MESSAGE: Readonly<Record<GrepError, string>> = {
  'invalid-query': 'invalid search query',
  'invalid-path': 'invalid path',
};

export const grepArgs = (query: string, paths: readonly string[] | undefined): readonly GitArg[] => {
  const result = coreGrepArgs(query, paths, isAbsolute);
  if (!result.ok) throw new Error(GREP_ERROR_MESSAGE[result.error]);
  return result.value;
};
