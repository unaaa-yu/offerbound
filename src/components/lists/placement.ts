export type Placement = { beforeId: string | null; afterId: string | null; order: string[] };

/**
 * Where to put `movingId` so it lands at `index` of `targetIds` (a view of the list without the
 * moving item). Neighbours are taken from the full order so positions stay unique across groups.
 */
export function placeItem(
  globalOrder: readonly string[],
  movingId: string,
  targetIds: readonly string[],
  index: number,
): Placement {
  const rest = globalOrder.filter((id) => id !== movingId);
  const target = targetIds.filter((id) => id !== movingId);
  let at: number;
  if (index > 0 && target.length) {
    at = rest.indexOf(target[Math.min(index, target.length) - 1]) + 1;
  } else if (target.length) {
    at = rest.indexOf(target[0]);
  } else {
    at = rest.length;
  }
  const order = [...rest.slice(0, at), movingId, ...rest.slice(at)];
  return { beforeId: rest[at - 1] ?? null, afterId: rest[at] ?? null, order };
}
