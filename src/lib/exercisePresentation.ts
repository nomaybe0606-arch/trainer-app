import type { ExerciseGroupMetadata } from './exerciseGroups';

/** Read-only view composition. A logical slot retains every physical segment. */
export function compositionBlocks<T extends ExerciseGroupMetadata>(rows: T[], rowKey: (row: T) => string) {
  const blocks = new Map<string, { key: string; rows: T[] }>();
  rows.forEach(row => {
    const key = row.groupId ? `group:${row.groupId}` : row.groupSlotId ? `slot:${row.groupSlotId}` : `row:${rowKey(row)}`;
    if (!blocks.has(key)) blocks.set(key, { key, rows: [] });
    blocks.get(key)!.rows.push(row);
  });
  return [...blocks.values()].map(block => ({
    ...block,
    rows: [...block.rows].sort((a, b) => (a.groupOrder ?? 0) - (b.groupOrder ?? 0)
      || (a.continuationIndex ?? 0) - (b.continuationIndex ?? 0)),
  }));
}
