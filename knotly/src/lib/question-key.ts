// src/lib/question-key.ts — groups repeats of the same question ("Do you travel?" = "do you travel").
export function questionKey(q: string) {
  return q
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}
