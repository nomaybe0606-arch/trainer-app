import { createHash } from 'node:crypto';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const whitespace = (s: string) => /^[ \t\r\n]*$/.test(s);
export interface RecoveryDiagnostic {
  diagnosticOnly: true; applied: false; fieldsRepaired: false;
  status: 'unchanged' | 'recovered' | 'refused'; reason: string;
  originalSha256: string; originalParseError: string | null;
  prefixEnd: number | null; removedSuffix: string; removedClosers: number;
  recoveredSha256: string | null; recoveredText?: string; value?: unknown;
}
function quotedEnd(s: string, start: number) {
  let escaped = false;
  for (let i = start + 1; i < s.length; i++) {
    if (escaped) { escaped = false; continue; }
    if (s[i] === '\\') { escaped = true; continue; }
    if (s[i] === '"') return i + 1;
  }
  throw Error('Unterminated string');
}
function rejectDuplicateKeys(validJson: string) {
  const stack: Array<{kind: string; keys: Set<string>; expectingKey: boolean}> = [];
  for (let i = 0; i < validJson.length; i++) {
    const c = validJson[i], top = stack.at(-1);
    if (c === '"') {
      const end = quotedEnd(validJson, i);
      if (top?.kind === '{' && top.expectingKey) {
        const key = JSON.parse(validJson.slice(i, end)) as string;
        if (top.keys.has(key)) throw Error('Duplicate object key is ambiguous');
        top.keys.add(key);top.expectingKey = false;
      }
      i = end - 1;
    } else if (c === '{' || c === '[') stack.push({kind: c, keys: new Set(), expectingKey: c === '{'});
    else if (c === '}' || c === ']') stack.pop();
    else if (c === ',' && top?.kind === '{') top.expectingKey = true;
  }
}

/** Not imported by the provider, service or assistant. No normalization or missing-field recovery. */
export function diagnoseJsonRecovery(raw: string, finishReason: string | null, refusal = false): RecoveryDiagnostic {
  const base = {diagnosticOnly: true, applied: false, fieldsRepaired: false, originalSha256: sha(raw), originalParseError: null,
    prefixEnd: null, removedSuffix: '', removedClosers: 0, recoveredSha256: null} as const;
  const refuse = (reason: string, error: string | null = null): RecoveryDiagnostic => ({...base, status: 'refused', reason, originalParseError: error});
  if (finishReason !== 'stop' || refusal) return refuse('Provider did not finish normally; no recovery');
  if (raw.length > 262_144) return refuse('Diagnostic character limit exceeded');
  const first = raw.search(/[^ \t\r\n]/);
  if (first < 0 || raw[first] !== '{') return refuse('Only an object document, without fences, prose or BOM, is eligible');
  let originalError: string | null = null;
  try {
    const value: unknown = JSON.parse(raw);rejectDuplicateKeys(raw);
    return {...base, status: 'unchanged', reason: 'Original JSON is already valid', prefixEnd: raw.length,
      recoveredSha256: sha(raw), recoveredText: raw, value};
  } catch (e) { originalError = e instanceof Error ? e.message : String(e); }
  const stack: string[] = [];let end = -1;
  try {
    for (let i = first; i < raw.length; i++) {
      const c = raw[i];
      if (c === '"') { i = quotedEnd(raw, i) - 1; continue; }
      if (c === '{' || c === '[') stack.push(c);
      else if (c === '}' || c === ']') {
        if (stack.pop() !== (c === '}' ? '{' : '[')) return refuse('Mismatched delimiter inside document', originalError);
        if (!stack.length) { end = i + 1; break; }
      }
    }
  } catch (e) { return refuse(e instanceof Error ? e.message : String(e), originalError); }
  if (end < 0) return refuse('Incomplete object; missing characters are never added', originalError);
  const suffix = raw.slice(end), closers = suffix.replace(/[ \t\r\n]/g, '');
  if (whitespace(suffix) || !/^[}\]]{1,2}$/.test(closers)) return refuse('Suffix must contain only one or two extra closing delimiters plus JSON whitespace', originalError);
  const prefix = raw.slice(0, end);
  try {
    const value: unknown = JSON.parse(prefix);rejectDuplicateKeys(prefix);
    return {...base, status: 'recovered', reason: 'One complete object followed only by at most two extra closers',
      originalParseError: originalError, prefixEnd: end, removedSuffix: suffix, removedClosers: closers.length,
      recoveredSha256: sha(prefix), recoveredText: prefix, value};
  } catch (e) { return refuse(e instanceof Error ? e.message : String(e), originalError); }
}
