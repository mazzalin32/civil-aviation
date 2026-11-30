/** The six one-tap reactions on every message (more are in the picker). */
export const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"] as const;

// One "user-perceived character": a flag, a skin-toned or joined (ZWJ) emoji each count as a single segment.
const segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;

/**
 * True when `text` is exactly one emoji — a pictograph with any skin tone / joined parts, a flag, or a
 * keycap. Used on the server to refuse anything else as a "reaction" (a reaction is a stored string, so
 * it must not be free text), and on the client for the picker. Pure and runtime-agnostic.
 */
export function isSingleEmoji(text: string): boolean {
  if (!text || text.length > 32) return false;
  if (segmenter && [...segmenter.segment(text)].length !== 1) return false;
  return /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u.test(text) && !/[\p{L}\p{N}\s]/u.test(text.replace(/⃣/g, "").replace(/^[#*0-9]/, ""));
}
