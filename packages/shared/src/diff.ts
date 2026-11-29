/**
 * Character diff between a student's answer and its corrected version (LCS). Used when a small local
 * model grades: its corrected text is reliable enough, its error list and score are not, so both are
 * derived from what actually changed.
 */
export type Change = { wrong: string; right: string };

export function diffChanges(answer: string, corrected: string): Change[] {
  const a = [...answer], b = [...corrected];
  const n = a.length, m = b.length;
  if (n * m > 400_000) return answer === corrected ? [] : [{ wrong: answer, right: corrected }];
  // LCS table
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i]![j] = a[i] === b[j] ? L[i + 1]![j + 1]! + 1 : Math.max(L[i + 1]![j]!, L[i]![j + 1]!);
  // walk it into ops, then group edits that are at most one unchanged character apart (a swap like 好很 →
  // 很好 becomes one change); each group is shown with the unchanged character before it, so an insertion
  // still points at a place in the answer
  type Op = { t: "eq" | "del" | "ins"; c: string };
  const ops: Op[] = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { ops.push({ t: "eq", c: a[i]! }); i++; j++; }
    else if (j < m && (i === n || L[i]![j + 1]! >= L[i + 1]![j]!)) { ops.push({ t: "ins", c: b[j]! }); j++; }
    else { ops.push({ t: "del", c: a[i]! }); i++; }
  }
  const out: Change[] = [];
  for (let k = 0; k < ops.length;) {
    if (ops[k]!.t === "eq") { k++; continue; }
    const anchor = k > 0 && ops[k - 1]!.t === "eq" ? ops[k - 1]!.c : "";
    let end = k;
    for (let x = k; x < ops.length; x++) {
      if (ops[x]!.t !== "eq") end = x;
      else if (x - end > 1) break;
    }
    let wrong = anchor, right = anchor;
    for (let x = k; x <= end; x++) {
      const o = ops[x]!;
      if (o.t !== "ins") wrong += o.c;
      if (o.t !== "del") right += o.c;
    }
    out.push({ wrong, right });
    k = end + 1;
  }
  return out.filter((c) => c.wrong !== c.right);
}
