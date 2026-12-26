import {oneLetterEdit, validateReceiptNameCorrections} from './name-review.mjs';

// Ordinary grocery and household vocabulary. This list is independent of
// transaction text, retailer labels and the OCR model's training examples.
const receiptWords = new Set(([
  'APPLE AVOCADO BANANA BEAN BERRY BREAD BUTTER CABBAGE CARROT CASHEW CEREAL CHEESE CHERRY CHOCOLATE COCOA COFFEE CREAM CUCUMBER FLOUR FRUIT GINGER GRAPE HONEY JUICE LEMON LETTUCE MAIZE MANGO MILK NOODLES OATS OLIVE ONION ORANGE PASTA PEACH PEANUT PEPPER POTATO RICE ROMAINE SAUCE SESAME SPINACH SUGAR TOMATO WATER WHEAT YOGURT',
  'BATH BLEACH CLEANER DETERGENT LAUNDRY PAPER SHAMPOO SOAP SPONGE TISSUE TOOTHPASTE TOWELS',
  'ABRICOT AGRUME ASPERGE AVOINE BAGUETTE BANANE BEURRE BISCUIT BLANC BOISSON CACAO CAFÉ CAROTTE CASSIS CHOCO CHOCOLAT CITRON COMPLET COURGETTE CRÈME FARINE FRAICHE FRAIS FROMAGE GINGEMBRE GOÛTER HARICOT HUILE LAIT LAITUE LIQUIDE MANDARINE MOUTARDE MYRTILLE NOIR NOIRE NOISETTE OLIVE OIGNON ORANGE PAIN PÂTES PIMENT POIRE POIVRON POMME POULET RAISIN SAUMON SAVON SOUPE SUCRE TOMATE YAOURT',
  'ANANAS APFEL BANANE BOHNE BROKKOLI BUTTER ERDBEERE GURKE HAFER HONIG JOGHURT KARTOFFEL KAROTTE KÄSE KOHL MEHL MILCH MÖHRE NUDELN NUSS OLIVENÖL PAPRIKA PFEFFER QUARK REIS SALAMI SALAT SCHOKOLADE SEIFE SENF SPINAT TOMATE TRAUBE VOLLKORN WASSER WURST ZUCKER',
  'AGLIO ARANCIA AVENA BANANA BISCOTTI BROCCOLI CAFFÈ CAROTA CIPOLLA FARINA FORMAGGIO FRUTTA LATTE LATTUGA LIMONE MELA MIELE NOCCIOLE OLIVA PANE PATATE PEPERONI POMODORO RISO SALAME SAPONE SPINACI ZUCCHERO',
  'AARDAPPEL AARDBEI APPEL BANAAN BOTER BROOD HAVER KAAS KOFFIE KOMKOMMER MELK NOTEN PAPRIKA ROOM SLA SPINAZIE SUIKER TOMATEN WATER ZEEP'
]).join(' ').split(' '));

const protectedLine = /\b(?:total|sub\s*total|tax|hst|gst|tva|member|invoice|balance|tender|receipt|visa|approved|terminal|address|rewards|cashier|reference|card|payment|discount|coupon|savings|totaal|montant)\b|[<>\x00-\x1f]|[x*]{4,}/iu;
const tokens = value => value.normalize('NFKC').toUpperCase().match(/[\p{L}\p{N}]+/gu) || [];
const withoutLetter = (word, index) => word.slice(0, index) + word.slice(index + 1);

let wordIndex;
function closeReceiptWords(word) {
  if (receiptWords.has(word) || !/^\p{Script=Latin}{4,18}$/u.test(word)) return [];
  if (!wordIndex) {
    wordIndex = new Map();
    for (const entry of receiptWords) {
      if (entry.length < 4) continue;
      for (const key of [entry, ...Array.from(entry, (_, i) => withoutLetter(entry, i))]) {
        if (!wordIndex.has(key)) wordIndex.set(key, new Set());
        wordIndex.get(key).add(entry);
      }
    }
  }
  const edits = new Set(wordIndex.get(word));
  for (let i = 0; i < word.length; i++) {
    for (const entry of wordIndex.get(withoutLetter(word, i)) || []) edits.add(entry);
  }
  return [...edits].filter(entry => oneLetterEdit(word, entry));
}

