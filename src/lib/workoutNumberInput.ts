/** Preserve the displayed draft; normalize only the value sent to existing saves. */
export function normalizeWorkoutNumber(raw: string, integer = false): string | null {
  const value = raw.trim().replace(',', '.');
  if (!value) return '';
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) return null;
  const number = Number(value);
  return !Number.isFinite(number) || (integer && !Number.isInteger(number)) ? null : /e/i.test(value) ? String(number) : value;
}
