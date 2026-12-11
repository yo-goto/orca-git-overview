export type IconTheme = {
  readonly file: string;
  readonly folder: string;
  readonly folderOpen: string;
  readonly fileNames: Readonly<Record<string, string>>;
  readonly fileExtensions: Readonly<Record<string, string>>;
  readonly folderNames: Readonly<Record<string, string>>;
  readonly folderNamesExpanded: Readonly<Record<string, string>>;
};

const lookup = (map: Readonly<Record<string, string>>, key: string): string | undefined =>
  Object.hasOwn(map, key) ? map[key] : undefined;

const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1).toLowerCase();

export const fileIconName = (theme: IconTheme, path: string): string => {
  const name = baseName(path);
  const exact = lookup(theme.fileNames, name);
  if (exact !== undefined) return exact;
  const dots = [...name.matchAll(/\./g)].map((m) => m.index);
  return dots.map((i) => lookup(theme.fileExtensions, name.slice(i + 1))).find(Boolean) ?? theme.file;
};

export const folderIconName = (theme: IconTheme, path: string, open: boolean): string => {
  const name = baseName(path);
  return lookup(open ? theme.folderNamesExpanded : theme.folderNames, name) ?? (open ? theme.folderOpen : theme.folder);
};
