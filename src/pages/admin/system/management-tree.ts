interface TreeRow<T> {
  children?: T[]
}

export function treeRowFields<T extends TreeRow<T>>(row: T): Omit<T, 'children'> {
  const fields = { ...row }
  delete fields.children
  return fields
}

/** Keep matching rows and the ancestor paths needed to display them. */
export function filterTree<T extends TreeRow<T>>(rows: T[], matches: (row: T) => boolean): T[] {
  const result: T[] = []
  for (const row of rows) {
    const children = row.children && filterTree(row.children, matches)
    if (children?.length || matches(row)) {
      result.push(children ? { ...row, children } : row)
    }
  }
  return result
}

/** A parent must be a menu outside the branch being edited. */
export function parentMenuTree<T extends TreeRow<T> & { id: string | number; type: string }>(
  rows: T[],
  editingId?: string | number,
): T[] {
  return rows
    .filter(row => row.type === 'menu' && (editingId === undefined || String(row.id) !== String(editingId)))
    .map(row => row.children ? { ...row, children: parentMenuTree(row.children, editingId) } : row)
}
