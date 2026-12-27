import {oneLetterEdit} from './name-review.mjs';

const MAX_ALTERNATIVES = 4;
const words = /([\p{Script=Latin}\d]+)/u;
const letters = /^\p{Script=Latin}+$/u;
const glyphs = {0:'O', 1:'IL', 2:'Z', 3:'E', 5:'S', 6:'G', 8:'B'};

export function receiptGlyphEdit(first, second) {
  const a=first.toUpperCase(),b=second.toUpperCase();
  if (second.length < 2 || !letters.test(second) ||
      !/\p{Script=Latin}/u.test(first) || a===b) return false;
  if(a.length===b.length+1&&b.length>=4){
    return Array.from(a).some((value,i)=>glyphs[value]&&
      (glyphs[value].includes(a[i-1]||' ')||glyphs[value].includes(a[i+1]||' '))&&
      a.slice(0,i)+a.slice(i+1)===b);
  }
  if(a.length!==b.length)return false;
  return [...a].every((value, index) =>
    value === b[index] || glyphs[value]?.includes(b[index])
  );
}

export function receiptWordBoundary(first, second) {
  if (first.length > second.length) return receiptWordBoundary(second, first);
  if (second.length !== first.length + 1) return false;
  const mismatch = [...first].findIndex((letter, i) => letter !== second[i]);
  return mismatch >= 3 && second[mismatch] === ' ' &&
    /^\p{Script=Latin}{3}$/u.test(second.slice(mismatch - 3, mismatch)) &&
    /^\p{Script=Latin}{3}$/u.test(second.slice(mismatch + 1, mismatch + 4)) &&
    second.slice(0, mismatch) + second.slice(mismatch + 1) === first;
}

function confirmedDigitShape(first, second) {
  return first.length===second.length&&first.length>=4&&/\p{Script=Latin}/u.test(first)&&
    letters.test(second)&&first.toUpperCase().replace(/8/g,'E')===second.toUpperCase()&&first.includes('8');
}

function replacesShortWord(first, second) {
  const before=first.split(words),after=second.split(words);
  return before.length===after.length&&before.some((word,i)=>i%2===1&&word!==after[i]&&word.length===3&&after[i].length===3&&
    letters.test(word)&&letters.test(after[i]));
}

export function isReceiptNameCorrection(first, second) {
  if (typeof first !== 'string' || typeof second !== 'string') return false;
  first = first.normalize('NFC');
  second = second.normalize('NFC');
  if (receiptWordBoundary(first, second)) return true;
  const a = first.split(words), b = second.split(words);
  if (a.length !== b.length) return false;
  let changed = 0, strong = false;
  for (const [i, part] of a.entries()) {
    if (part === b[i]) continue;
    if (i % 2 === 0 || ++changed > 2) return false;
    const optical = receiptGlyphEdit(part, b[i]) || confirmedDigitShape(part,b[i]);
    const short = part.length===3&&b[i].length===3;
    if (!optical && !(letters.test(part) && letters.test(b[i]) && (short || part.length >= 4 && b[i].length >= 4) &&
        oneLetterEdit(part, b[i]))) return false;
    strong ||= optical;
  }
  return changed === 1 || changed === 2 && strong;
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
  return original.map((item, i) => {
    const next = candidate[i];
    if (!sameFields(item, next) || !isReceiptNameCorrection(item.raw, next.raw)||
        item.name!==next.name&&replacesShortWord(item.raw,next.raw)) return item;
    return {...item, name: next.name, receiptName: next.receiptName,
      ocrName: item.ocrName || item.receiptName, nameSource: 'second-read', revisedLine: next.raw};
  });
}
