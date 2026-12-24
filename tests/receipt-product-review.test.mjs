import test from 'node:test';
import assert from 'node:assert/strict';
import { identifyReceiptItems, qualifiedReceiptName, receiptSection, supportedName } from '../receipts/identity.mjs';
import { documentFrom } from '../receipts/document.mjs';
import { auditReceipt, parseReceipt } from '../receipts/parser.mjs';

// Build fictional purchases in memory. Any named catalog items below come
// from public product pages, with independently generated transaction values.
const money = cents => (cents / 100).toFixed(2);
const sample = (name, { cents = 267, itemNumber = '', qty = 1, unit = 'pcs', department } = {}) => {
  const amount = money(cents);
  const raw = [itemNumber, name, '$' + amount].filter(Boolean).join(' ');
  return { name, raw, qty, unit, amount, itemNumber, department };
};
const nameItems = (lines, header = 'TEST STORE') => {
  const text = [header, ...lines].join('\n');
  return identifyReceiptItems(parseReceipt(text), [], text);
};

const classifications = [
  ['black beans', 'kitchen'], ['rice noodles', 'kitchen'], ['raw ground cashews', 'kitchen'],
  ['baby spinach', 'kitchen'], ['rolled oats', 'kitchen'], ['roasted sesame', 'kitchen'],
  ['bunched cilantro', 'kitchen'], ['ginger tea', 'kitchen'], ['green pepper', 'kitchen'],
  ['cinnamon powder', 'kitchen'], ['carrot juice', 'kitchen'], ['tomate allongee', 'kitchen'],
  ['courgettes vertes', 'kitchen'], ['poivrons rouges', 'kitchen'], ['pain aux graines', 'kitchen'],
  ['Bio Kopfsalat', 'kitchen'], ['MILCH', 'kitchen'], ['Frischmilch', 'kitchen'],
  ['carotine', 'kitchen'], ['piselli', 'kitchen'], ['sinaasappelsap', 'kitchen'],
  ['parchment', 'household'], ['bath tissue', 'household'], ['orange laundry detergent', 'household'],
  ['apple hand soap', 'household'], ['plastic bags', 'household'], ['floor cleaner', 'household'],
  ['GOMME NETTOYANTE', 'household'], ['essuie-tout', 'household'], ['litière', 'household'],
  ['POMME SHAMPOO', 'household'], ['PURPLE QZX', ''], ['GROCERY', ''], ['LARGE GIFT CARD', ''],
];
for (const [label, section] of classifications) {
  test(`generated product vocabulary recognizes ${label}`, () => {
    assert.equal(receiptSection(label), section);
  });
}

test('specific household and food nouns take priority over departments', () => {
  const rows = [sample('mint hand soap', { department: 'kitchen' }),
    sample('organic lentils', { department: 'household' }), sample('ZXQ BLUE', { department: 'household' }),
    sample('ZXQ OTHER', { department: 'kitchen' }), sample('PLAIN ZXQ')];
  assert.deepEqual(identifyReceiptItems(rows).map(row => row.section), ['household', 'kitchen', 'household', 'kitchen', '']);
});

test('strict Pantry excludes meat, fish, eggs, alcohol and gift cards', () => {
  const labels = ['SALMON', 'SALTED ANCHOVIES', 'FRESH EGGS', 'RED WINE', 'JAMBON', 'PIZZA CHORIZ0', 'BRATHERINGSFILET', 'PORK', 'GIFT CARD'];
  const rows = labels.map((name, i) => sample(name, { cents: 314 + 89 * i, department: 'kitchen' }));
  const items = identifyReceiptItems(rows);
  for (const [i, item] of items.entries()) {
    assert.equal(item.section, '');
    assert.equal(item.excludedFromPantry, true);
    assert.equal(item.amount, rows[i].amount);
    assert.equal(item.raw, rows[i].raw);
  }
  assert.equal(items.at(-1).exclusionReason, 'non-stock');
  const [petFood] = identifyReceiptItems([sample('SALMON CAT FOOD')]);
  assert.equal(petFood.section, 'household');
  assert.equal(petFood.excludedFromPantry, undefined);
});

