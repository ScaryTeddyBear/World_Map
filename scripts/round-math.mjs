// round-math.mjs - the "everyone moves or stays" travel round, as pure functions.
// State: { busy: { [tokenId]: worldTimeWhenItsMoveEnds }, decided: [userId, ...] }

export const emptyRound = () => ({ busy: {}, decided: [] });

/** A token starts (or extends) a move that ends at `until`; its owners have decided. */
export function recordMove(state, { tokenId, until, owners = [] }) {
  return {
    busy: { ...state.busy, [tokenId]: until },
    decided: [...new Set([...state.decided, ...owners])],
  };
}

export function recordStay(state, userId) {
  return { busy: { ...state.busy }, decided: [...new Set([...state.decided, userId])] };
}

/** Players who still need to move or stay. */
export const pendingPlayers = (state, playerIds) => playerIds.filter((id) => !state.decided.includes(id));

/**
 * Advance to the moment the shortest move ends.
 * Returns { delta, finished, state, ended, until }. Owners of finished tokens (with nothing else still
 * moving) become undecided again; if nothing is left moving, the round ends.
 * @param {Object<string,string[]>} tokenOwners token id -> player user ids
 */
export function stepRound(state, now, tokenOwners) {
  const ids = Object.keys(state.busy);
  if (!ids.length) return { delta: 0, finished: [], state: emptyRound(), ended: true, until: now };
  const until = Math.min(...ids.map((id) => state.busy[id]));
  const delta = Math.max(0, until - now);
  const finished = ids.filter((id) => state.busy[id] <= until);
  const busy = { ...state.busy };
  for (const id of finished) delete busy[id];
  const left = Object.keys(busy);
  if (!left.length) return { delta, finished, state: emptyRound(), ended: true, until };
  const stillBusyOwners = new Set(left.flatMap((id) => tokenOwners[id] ?? []));
  const decided = new Set(state.decided);
  for (const id of finished) for (const uid of tokenOwners[id] ?? []) if (!stillBusyOwners.has(uid)) decided.delete(uid);
  return { delta, finished, state: { busy, decided: [...decided] }, ended: false, until };
}
