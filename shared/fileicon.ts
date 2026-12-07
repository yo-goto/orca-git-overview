export interface IconTheme {
  file: string;
  folder: string;
  folderOpen: string;
  fileNames: Record<string, string>;
  fileExtensions: Record<string, string>;
  folderNames: Record<string, string>;
  folderNamesExpanded: Record<string, string>;
}

const lookup = (map: Record<string, string>, key: string): string | undefined =>
  Object.hasOwn(map, key) ? map[key] : undefined;

const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1).toLowerCase();

export function fileIconName(theme: IconTheme, path: string): string {
  const name = baseName(path);
  const exact = lookup(theme.fileNames, name);
  if (exact) return exact;
  for (let i = name.indexOf('.'); i >= 0; i = name.indexOf('.', i + 1)) {
    const icon = lookup(theme.fileExtensions, name.slice(i + 1));
    if (icon) return icon;
  }
  return theme.file;
}

export function folderIconName(theme: IconTheme, path: string, open: boolean): string {
  const name = baseName(path);
  return lookup(open ? theme.folderNamesExpanded : theme.folderNames, name) ?? (open ? theme.folderOpen : theme.folder);
}