test('cheese, mousse and uncertain toppings stay in review while paneer can enter Pantry', () => {
  const items = identifyReceiptItems(['RACLETTE TRANCHES 26%', 'CHEDDAR', 'CHOCOLATE MOUSSE', 'PIZZA CAPRICCIOSA', 'PANEER'].map(name => sample(name)));
  assert.deepEqual(items.map(row => row.section), ['', '', '', '', 'kitchen']);
  assert.equal(items[0].name, 'Sliced raclette 26%');
  assert.match(items[0].warning, /rennet/);
  assert.match(items[1].warning, /rennet/);
  assert.match(items[2].warning, /ingredients/);
  assert.match(items[3].warning, /toppings/);
  assert.equal(items[4].warning, undefined);
});

test('public dairy catalog evidence must match the measured pack and the product', () => {
  // https://nutrifoodindex.com/product/fromage-blanc-frais-nature-lait-pasteurise-500g
  // https://nutrifoodindex.com/product/mozzarella-au-lait-pasteurise-19-de-mg-125g
  const lines = ['FROMAGE BLANC FRAIS NATURE U BIO 500G', 'FROMAGE FRAIS NATURE U BIO 700G',
    'MOZZARELLA PAST.19% U BIO 125G', 'MOZZARELLA PAST.19% U BIO EXTRA 125G'];
  const rows = nameItems(lines.map((label, i) => sample(label, { cents: 311 + 61 * i }).raw));
  assert.deepEqual(rows.map(item => [item.section, item.qty]), [['kitchen', 500], ['', 700], ['kitchen', 125], ['', 125]]);
  assert.equal(rows[0].name, 'Plain organic fromage blanc');
  assert.equal(rows[0].nameSource, 'verified-catalog');
  assert.equal(rows[1].catalogSource, undefined);
  assert.match(rows[3].warning, /rennet/);
});

test('the public Asiago Food catalog resolves the vegetable and leaves other Asiago labels under review', () => {
  // https://www.asiagofood.it/en/prodotti/broccoli-florets-1kg/
  const vegetables = sample('ASIAGO FOOD BROCCOLI A ROSETTE', { cents: 373 });
  const pasta = sample('ASIAGO AND SPINACH PASTA', { cents: 191 });
  const rows = identifyReceiptItems([vegetables, pasta]);
  assert.deepEqual([rows[0].name, rows[0].section, rows[0].qty, rows[0].unit], ['Frozen broccoli florets', 'kitchen', 1, 'pcs']);
  assert.equal(rows[0].raw, vegetables.raw);
  assert.equal(rows[0].receiptName, vegetables.name);
  assert.equal(rows[0].amount, vegetables.amount);
  assert.equal(rows[1].section, '');
  assert.match(rows[1].warning, /rennet/);
});

test('localized product naming keeps the evidence and requires a Dutch table heading', () => {
  const rows = ['BIOLOGISCHE KOMKOMMER', 'VERSE BIESLOOK', 'GEITENKAAS', 'ZXQ DEEG'].map(name => sample(name));
  const named = identifyReceiptItems(rows, [], 'Aant Omschrijving Prijs Bedrag');
  assert.deepEqual(named.map(row => row.name), ['Organic cucumber', 'Fresh chives', 'Goat cheese', 'ZXQ DEEG']);
  assert.deepEqual(named.map(row => row.receiptName), rows.map(row => row.name));
  assert.equal(named[2].suggestedSection, 'kitchen');
  assert.equal(named[2].section, '');
  assert.equal(identifyReceiptItems(rows)[0].name, rows[0].name);
});

test('the Italian VAT layout separates the receipt label and the price', () => {
  const lines = ['DESCRIZIONE IVA PREZZO(€)', 'FARINA AVENA 4 2,71', 'BROCCOLI FRESCHI 4 4,32', 'TOTALE COMPLESSIVO 7,03'];
  const doc = documentFrom([{ lines, native: true }], { name: 'generated.jpg' }, { ai: true });
  assert.deepEqual(doc.items.map(({ receiptName, amount }) => [receiptName, amount]), [['FARINA AVENA', '2.71'], ['BROCCOLI FRESCHI', '4.32']]);
  assert.equal(doc.audit.netSum, doc.audit.total);
});

const nameChecks = [
  ['Frozen blueberries', 'FICTIONAL FROZEN BLUEBERRIES 880G', true],
  ['Blueberries', 'FICTIONAL FROZEN BLUEBERRIES', false],
  ['Whole wheat flour', 'FICTIONAL WHOLE WHEAT FLOUR', true],
  ['33% Cream', 'FICTIONAL CREAM 33.2%', false],
  ['33.2% Cream', 'FICTIONAL CREAM 33.2%', true],
  ['Whole milk', 'FICTIONAL WHOLE MILK 970ML', true],
  ['Paste', 'FICTIONAL TOMATO PASTE', false],
  ['Pliers', 'FICTIONAL LONG PLIERS', true],
  ['Red', 'FICTIONAL RED', false],
  ['<img src=x>', 'FICTIONAL RICE', false],
];
for (const [suggestion, printed, supported] of nameChecks) {
  test(`grounded naming validates ${suggestion}`, () => {
    assert.equal(supportedName(suggestion, printed), supported);
  });
}

