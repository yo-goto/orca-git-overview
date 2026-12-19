// The order of the context menu of a file or folder: open, git, other, create, then what destroys.
const ROW_MENU = [
  ['open-file', 'diff', 'native-diff', 'history', 'reveal', 'reveal-in-finder'],
  ['stage', 'unstage', 'show-in-changes'],
  ['send-to-agent', 'bookmark'],
  ['new-file', 'new-folder'],
  ['delete', 'discard'],
] as const;

export type RowAction = (typeof ROW_MENU)[number][number];

export const ROW_ACTIONS: readonly RowAction[] = ROW_MENU.flat();

type MenuBlocks = ReadonlyArray<ReadonlyArray<RowAction>>;

/** The offered actions in menu order, one list per block; blocks with nothing offered are left out. */
export const menuBlocks = (offered: readonly RowAction[]): MenuBlocks =>
  ROW_MENU.map((block) => block.filter((action: RowAction) => offered.includes(action))).filter(
    (block) => block.length > 0,
  );
