const MAX_ALTERNATIVES = 4;
const words = /(\p{Script=Latin}+)/u;

export function oneLetterEdit(first, second) {
  const a = [...first], b = [...second];
  if (a.length > b.length) return oneLetterEdit(second, first);
  if (b.length - a.length > 1 || first === second) return false;
  let mismatch = 0, offset = 0;
  for (const [i, letter] of a.entries()) {
    if (letter === b[i + offset]) continue;
    if (++mismatch > 1) return false;
    if (a.length < b.length) {
      offset = 1;
      if (letter !== b[i + offset]) return false;
    }
  }
  return mismatch <= 1;
}

export function isReceiptNameCorrection(first, second) {
  if (typeof first !== 'string' || typeof second !== 'string') return false;
  const a = first.normalize('NFC').split(words), b = second.normalize('NFC').split(words);
  if (a.length !== b.length) return false;
  let changed = false;
  for (const [i, part] of a.entries()) {
    if (part === b[i]) continue;
    if (i % 2 === 0 || changed || part.length < 4 || b[i].length < 4 || !oneLetterEdit(part, b[i])) return false;
    changed = true;
  }
  return changed;
}

export function validateReceiptNameCorrections(regions, alternatives) {
  if (!Array.isArray(alternatives) || alternatives.length > MAX_ALTERNATIVES) return [];
  const checked = [], seen = new Set();
  for (const entry of alternatives) {
    if (!Array.isArray(entry) || entry.length !== 2) continue;
    const [index, label] = entry;
    if (!Number.isInteger(index) || index < 0 || index >= regions.length) continue;
    if (seen.has(index)) return [];
    seen.add(index);
    const source = regions[index];
    if (!Array.isArray(source) || source.length !== 3 || typeof label !== 'string' || label.length > 180 ||
        !isReceiptNameCorrection(source[0], label)) continue;
    checked.push([index, label]);
  }
  return checked;
}

const identityFields = new Set(['name', 'nameSource', 'receiptName', 'ocrName', 'raw', 'repeatedName']);

export function reviewedReceiptNames(original, candidate) {
  if (original.length !== candidate.length) return original;
  // Compare the complete parsed purchase. Secondary text never changes the
  // pricing, measurement, dietary checks, source or import identity.
  const sameFields = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .every(key => identityFields.has(key) || a[key] === b[key]);
  if (!original.every((item, i) => sameFields(item, candidate[i]))) return original;
  return original.map((item, i) => {
    const next = candidate[i];
    if (item.receiptName === next.receiptName || !isReceiptNameCorrection(item.raw, next.raw)) return item;
    return {...item, name: next.name, receiptName: next.receiptName,
      ocrName: item.ocrName || item.receiptName, nameSource: 'second-read'};
  });
}