function selectRegions(regions) {
  const candidates = [];
  for (const [index, region] of regions.entries()) {
    const [label, reliability, quad] = region;
    if (region.length !== 3 || label.length < 5 || label.length > 80 || protectedLine.test(label)) continue;
    if (Math.hypot(quad[0][0] - quad[3][0], quad[0][1] - quad[3][1]) < 8 ||
        Math.hypot(quad[0][0] - quad[1][0], quad[0][1] - quad[1][1]) < 12) continue;
    let clarity = 0;
    for (const word of tokens(label)) {
      const matches = closeReceiptWords(word).length;
      if (matches) clarity = Math.max(clarity, Math.min(9, word.length) / 9 / Math.sqrt(matches));
    }
    if (clarity) candidates.push({index, rank: clarity + (1 - reliability) * .45});
  }
  return candidates.sort((a, b) => b.rank - a.rank || a.index - b.index).slice(0, 4).map(({index}) => index);
}

function useReading(region, reading) {
  if (!Array.isArray(reading) || reading.length !== 2) return '';
  const [proposed, confidence] = reading;
  if (typeof proposed !== 'string' || proposed.length > 180 || protectedLine.test(proposed) ||
      !Number.isFinite(confidence) || confidence < .7 || confidence > 1 || confidence - region[1] < -.3) return '';
  const [label] = region;
  const source = tokens(label), next = tokens(proposed);
  if (source.length !== next.length) return '';
  const changed = source.flatMap((word, index) => word === next[index] ? [] : [index]);
  if (changed.length !== 1) return '';
  const [index] = changed, word = next[index];
  if (!closeReceiptWords(source[index]).includes(word)) return '';
  const parts = label.match(/[\p{L}\p{N}]+/gu);
  if (parts?.length !== source.length) return '';
  let at = 0;
  return label.replace(/[\p{L}\p{N}]+/gu, value => {
    if (at++ !== index) return value;
    if (value === value.toLowerCase()) return word.toLowerCase();
    if (value === value.toUpperCase()) return word;
    if (/^\p{Lu}\p{Ll}+$/u.test(value)) return word[0] + word.slice(1).toLowerCase();
    return word.length === value.length ? Array.from(word, (c, i) => value[i] === value[i].toLowerCase() ? c.toLowerCase() : c).join('') : word;
  });
}

export async function secondReadReceiptNames(service, regions, jpeg, lane) {
  if (!service?.fetch || !regions?.length) return [];
  const selected = selectRegions(regions);
  if (!selected.length) return [];
  const controller = new AbortController();
  let timer;
  try {
    const read = async () => {
      const response = await service.fetch('https://receipt-secondary.internal/recognize', {
        method: 'POST', body: jpeg, redirect: 'manual', signal: controller.signal,
        headers: {'content-type': 'image/jpeg', 'x-reader-lane': String(lane ?? 0),
          'x-receipt-quads': JSON.stringify(selected.map(index => regions[index][2]))}
      });
      if (response.ok) return response.text();
      void response.body?.cancel().catch(() => {});
      return '';
    };
    // A late optional reply cannot hold the primary scan open.
    const deadline = new Promise(resolve => {
      timer = setTimeout(() => { resolve(''); controller.abort(); }, 1200);
    });
    const data = await Promise.race([read(), deadline]);
    if (!data) return [];
    if (data.length > 2048) return [];
    const {readings} = JSON.parse(data);
    if (!Array.isArray(readings) || readings.length !== selected.length) return [];
    return validateReceiptNameCorrections(regions, selected.map((index, j) => [index, useReading(regions[index], readings[j])]));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
