// Keeping this browser's progress and the account's in step. No page code here, so it can be tested.

/** Both sides combined. Each lesson carries the time it last changed (`ts`): the newer side decides
    done and video position, and the best quiz score is always kept. */
export function merge(local, rows) {
  const out = structuredClone(local);
  for (const r of rows) {
    const mine = out[r.lesson_id] ?? {};
    const theirs = Date.parse(r.updated_at) || 0;
    const newer = !out[r.lesson_id] || theirs > (mine.ts ?? 0);
    out[r.lesson_id] = {
      ...mine,
      ...(newer ? { done: r.done, at: r.at_seconds, ts: theirs } : { done: mine.done ?? r.done, at: mine.at ?? r.at_seconds }),
      ...(mine.score == null && r.score == null ? {} : { score: Math.max(mine.score ?? 0, r.score ?? 0) }),
    };
  }
  return out;
}

export function toRows(progress, userId) {
  return Object.entries(progress)
    .filter(([id]) => /^c\d\d$/.test(id))
    .map(([id, p]) => ({
      user_id: userId,
      lesson_id: id,
      done: Boolean(p.done),
      at_seconds: Math.max(0, Math.round(p.at ?? 0)),
      score: p.score ?? null,
      // When it changed, not when it is sent, so an old device cannot pass itself off as newest.
      updated_at: new Date(p.ts ?? 0).toISOString(),
    }));
}
