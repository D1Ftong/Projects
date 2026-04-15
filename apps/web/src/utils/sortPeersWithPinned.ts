/** Закреплённые id идут сверху в порядке `pinnedPeerIds`, остальные — как в исходном списке. */
export function sortPeerIdsWithPinned(
  ids: string[],
  pinnedPeerIds: string[],
): string[] {
  const inList = new Set(ids);
  const head = pinnedPeerIds.filter((id) => inList.has(id));
  const headSet = new Set(head);
  const tail = ids.filter((id) => !headSet.has(id));
  return [...head, ...tail];
}
