export interface ExerciseGroupMetadata {
  groupId?: string | null;
  groupSlotId?: string | null;
  groupOrder?: number | null;
  continuationIndex?: number;
  roundOffset?: number;
}

export const groupLetter = (index: number) => {
  let value = index + 1;
  let label = '';
  while (value > 0) {
    value -= 1;
    label = String.fromCharCode(65 + (value % 26)) + label;
    value = Math.floor(value / 26);
  }
  return label;
};

export function exerciseGroupLabels<T extends ExerciseGroupMetadata>(entries: T[]) {
  const validGroups: string[] = [];
  const slotsByGroup = new Map<string, Set<string>>();
  for (const entry of entries) {
    if (!entry.groupId || !entry.groupSlotId) continue;
    if (!slotsByGroup.has(entry.groupId)) {
      slotsByGroup.set(entry.groupId, new Set());
      validGroups.push(entry.groupId);
    }
    slotsByGroup.get(entry.groupId)!.add(entry.groupSlotId);
  }

  const labels = new Map<string, string>();
  validGroups.filter(id => (slotsByGroup.get(id)?.size ?? 0) >= 2).forEach((groupId, groupIndex) => {
    const orderedSlots = [...new Map(entries
      .filter(entry => entry.groupId === groupId && entry.groupSlotId)
      .sort((a, b) => (a.groupOrder ?? 0) - (b.groupOrder ?? 0))
      .map(entry => [entry.groupSlotId!, entry])).keys()];
    orderedSlots.forEach((slotId, slotIndex) => labels.set(slotId, `${groupLetter(groupIndex)}${slotIndex + 1}`));
  });
  return labels;
}

export function dissolveSingletonGroups<T extends ExerciseGroupMetadata>(entries: T[]) {
  const slotCounts = new Map<string, Set<string>>();
  const segmentCounts = new Map<string, number>();
  entries.forEach(entry => {
    if (!entry.groupId || !entry.groupSlotId) return;
    if (!slotCounts.has(entry.groupId)) slotCounts.set(entry.groupId, new Set());
    slotCounts.get(entry.groupId)!.add(entry.groupSlotId);
    segmentCounts.set(entry.groupSlotId, (segmentCounts.get(entry.groupSlotId) ?? 0) + 1);
  });
  return entries.map(entry => {
    if (!entry.groupId || (slotCounts.get(entry.groupId)?.size ?? 0) >= 2) return entry;
    const keepLogicalSlot = Boolean(entry.groupSlotId && (segmentCounts.get(entry.groupSlotId) ?? 0) > 1);
    return {
      ...entry,
      groupId: null,
      groupSlotId: keepLogicalSlot ? entry.groupSlotId : null,
      groupOrder: null,
      continuationIndex: keepLogicalSlot ? entry.continuationIndex ?? 0 : 0,
      roundOffset: keepLogicalSlot ? entry.roundOffset ?? 0 : 0,
    };
  });
}

export function dissolveExerciseGroup<T extends ExerciseGroupMetadata>(entries: T[], groupId: string) {
  const segmentCounts = new Map<string, number>();
  entries.forEach(entry => {
    if (entry.groupId !== groupId || !entry.groupSlotId) return;
    segmentCounts.set(entry.groupSlotId, (segmentCounts.get(entry.groupSlotId) ?? 0) + 1);
  });
  return entries.map(entry => {
    if (entry.groupId !== groupId) return entry;
    const keepLogicalSlot = Boolean(entry.groupSlotId && (segmentCounts.get(entry.groupSlotId) ?? 0) > 1);
    return {
      ...entry,
      groupId: null,
      groupSlotId: keepLogicalSlot ? entry.groupSlotId : null,
      groupOrder: null,
      continuationIndex: keepLogicalSlot ? entry.continuationIndex ?? 0 : 0,
      roundOffset: keepLogicalSlot ? entry.roundOffset ?? 0 : 0,
    };
  });
}

export function normalizeExerciseGroupOrders<T extends ExerciseGroupMetadata>(entries: T[]) {
  const slotOrders = new Map<string, Map<string, number>>();
  entries.forEach(entry => {
    if (!entry.groupId || !entry.groupSlotId) return;
    if (!slotOrders.has(entry.groupId)) slotOrders.set(entry.groupId, new Map());
    const groupSlots = slotOrders.get(entry.groupId)!;
    if (!groupSlots.has(entry.groupSlotId)) groupSlots.set(entry.groupSlotId, groupSlots.size);
  });
  return entries.map(entry => ({
    ...entry,
    groupOrder: entry.groupId && entry.groupSlotId
      ? slotOrders.get(entry.groupId)?.get(entry.groupSlotId) ?? null
      : entry.groupOrder ?? null,
  }));
}

export function moveLogicalBlock<T extends ExerciseGroupMetadata>(entries: T[], index: number, direction: 'up' | 'down') {
  const key = (entry: T) => entry.groupId ?? entry.groupSlotId ?? `row:${entries.indexOf(entry)}`;
  const blocks: T[][] = [];
  entries.forEach(entry => {
    const previous = blocks[blocks.length - 1];
    if (previous && key(previous[0]!) === key(entry)) previous.push(entry);
    else blocks.push([entry]);
  });
  const blockIndex = blocks.findIndex(block => block.includes(entries[index]!));
  const target = direction === 'up' ? blockIndex - 1 : blockIndex + 1;
  if (blockIndex < 0 || target < 0 || target >= blocks.length) return entries;
  [blocks[blockIndex], blocks[target]] = [blocks[target]!, blocks[blockIndex]!];
  return blocks.flat();
}