test('print-grounded completion retains produce type, fat percentage and fasting distinctions', () => {
  assert.equal(qualifiedReceiptName('Ranch dressing', 'FICTIONAL FRENCH RANCH DRESSING'), 'French Ranch dressing');
  assert.equal(qualifiedReceiptName('Milk', 'FICTIONAL MILK 1.5%'), '1.5% Milk');
  assert.equal(qualifiedReceiptName('Chevdo', 'FICTIONAL FARALI CHEVDO'), 'Farali Chevdo');
  assert.equal(qualifiedReceiptName('Farali chevdo', 'FICTIONAL CHEVDO'), '');
  assert.equal(qualifiedReceiptName('Juice', 'FICTIONAL JUICE NO PULP'), '');
  assert.equal(qualifiedReceiptName('ZXQ', 'ZXQ 3PK'), 'ZXQ');
  assert.equal(qualifiedReceiptName('ZXQ', 'ZXQ X3'), '');
});

test('unbound and unsupported annotations cannot change the source evidence', () => {
  const item = sample('FICTIONAL ORGANIC RICE', { qty: 266, unit: 'g' });
  const supported = { source: item.raw, name: 'Organic rice', section: 'household' };
  const [named] = identifyReceiptItems([item], [supported]);
  assert.equal(named.name, 'Organic rice');
  assert.equal(named.section, 'kitchen');
  for (const key of ['amount', 'qty', 'unit', 'raw']) assert.equal(named[key], item[key]);
  assert.equal(named.receiptName, item.name);
  for (const bad of [{ ...supported, source: 'MISSING SOURCE' }, { ...supported, name: 'Organic avocado' }]) {
    assert.notEqual(identifyReceiptItems([item], [bad])[0].name, bad.name);
  }
});

test('repeated synthetic product codes can repair a letter without merging purchases', () => {
  const [wrong, correct, other] = [sample('FICTIONAL MIVK', { itemNumber: '8888041' }),
    sample('FICTIONAL MILK', { itemNumber: '8888041', cents: 419 }), sample('FICTIONAL MIVK', { itemNumber: '8888042' })];
  const items = identifyReceiptItems([wrong, correct, other]);
  assert.deepEqual(items.map(x => x.receiptName), [correct.name, correct.name, other.name]);
  assert.deepEqual(items.map(x => x.amount), [wrong.amount, correct.amount, other.amount]);
  assert.equal(items[0].ocrName, wrong.name);
  assert.equal(items[0].raw, wrong.raw);
  const varieties = identifyReceiptItems([correct, { ...correct, name: 'FICTIONAL 3% MILK' }]);
  assert.equal(varieties[1].receiptName, 'FICTIONAL 3% MILK');
});

test('unnumbered product lines recover the display name without merging rows', () => {
  const labels = ['ALTO BATH TISSUE', 'ALTO BATH TISSVE', 'ALTO BATH TISSUE'];
  const rows = labels.map(name => sample(name));
  const items = identifyReceiptItems(rows);
  assert.deepEqual(items.map(row => row.receiptName), labels);
  assert.equal(items[1].name, labels[0]);
  assert.deepEqual(items.map(row => row.raw), rows.map(row => row.raw));
  const changed = identifyReceiptItems([rows[0], sample(labels[1], { cents: 319 }), rows[2]]);
  assert.equal(changed[1].name, labels[1]);
});

test('adjacent public SKU matches need independent printed labels and the retailer', () => {
  // https://www.costco.ca/p/-/mini-cucumbers-907-g/100544094
  // https://www.costco.ca/p/-/natrel-fine-filtered-2-milk-4-l/100553304
  const cucumber = sample('MINI CUKES', { itemNumber: '25771', cents: 143 });
  const milk = sample('FINE FILT MILK 2%', { itemNumber: '435259', cents: 729 });
  const inputs = [cucumber, milk];
  const short = rows => rows.map(row => row.name);
  const receipt = inputs.map(row => row.raw).join('\n');
  assert.deepEqual(short(identifyReceiptItems(inputs, [], receipt)), ['Mini cucumbers', 'Fine-filtered milk 2%']);
  assert.deepEqual(short(identifyReceiptItems(inputs, [], 'FAKE MARKET\n' + receipt)), inputs.map(row => row.name));
  assert.equal(identifyReceiptItems([milk], [], milk.raw)[0].name, milk.name);
  const soap = { ...milk, name: 'FINE FILT 2% HAND SOAP' };
  assert.equal(identifyReceiptItems([soap], [], 'COSTCO WHOLESALE')[0].section, 'household');
});

test('quantity, receipt evidence and purchase price survive a shortened merchant label', () => {
  const name = 'PINE RIDGE SPLIT PEANUTS';
  const line = sample(name + ' 520G', { cents: 713 }).raw;
  const [row] = nameItems([line], 'PINE RIDGE GROCERY');
  assert.deepEqual([row.name, row.receiptName, row.qty, row.unit, row.raw, row.amount], ['Split peanuts', name, 520, 'g', line, '7.13']);
  assert.equal(nameItems([line], 'SOME OTHER MARKET')[0].name, name);
  const [leadingSize] = nameItems([sample('740ML FICTIONAL JUICE', { cents: 195 }).raw]);
  assert.equal(leadingSize.receiptName, '740ML FICTIONAL JUICE');
  assert.equal(leadingSize.ocrName, 'FICTIONAL JUICE');
});

test('generated receipt review preserves an opaque line and duplicate purchases', () => {
  const line = sample('FICTIONAL CARROT JUICE', { cents: 129 }).raw;
  const lines = [line, line, sample('ZXQ SPECIAL', { cents: 511 }).raw, 'TOTAL $' + money(129 * 2 + 511)];
  const doc = documentFrom([{ lines, labels: [] }], { name: 'generated.png' }, { ai: true });
  assert.equal(doc.items.length, 3);
  assert.equal(doc.ocr.text, lines.join('\n'));
  assert.deepEqual(doc.items.map(row => row.amount), ['1.29', '1.29', '5.11']);
  assert.deepEqual(doc.items.map(row => row.section), ['kitchen', 'kitchen', '']);
  assert.deepEqual(auditReceipt(doc.ocr.text, doc.items).warnings, []);
});

test('an independent barcode is needed for each flavor in a fictional product range', () => {
  const rows = [sample('QZX GUAVA', { itemNumber: '90000002051' }), sample('QZX LEMON', { itemNumber: '90000002052' })];
  assert.deepEqual(identifyReceiptItems(rows).map(row => row.name), ['Guava', 'Lemon']);
  const withSameCode = [rows[0], { ...rows[1], itemNumber: rows[0].itemNumber }];
  assert.equal(identifyReceiptItems(withSameCode)[0].name, rows[0].name);
  const differentFamily = [rows[0], { ...rows[1], itemNumber: '90005202052' }];
  assert.equal(identifyReceiptItems(differentFamily)[1].name, rows[1].name);
});

test('wrapped unnumbered labels use two complete neighbors and the unit price', () => {
  const price = money(313);
  const lines = [`QZX FOODS LEMON CRACKERS $${price}`, `LEMON CRACKERS $${price}`,
    'QZX FOODS LEMON CRACKERS', `3 @ $${price} $${money(3 * 313)}`];
  const rows = nameItems(lines);
  assert.deepEqual(rows.map(row => row.receiptName), Array(3).fill('QZX FOODS LEMON CRACKERS'));
  assert.equal(rows[1].ocrName, 'LEMON CRACKERS');
  assert.equal(rows[1].raw, lines[1]);
  assert.equal(nameItems([lines[0], 'LEMON CRACKERS $3.19', ...lines.slice(2)])[1].receiptName, 'LEMON CRACKERS');
});

test('conflicting suggestions for an opaque label preserve the literal wording', () => {
  const row = sample('FICTIONAL ORANGE BLUE');
  const options = [{ source: row.raw, name: 'Orange', section: 'kitchen' },
    { source: row.raw, name: 'FICTIONAL ORANGE BLUE', section: 'household' }];
  assert.equal(identifyReceiptItems([row], options)[0].name, row.name);
});

test('a cultivar stays visible when shortening the display label', () => {
  const [row] = nameItems([sample('HASS AVOCADO').raw]);
  assert.equal(row.name, 'Hass avocado');
  assert.equal(row.receiptName, 'HASS AVOCADO');
});
