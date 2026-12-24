import test from 'node:test';
import assert from 'node:assert/strict';
import {parseReceipt,parseReceiptFields,pantryReceipt,expenseReceipt,auditReceipt} from '../receipts/parser.mjs';
import {documentFrom} from '../receipts/document.mjs';

test('centilitre packs preserve their printed unit and import total millilitres',()=>{
 const pack=parseReceiptFields({label:'Sparkling Water 33CL',amount:'6.00',quantityLine:'3 @ 2.00'});
 assert.deepEqual([pack.name,pack.packCount,pack.packSize,pack.packUnit,pack.qty,pack.unit],['Sparkling Water',3,33,'cl',990,'ml']);
 const tray=parseReceiptFields({label:'6 x 25cl Soda',amount:'9.00'});
 assert.deepEqual([tray.qty,tray.unit],[1500,'ml']);
 assert.equal(parseReceiptFields({label:'TEST 250CLIP',amount:'1.50'}).packSize,undefined);
});
test('a glued mass may be followed by a distinct sales unit code, not a model number',()=>{
 const rows=['Beetroot300g VKE','Peas750g UKE','Test300g VKE12','Sample300g MODEL'].map(label=>parseReceiptFields({label,amount:'3.50'}));
 assert.deepEqual(rows.map(r=>r.packSize),[300,750,undefined,undefined]);
});

test('department totals and detached table counts do not become purchases',()=>{
 const text=['Prix unitaire TTC Total TTC','EPICERIE SALÉE (2 produits) 3.00','3.00','2','Test spaghetti 1.50','3','Test rice 2.20','6.60','Total 9.60'];
 const rows=parseReceipt(text.join('\n'));
 assert.deepEqual(rows.map(r=>[r.name,r.amount,r.packCount]),[['Test spaghetti','3.00',2],['Test rice','6.60',3]]);
 assert.match(rows[1].raw,/Test rice 2\.20/);
 assert.equal(parseReceipt('Prix unitaire TTC Total TTC\n3\nTest rice 2.20\n6.65\nTotal 6.65')[0].packCount,1);
});
test('a clipped tax table keeps weighted and counted rows and drops payment details',()=>{
 const rows=parseReceipt('1\nTest rice 1,45 1,45 A T\nTest fruit 1,50 A T\n0,500 kg X 3,00 EUR/kg\nTest pasta 125 3 3,75 AT\nA payef 6,70\nTVA 1,10');
 assert.deepEqual(rows.map(r=>[r.name,r.amount,r.qty,r.unit]),[['Test rice','1.45',1,'pcs'],['Test fruit','1.50',.5,'kg'],['Test pasta','3.75',3,'pcs']]);
});
test('repeated weighed items retain separate amounts with detached tax and scale readings',()=>{
 const lines=['Test fromage 3.30 €','Pesée manuelle','0.300 K9 X 11.00 (/kg 2IS3.30 €','11','Test fromagè','Pesée manuelle','0.300 kg X 11.00 €/kg','ab 6.60','TOTAL [2] Articles'];
 const rows=parseReceipt(lines.join('\n'));
 assert.deepEqual(rows.map(r=>[r.amount,r.qty,r.unit]),[['3.30',.3,'kg'],['3.30',.3,'kg']]);
 assert.ok(rows.every(r=>r.raw.includes('K9')));
 const mismatch=parseReceipt(lines.join('\n').replace('2IS3.30','2IS3.35'));
 assert.ok(!mismatch.some(r=>r.name==='Test fromagè'&&r.amount==='3.30'));
});
test('damaged multiplier requires independent prices and a separate label',()=>{
 const rows=parseReceipt('TEST WRAP\n2\nJ X 1.20€ 3.60\nTEST SOAP\n2 X 1.20e 2.40\nTotal 5 articles 6.00€');
 assert.deepEqual(rows.map(r=>[r.name,r.packCount,r.amount]),[['TEST WRAP',3,'3.60'],['TEST SOAP',2,'2.40']]);
 assert.match(rows[0].warning,/Count calculated/);
 assert.ok(!parseReceipt('TEST WRAP\nJ X 1.20€ 3.70\nTotal 5 articles 3.70€').some(r=>r.packCount===3));
});
test('a detached VAT cell separates an unrecognized heading from the next product',()=>{
 const rows=parseReceipt('SAMPLE PASTA 1.00 €\nSPECIAL CATEGORY\n11\nSAMPLE RICE 2.00 €\nTOTAL [2] Articles');
 assert.deepEqual(rows.map(r=>r.name),['SAMPLE PASTA','SAMPLE RICE']);
});

test('a damaged decimal after a tax code requires independent subtotal evidence and a review',()=>{
 for(const damaged of ['2 35','\n235']){
  const basket='11001 LEMON MRJ 1.00\n11002 OATS MRJ 3.00\n11003 LIME MRJ '+damaged+'\n11004 PEARS MRJ 4.00\nSUBTOTAL ';
  const rows=parseReceipt(basket+'10.35');
  assert.deepEqual(rows.map(r=>r.amount),['1.00','3.00','2.35','4.00']);
  assert.match(rows[2].warning,/decimal point/);
  assert.equal(rows[2].raw,('11003 LIME MRJ '+damaged).replace(' \n','\n'));
  const disputed=parseReceipt(basket+'10.34');
  assert.deepEqual(disputed.map(r=>r.name),['LEMON','OATS','PEARS']);
  assert.equal(parseReceipt(basket).length,3);
 }
 assert.match(auditReceipt('Oats 3.00\nSUBTOTAL 3.02').warnings.join(' '),/do not match/);
});

test('numbered receipt positions remain in evidence but not pantry names',()=>{
 const rows=parseReceipt('1. > SPLIT CASHEWS 500G\n9.99\n2. MILK 1.5L 3.49');
 assert.deepEqual(rows.map(row=>row.name),['SPLIT CASHEWS','MILK']);
 assert.deepEqual(rows.map(row=>row.amount),['9.99','3.49']);
 assert.equal(rows[0].qty,500);
 assert.equal(rows[1].qty,1.5);
 assert.match(rows[0].raw,/^1\. > SPLIT CASHEWS/);
});

test('numbered product takes a barcode line total but never a count rate',()=>{
 const items=parseReceipt('23. CEREAL 200G\n9551234567890 4.99\n24. YOGURT 500G\n955000002 2 x 2.60\n25. MILK 1L 3.50');
 assert.deepEqual(items.map(item=>[item.name,item.amount]),[['CEREAL','4.99'],['MILK','3.50']]);
 assert.match(items[0].raw,/9551234567890 4\.99/);
});

test('a repeated price-first table joins only arithmetically proven rows and stops at payable',()=>{
 const text=['FICTIONAL MARKET','Artikal Kol Cijena Iznos €',
  '2,40','OAT DRINK 1 L 1 x 2,40',
  '3.80','RED LENTILS 500 g 2 x 1,90',
  '2,99','SUNFLOWER OIL 1 L 1 x 2,99',
  'ZA PLATITIE 9,19','VISA 9,19'].join('\n');
 const rows=parseReceipt(text),audit=auditReceipt(text,rows);
 assert.deepEqual(rows.map(({name,qty,unit,packCount,amount,unitPrice})=>
  [name,qty,unit,packCount,amount,unitPrice]),[
  ['OAT DRINK',1,'L',1,'2.40','2.40'],
  ['RED LENTILS',1000,'g',2,'3.80','1.90'],
  ['SUNFLOWER OIL',1,'L',1,'2.99','2.99']]);
 assert.equal(audit.total,'9.19');
 assert.equal(audit.netSum,'9.19');
 assert.deepEqual(audit.warnings,[]);
 assert.match(rows[0].raw,/2,40\nOAT DRINK/);
});

test('a table amount without matching printed arithmetic is not attached to a product',()=>{
 const text=['FICTIONAL MARKET','Artikal Kol Cijena Iznos €',
  '2.40','OAT DRINK 1 L 1 x 2.40',
  '3.80','RED LENTILS 500 g 2 x 1.90',
  '6.50','SUNFLOWER OIL 1 L 1 x 2.99',
  'ZA PLATITIE 12.70'].join('\n');
 const rows=parseReceipt(text);
 assert.equal(rows.length,3);
 assert.equal(rows[2].name,'SUNFLOWER OIL 1 x');
 assert.equal(rows[2].amount,'2.99');
});

test('a leading counted rate and a separately priced bottle deposit reconcile without changing stock',()=>{
 const text=['SAMPLE MARKET','EUR','2 X 1.29','SAMPLE BEVERAGE 1x0.5L FL 2.58 A',
  '2 X 0.08','MW-Pfand 0.08 EUR 0.16*A','SAMPLE JALAPENOS 190g 1.29 B','SUMME [4] 4.03'].join('\n');
 const items=parseReceipt(text),audit=auditReceipt(text,items);
 assert.deepEqual(items.map(item=>[item.qty,item.unit,item.amount,item.packCount]),[[1,'L','2.58',2],[190,'g','1.29',1]]);
 assert.equal(audit.charges,'0.16');
 assert.equal(audit.netSum,audit.total);
 assert.deepEqual(audit.warnings,[]);
});

test('glued package sizes and a reconciled EUR/kg continuation keep stock separate from discounts',()=>{
 const text=['SAMPLE MARKET','Mild Butter250g 1,15','Mild Butter250g 1,15','Bananas Loose 0,85',
  '0,854 × 1,00 EUR/kg','Bread 1,99','-1,00','Rabatt','Mild Butter250g 1,15','SUMME 5,29'].join('\n');
 const rows=pantryReceipt(text),audit=auditReceipt(text,rows);
 assert.equal(rows.length,5);
 assert.deepEqual(rows.filter(row=>row.name==='Mild Butter').map(row=>[row.qty,row.unit,row.amount]),[[250,'g','1.15'],[250,'g','1.15'],[250,'g','1.15']]);
 assert.deepEqual([rows[2].qty,rows[2].unit,rows[2].amount],[0.854,'kg','0.85']);
 assert.match(rows[2].raw,/EUR\/kg/);
 assert.ok(rows.every(row=>!row.name.includes('Rabatt')));
 assert.deepEqual([audit.discounts,audit.netSum,audit.total],['1.00','5.29','5.29']);
 assert.deepEqual(audit.warnings,[]);
});

test('damaged total heading stops footer and a damaged unit digit uses count and line total',()=>{
 const lines=['EXAMPLE MARKET','APPLES 1,00','BANANAS 1,00','POTATOES 1,00','CARROTS 1,00','ORANGES 1,00',
  '70G SAMPLE CHO COOKIE','4 X 1,$9 5,56','REDUCTION -1,00','TOTA(AL 10,56','TOTA(AL 9,56'];
 const doc=documentFrom([{lines,native:true}],{name:'fictional-damaged-footer.jpg'},{ai:true});
 assert.equal(doc.items.length,6);
 assert.equal(doc.items.at(-1).amount,'5.56');
 assert.equal(doc.items.at(-1).packCount,4);
 assert.match(doc.items.at(-1).warning,/unreadable digit/i);
 assert.equal(doc.audit.subtotal,'10.56');
 assert.equal(doc.audit.total,'9.56');
 assert.equal(doc.audit.netSum,'9.56');
 assert.equal(doc.audit.packCount,9);
 assert.equal(doc.items.some(item=>/TOTA|PROMO/.test(item.receiptName)),false);
});

test('discounted till prices, deposit, printed units and OCR zero-g glyph reconcile separately',()=>{
 const lines=['FICTIONAL MARKET','COLOMBIA COFFEE $16.93 F','Reg $21.99','Savings with Prime ($5.06)','SAMPLE 0G KMBCH $9.58 F','Qty 2 $4.79 ea','CRV SGL UNDER 240Z $0.20','Qty 2 $0.10 ea','SAMPLE ARTCHK QRTRS $1.74 F','Qty 2 $0.87 ea','Subtotal: $33.51','Total Savings: -$5.06','Net Sales: $28.45','Total: $28.45','5','Sold Items:'];
 const doc=documentFrom([{lines,native:true}],{name:'fictional-discounted.jpg'},{ai:true});
 assert.deepEqual(doc.items.map(item=>[item.receiptName,item.amount,item.qty,item.packCount,item.section]),[['COLOMBIA COFFEE','16.93',1,1,'kitchen'],['SAMPLE 0G KMBCH','9.58',2,2,'kitchen'],['SAMPLE ARTCHK QRTRS','1.74',2,2,'kitchen']]);
 assert.equal(doc.audit.charges,'0.20');
 assert.equal(doc.audit.netSum,'28.45');
 assert.equal(doc.audit.subtotal,'33.51');
 assert.equal(doc.audit.total,'28.45');
 assert.equal(doc.audit.productCount,5);
 assert.equal(doc.audit.pricingBasis,'discounted-line-prices');
 assert.deepEqual(doc.audit.warnings,[]);
});

test('French amount due and contactless payment stay outside stock before total',()=>{
 const lines=['MARCHE EXEMPLE','PAIN DE MIE SEIGL 2.05 EUR A','SAMPLE COFFEE 6.71 EUR A','MONTANT DU 8,76 EUR','CB SANS CONTACT 8.76 EUR',"Nombre d'articles vendus= 2",'TOTAL ELIGIBLE TRD 8.76 EUR'];
 const doc=documentFrom([{lines,native:true}],{name:'fictional-french.jpg'},{ai:true});
 assert.deepEqual(doc.items.map(item=>[item.receiptName,item.amount,item.section]),[['PAIN DE MIE SEIGL','2.05','kitchen'],['SAMPLE COFFEE','6.71','kitchen']]);
 assert.equal(doc.audit.total,'8.76');
 assert.equal(doc.audit.netSum,'8.76');
 assert.equal(doc.audit.productCount,2);
 assert.deepEqual(doc.audit.warnings,[]);
});

test('French VAT-column receipts keep product names and stop at a combined article and payment footer',()=>{
 const lines=['FICTIONAL MARKET','TVA DESCRIPTION QTE X P.U. MONTANT TIC','6 *100G CHOCO NOIR 6.98€','2 X 3,49€','6 *1L BOISSON SOJA 1.98€','2 X 0,99€','6 *230G WASA FIBRES 1.89€','5 ARTICLE(S) TOTAL A PAYER 10.85€','CB EMV SANS CONTACT EUR 10,85€','Taux TVA Hors Taxe 5.50 1.66'];
 const doc=documentFrom([{lines,native:true}],{name:'fictional-french-vat.jpg'},{ai:true});
 assert.deepEqual(doc.items.map(item=>[item.receiptName,item.amount,item.packCount,item.qty,item.unit,item.section]),[
  ['CHOCO NOIR','6.98',2,200,'g','kitchen'],
  ['BOISSON SOJA','1.98',2,2,'L','kitchen'],
  ['WASA FIBRES','1.89',1,230,'g','kitchen']
 ]);
 assert.match(doc.items[0].raw,/^6 \*100G/);
 assert.equal(doc.audit.total,'10.85');
 assert.equal(doc.audit.productCount,5);
 assert.deepEqual(doc.audit.warnings,[]);
});

test('French department headings do not merge into products or send toiletries to Pantry',()=>{
 const lines=['FICTIONAL MARKET','>> Eplcerie salee','SAMPLE PASTA 2.00','>> Parfumerie/Cosmetique','SAMPLE DEO SPRAY 4.53','>> Charcuterie LS','SAMPLE POULET 1.97','>> Economat','SAC KRAFT 0.15','Total 4 articles 8.65'];
 const doc=documentFrom([{lines,native:true}],{name:'fictional-french-departments.jpg'},{ai:true});
 assert.deepEqual(doc.items.map(item=>[item.receiptName,item.amount,item.section,Boolean(item.excludedFromPantry)]),[
  ['SAMPLE PASTA','2.00','kitchen',false],
  ['SAMPLE DEO SPRAY','4.53','household',false],
  ['SAMPLE POULET','1.97','',true],
  ['SAC KRAFT','0.15','household',false]
 ]);
 assert.equal(doc.audit.total,'8.65');
 assert.equal(doc.audit.productCount,4);
 assert.deepEqual(doc.audit.warnings,[]);
});

test('French separated cents need a matching printed rate and retain every priced line',()=>{
 const lines=['FICTIONAL MARKET','X VENTE $4*','BEURME 290 c 11','BEURME DATE COURTE','0.275 kg X 10.55 €/kg',
  'BISCUITS SUCRES','SAMPLE CHOCO BISCUIT U 110G 1 46 € 11','1 X 1.46 EUR',
  'FROMAGE LS','FROM.PAST.LE BLEU U 250G 2 58 € 11','1 X 2.58 EUR',
  'OEUFS','OEUFS CAL.MIXTE U BTEX12 4 26 € 11','1 X 4.26 EUR',
  'PARFUMERIE','DENT.A/TARTRE TUBE 75ML 4 12 € 13','4 X 1.03 EUR',
  'ULTRA FRAIS','MOUSSE DE VIENNOIS CHOCO.4X90G 1.97 € 11','1 X 1.97 EUR',
  'TOTAL [9] Articles','SOUS-TOTAL 17.29 €'];
 const doc=documentFrom([{lines,native:true}],{name:'fictional-sideways-market.jpg'},{ai:true});
 assert.deepEqual(doc.items.map(item=>[item.receiptName,item.amount,item.packCount,item.section,!!item.excludedFromPantry]),[
  ['BEURME DATE COURTE','2.90',1,'kitchen',false],
  ['SAMPLE CHOCO BISCUIT U','1.46',1,'kitchen',false],
  ['FROM.PAST.LE BLEU U','2.58',1,'',false],
  ['OEUFS CAL.MIXTE U BTEX12','4.26',1,'',true],
  ['DENT.A/TARTRE TUBE','4.12',4,'household',false],
  ['MOUSSE DE VIENNOIS CHOCO.','1.97',1,'',false]
 ]);
 assert.match(doc.items[1].raw,/110G/);
 assert.match(doc.items[4].raw,/75ML/);
 assert.equal(doc.audit.netSum,'17.29');
 assert.equal(doc.audit.packCount,9);
 assert.match(doc.items[0].raw,/BEURME 290 c 11/);
 assert.match(doc.items[1].raw,/1 46 € 11/);
 assert.equal(doc.items.some(item=>/VENTE|BISCUITS SUCRES|PARFUMERIE/.test(item.receiptName)),false);
});

test('an unsupported separated price is not invented from its OCR shape',()=>{
 const text='FICTIONAL MARKET\nFRUIT SPECIAL 7 45 11\nSAMPLE APPLES 1.25 €\nTOTAL [1] Articles\nSOUS-TOTAL 1.25 €';
 const rows=parseReceipt(text);
 assert.deepEqual(rows.map(row=>[row.name,row.amount]),[['SAMPLE APPLES','1.25']]);
});

test('French unit-price tables keep line totals, weighed stock and printed line counts',()=>{
 const lines=['EXAMPLE MARKET','2.55€ UNRELATED SIDE PRINT 2.75','Ticket de vente','Article Q P:U.CUR-Dte EUR',
  'BEURRE DOUX 1,80 1 1,80 A T','07€ TOMATE RONDE 0,90 A T','70€ 0,300 kg X 3,00 EUR/kg',
  'AVOCAT 0,75 3 2,25 AT','FILET DE CANARD 4,20 1 4,20 A T','MAQUEREAUX VIN BLANC 1,00 1 1,00 AT',
  'Nombre de lignes: 5','Total 10,15','Cash 10,15'];
 const doc=documentFrom([{lines,native:true}],{name:'fictional-french-table.jpg'},{ai:true});
 assert.deepEqual(doc.items.map(row=>[row.receiptName,row.amount,row.qty,row.unit,row.section,Boolean(row.excludedFromPantry)]),[
  ['BEURRE DOUX','1.80',1,'pcs','kitchen',false],
  ['TOMATE RONDE','0.90',0.3,'kg','kitchen',false],
  ['AVOCAT','2.25',3,'pcs','kitchen',false],
  ['FILET DE CANARD','4.20',1,'pcs','',true],
  ['MAQUEREAUX VIN BLANC','1.00',1,'pcs','',true]
 ]);
 assert.equal(doc.audit.lineCount,5);
 assert.equal(doc.audit.total,'10.15');
 assert.deepEqual(doc.audit.warnings,[]);
});

test('French table OCR repair keeps damaged amount visible for review',()=>{
 const text='EXAMPLE MARKET\nTicket de vente\nArticle Q P:U.CUR-Dte EUR\nAVOCAT 1,00 1 T1,00 A T\nNombre de lignes: 1\nTotal 11,00';
 const rows=parseReceipt(text),audit=auditReceipt(text,rows);
 assert.deepEqual(rows.map(row=>[row.name,row.amount]),[['AVOCAT','11.00']]);
 assert.match(rows[0].warning,/damaged leading digit/i);
 assert.match(audit.warnings.join(' '),/need review/i);
});

test('Italian till total and payment rows stay outside stock, with meat excluded',()=>{
 const lines=['TEST OLIVE 1,20','TEST POLLO 2,50','TEST GANBERETTI 3,00','TOTALE COMPLESSIVO 6,70','di cui IVA 0,40','Pagamento elettronico 6,70','Importo pagato 6,70'];
 const doc=documentFrom([{lines,native:true}],{name:'synthetic-italian.jpg'},{ai:true});
 assert.deepEqual(doc.items.map(item=>item.amount),['1.20','2.50','3.00']);
 assert.equal(doc.audit.total,'6.70');
 assert.equal(doc.audit.netSum,'6.70');
 assert.equal(doc.items[0].section,'kitchen');
 assert.ok(doc.items[1].excludedFromPantry);
 assert.ok(doc.items[2].excludedFromPantry);
});

test('explicit piece packs use their printed count without changing purchased units',()=>{
 const capsule=parseReceiptFields({label:'L OR ESPRESSO FORZA X30CAPS',amount:'8.99'});
 const tablet=parseReceiptFields({label:'TAB.L-VAISS.FINISH QUANTUM X68',amount:'9.99'});
 const hangers=parseReceiptFields({label:'CINTRE U ECO PLAST.X5',amount:'4.99'});
 assert.deepEqual([capsule.qty,capsule.unit,capsule.packCount,capsule.quantityKnown],[30,'pcs',1,true]);
 assert.deepEqual([tablet.qty,tablet.unit,tablet.packCount,tablet.quantityKnown],[68,'pcs',1,true]);
 assert.deepEqual([hangers.qty,hangers.unit,hangers.packCount,hangers.quantityKnown],[5,'pcs',1,true]);
 const doubled=parseReceipt('TAB.L-VAISS.FINISH QUANTUM X68 19.98 €\n2 X 9.99 €');
 assert.deepEqual(doubled.map(row=>[row.qty,row.unit,row.packCount,row.amount]),[[136,'pcs',2,'19.98']]);
 const unknown=parseReceiptFields({label:'LED LIGHT MODEL X30',amount:'8.99'});
 assert.deepEqual([unknown.name,unknown.qty,unknown.quantityKnown],['LED LIGHT MODEL X30',1,false]);
});

test('a receipt deposit is a bill charge, not stock or an extra purchased item',()=>{
 const lines=['FRESHCO','Yog Drink Ayran $1.79 HC','Simply Chy Limeade $3.19 H','+Deposit $0.10','Cherries Red $6.16 C','0.935 kg @ $6.59 / kg','INSTANT SAVINGS','-$1.00','SUBTOTAL $10.24','3','NUMBER OF ITEMS'];
 const doc=documentFrom([{lines,native:true}],{name:'synthetic-freshco.jpg'},{ai:true});
 assert.deepEqual(doc.items.map(row=>[row.receiptName,row.amount,row.qty,row.unit,row.section]),[
  ['Yog Drink Ayran','1.79',1,'pcs','kitchen'],['Simply Chy Limeade','3.19',1,'pcs','kitchen'],['Cherries Red','6.16',0.935,'kg','kitchen']
 ]);
 assert.equal(doc.audit.itemSum,'11.14');
 assert.equal(doc.audit.charges,'0.10');
 assert.equal(doc.audit.discounts,'1.00');
 assert.equal(doc.audit.netSum,'10.24');
 assert.equal(doc.audit.productCount,3);
 assert.equal(doc.audit.packCount,3);
 assert.deepEqual(doc.audit.warnings,[]);
 assert.equal(doc.ocr.text,lines.join('\n'));
});

test('a priced bottle deposit is a charge and a zero-dollar department heading is not stock',()=>{
 const text='SAMPLE MARKET\nGROCERY $0.00\nSAMPLE SODA $13.99\nDEPOSIT 1 $0.60\nSUBTOTAL $14.59\nTAX $1.82\nTOTAL $16.41';
 const rows=parseReceipt(text),audit=auditReceipt(text,rows);
 assert.deepEqual(rows.map(row=>[row.name,row.amount,row.department]),[['SAMPLE SODA','13.99','kitchen']]);
 assert.equal(audit.charges,'0.60');assert.equal(audit.netSum,'14.59');assert.deepEqual(audit.warnings,[]);
});

test('German till positions include a deposit but payment and tax are not stock',()=>{
 const lines=['MUSTER MARKT','HAFERFLOCKEN 2,50 A','APFELSAFT 3,00 B','Pfand 0,25*B','Posten: 3','SUMME € 5,75','EC-Cash 5,75','Betrag EUR 5,75','MWSt NETTO MWSt UMSATZ','A 7% 5,50'];
 const doc=documentFrom([{lines,native:true}],{name:'fictional-german-receipt.jpg'},{ai:true});
 assert.deepEqual(doc.items.map(row=>[row.receiptName,row.amount]),[['HAFERFLOCKEN','2.50'],['APFELSAFT','3.00']]);
 assert.equal(doc.audit.charges,'0.25');
 assert.equal(doc.audit.total,'5.75');
 assert.equal(doc.audit.productCount,3);
 assert.equal(doc.audit.packCount,2);
 assert.equal(doc.audit.tillPositions,3);
 assert.equal(doc.audit.netSum,'5.75');
 assert.deepEqual(doc.audit.warnings,[]);
});

test('German food, meat, and rennet-uncertain cheese receive conservative sections',()=>{
 const lines=['MUSTER MARKT','BIO OLIVENÖL 4,50 A','NATUR HUMMUS 1,20 A','SALAMI 2,30 A','SCHINKENWÜRFEL 2,40 A','HÄHNCHENBRUST 3,10 A','BERGKÄSE 2,70 A','SUMME € 16,20'];
 const doc=documentFrom([{lines,native:true}],{name:'fictional-german-food.jpg'},{ai:true});
 assert.deepEqual(doc.items.map(row=>row.section),['kitchen','kitchen','','','','']);
 assert.deepEqual(doc.items.map(row=>Boolean(row.excludedFromPantry)),[false,false,true,true,true,false]);
});

test('conflicting leading size and standalone German discount notice require stock review without changing prices',()=>{
 const milk=parseReceiptFields({label:'6L TEST FRISCHMILCH 1L',amount:'1.90',quantityLine:'2 X 0.95'});
 assert.deepEqual([milk.amount,milk.packCount,milk.qty,milk.unit],['1.90',2,2,'L']);
 assert.equal(milk.measurementConflict,true);
 assert.equal(milk.quantityKnown,false);
 const text=['MUSTER MARKT','6L TEST FRISCHMILCH 1L 1.90 B','-0.10','Preisaenderung','GURKEN 0.77 B','SUMME 2.57'].join('\n');
 const rows=parseReceipt(text);
 assert.equal(rows.length,2);
 assert.deepEqual(rows.map(row=>[row.amount,row.qty,row.unit]),[['1.90',1,'L'],['0.77',1,'pcs']]);
 assert.equal(rows[0].quantityKnown,false);
 assert.match(rows[0].warning,/Two different package sizes/);
 assert.equal(rows[1].name,'GURKEN');
});

test('German compound food names route to pantry while meat and verified gelatin candy stay out',()=>{
 const lines=['MUSTER MARKT','SONNBLUMENOEL 1L 1,89','ERDAEPFEL 2KG 2,29','NATURJOGH. 500G 0,89',
  'BANANEN LOSE 0,85','KNOBLAUCH 150G 1,49','BUTTERMILDGESAUERT250G 1,15','WELTMEISTERBROT 750G 1,99',
  'HACKFLEISCH GEMISCHT 500G 3,49','HARIBO MAOAM KRACHER 200G 1,39','SUMME 15,42'];
 const doc=documentFrom([{lines,native:true}],{name:'fictional-german-compounds.jpg'},{ai:true});
 assert.deepEqual(doc.items.slice(0,7).map(row=>row.section),Array(7).fill('kitchen'));
 assert.deepEqual(doc.items.slice(7).map(row=>Boolean(row.excludedFromPantry)),[true,true]);
});

test('bottle price with included deposits keeps its product, units and expense without pantry stock',()=>{
 const lines=['SAMPLE LIQUOR STORE','SAMPLE WINE','90001234 01250ML DEP .10 ea.','(4 @ 5.00) 20.40','Total 20.40','Deposit (DEP) 0.40','Gift Card 10.00','Visa 10.40'];
 const doc=documentFrom([{lines,native:true}],{name:'synthetic-bottle.jpg'},{ai:true});
 assert.equal(doc.items.length,1);
 assert.deepEqual(doc.items.map(({name,amount,qty,unit,packCount,includedDeposit,section})=>({name,amount,qty,unit,packCount,includedDeposit,section})),[
  {name:'SAMPLE WINE',amount:'20.40',qty:5000,unit:'ml',packCount:4,includedDeposit:0.4,section:''}
 ]);
 assert.equal(doc.items[0].excludedFromPantry,true);
 assert.equal(doc.audit.netSum,'20.40');
 assert.deepEqual(doc.warnings,[]);
 const verified=documentFrom([{lines:['LCB0','BABY DUCK','00001123 00750ML DEP .20 ea.','(2 @ 8.75) 17.90','Total 17.90'],native:true}],{name:'synthetic-verified-bottle.jpg'},{ai:true});
 assert.equal(verified.items[0].name,'Baby Duck');
 assert.equal(verified.items[0].excludedFromPantry,true);
});

test('a dated zero-value header is metadata, and possessive spelling may shorten a grounded food label',()=>{
 const lines=['SAMPLE GROCERY','01/01/24 $0.00','PRODUCE','(SALE) WHITE POMELO W $1.50','(SALE) RED POMELO W $2.50','DELI','FF SHEPHERDS PURSE FILLING W $3.00','TOTAL $7.00','Item count: 3'];
 const doc=documentFrom([{lines,native:true,labels:[{line:6,name:"Shepherd's purse filling",section:'pantry'}]}],{name:'synthetic-bilingual.jpg'},{ai:true});
 assert.deepEqual(doc.items.map(row=>row.name),['WHITE POMELO','RED POMELO',"Shepherd's purse filling"]);
 assert.deepEqual(doc.items.map(row=>row.amount),['1.50','2.50','3.00']);
 assert.equal(doc.audit.packCount,3);
 assert.deepEqual(doc.warnings,[]);
});

test('French price tax codes and EUR quantity continuations retain each purchased line',()=>{
 const lines=['SAMPLE MARCHE','AIDES A LA CUISINE','TEST BOUILLON LEGUMES € 1,22 5','1 X 1,22 EUR','CONSERVES DE POISSON','TEST THON 2,40 € 5','ULTRA FRAIS','TEST YAOURT 125G 3,00 € 5','TOTAL [3] Articles','SOUS-TOTAL 6,62 €'];
 const doc=documentFrom([{lines,native:true}],{name:'fictional-french-market.jpg'},{ai:true});
 assert.deepEqual(doc.items.map(row=>[row.receiptName,row.amount,row.packCount,row.section]),[
  ['TEST BOUILLON LEGUMES','1.22',1,'kitchen'],
  ['TEST THON','2.40',1,''],
  ['TEST YAOURT','3.00',1,'kitchen']
 ]);
 assert.equal(doc.items[1].excludedFromPantry,true);
 assert.equal(doc.audit.productCount,3);
 assert.equal(doc.audit.packCount,3);
});

test('damaged euro rates and interposed VAT glyphs keep purchases and safe French departments',()=>{
 const lines=['EXAMPLE MARKET','>> EPICERIE','PLAIN WRAPS 370G','2','2 X 1.004 2.00 2','» LIQUIDE','CIOREBRET BRUT 75CL 1.92 5','>» EMTRETIEN','GOMME NETTOYANTE 0.79 5','» CHARCUTERIE TRAITEUR LS','6GALET SARRASIN 300G 1.89 2','> CREMERIE FROMAGE LS','EMMENTAL 200G 1.94 2','DEUFS SOL 408G 1.49 2','>> PERMANENTS','PILES SPE CR2032 1P','2 X 1.994 3.98 5','Total 9 articles 14.01 €'];
 const doc=documentFrom([{lines,native:true}],{name:'synthetic-french-ocr.jpg'},{ai:true});
 assert.deepEqual(doc.items.map(item=>[item.amount,item.packCount,item.section,Boolean(item.excludedFromPantry)]),[
  // A damaged OEUFS SOL label is still an egg purchase. Keep it on the
  // bill and out of the vegetarian pantry, even under a dairy heading.
  ['2.00',2,'kitchen',false],['1.92',1,'',true],['0.79',1,'household',false],['1.89',1,'',false],['1.94',1,'',false],['1.49',1,'',true],['3.98',2,'household',false]
 ]);
 assert.equal(doc.audit.netSum,'14.01');
 assert.equal(doc.audit.packCount,9);
 assert.deepEqual(doc.warnings,['Some products need review. Check the flagged items against the photo before adding them.']);
});

test('French section headings are whole lines; similar product names stay products',()=>{
 const rows=parseReceipt('EPICES\nTEST EPICES DOUCES 1,50 € 5\nTEST PATES AU RIZ 2,50 € 5\nTOTAL 4,00 €');
 assert.deepEqual(rows.map(row=>[row.name,row.amount]),[
  ['TEST EPICES DOUCES','1.50'],['TEST PATES AU RIZ','2.50']
 ]);
});

test('French OCR euro glyph repairs keep exact transcript and separate vegetarian pasta from meat',()=>{
 const lines=['SAMPLE MARCHE','FRUITS ET LEGUMES','TEST TOMATES 2,50 ( 11','LIQUIDES','TEST JUS 7,26 6 11','3 X 2,42 (','CHARC.TRAIT.SAUC.SECS L','TEST JAMBON 4,00 € 11','TORTELLINI RICOTT.EPINA.U 300G 2,23 ( 11','TOTAL 6 Article(s) 16, - €','RESTE A PAYER 16, - €'];
 const doc=documentFrom([{lines,native:true}],{name:'fictional-damaged-euro.jpg'},{ai:true});
 assert.equal(doc.ocr.text,lines.join('\n'));
 assert.deepEqual(doc.items.map(row=>[row.receiptName,row.amount,row.packCount,row.section,Boolean(row.excludedFromPantry)]),[
  ['TEST TOMATES','2.50',1,'kitchen',false],
  ['TEST JUS','7.26',3,'kitchen',false],
  ['TEST JAMBON','4.00',1,'',true],
  ['TORTELLINI RICOTT.EPINA.U','2.23',1,'kitchen',false],
 ]);
});

test('a legible French item-count footer keeps euro repair when subtotal OCR is damaged',()=>{
 const lines=['SAMPLE MARCHE','FRUITS','TEST TOMATES 2,50 ( 11','TEST RAISIN 1,00 6 11','TOTAL [2] Articles 3,50 €','SOUS-TUTAL 3,50 €'];
 const doc=documentFrom([{lines,native:true}],{name:'fictional-french-damaged-subtotal.jpg'},{ai:true});
 assert.equal(doc.ocr.text,lines.join('\n'));
 assert.deepEqual(doc.items.map(row=>[row.receiptName,row.amount]),[['TEST TOMATES','2.50'],['TEST RAISIN','1.00']]);
 assert.equal(doc.audit.productCount,2);
 assert.equal(doc.audit.packCount,2);
 assert.equal(doc.audit.netSum,'3.50');
});

test('an OCR-damaged pack size cannot masquerade as a known one-piece stock quantity',()=>{
 const rows=parseReceipt('TEST RIZ IKG 3,18 € 5\n1 X 3,18 EUR\nTEST PASTA S00G 1,06 € 5\nTEST YOGURT 8X1256 3,50 € 5\nTOTAL 7,74 €');
 assert.equal(rows.length,3);
 for(const row of rows){assert.equal(row.quantityKnown,false);assert.match(row.warning,/package size may have been misread/);}
});

test('bilingual receipt annotations and multi-buy lines keep every separate purchase',()=>{
 const text=['SAMPLE MARKET','GROCERY $0.00','SAMPLE WASABI $6.59','示例山葵 90G','SAMPLE SPICE $2.99','示例香料','(SALE) SAMPLE MUSTARD STEM','191509 3 @3/$6.97 W $6.97','示例芥菜','(SALE) SAMPLE NOODLES $4.49','示例麵','DELI','SAMPLE SOY DRINK','2 @ $2.99ea. W $5.98','示例豆漿','TOTAL $27.02'].join('\n');
 const rows=parseReceipt(text),audit=auditReceipt(text,rows);
 assert.deepEqual(rows.map(row=>[row.name,row.amount,row.qty,row.unit]),[
  ['SAMPLE WASABI','6.59',1,'pcs'],['SAMPLE SPICE','2.99',1,'pcs'],['SAMPLE MUSTARD STEM','6.97',3,'pcs'],['SAMPLE NOODLES','4.49',1,'pcs'],['SAMPLE SOY DRINK','5.98',2,'pcs']
 ]);
 assert.equal(rows[2].itemNumber,'191509');assert.equal(rows[2].quantityKnown,true);
 assert.match(rows[0].raw,/示例山葵/);assert.match(rows[2].raw,/示例芥菜/);
 assert.equal(audit.netSum,'27.02');assert.deepEqual(audit.warnings,[]);
 // A Chinese-only product followed by a separate price must not be swallowed
 // as a translation of the preceding purchase.
 const separate=parseReceipt('SAMPLE RICE $2.00\n示例豆腐\n$3.00\nTOTAL $5.00');
 assert.equal(separate.length,2);assert.equal(separate[1].amount,'3.00');
});

test('Costco item codes, OCR O/0, discounts and product types survive a whole receipt',()=>{
 const lines=[
  'OSTCO WHOLESALE',
  '430 XL EGGS 9.00',
  '1346909 KS ORG 2% 4L 10.00',
  '2919781 Z0A 25.00 H',
  '2064222 TPD/2919781 4.00- H',
  '2908438 BIOSTEEL 30.00 H',
  'SUBTOTAL 70.00',
  'TOTAL 72.00',
  'TOTAL NUMBER OF ITEMS SOLD = 4',
  'TOTAL DISCOUNT(S) $4.00',
 ];
 const doc=documentFrom([{lines,native:true}], 'synthetic-costco', {ai:true});
 assert.deepEqual(doc.items.map(({name,qty,unit,section,itemNumber})=>({name,qty,unit,section,itemNumber})),[
  {name:'XL EGGS',qty:1,unit:'pcs',section:'',itemNumber:'430'},
  {name:'Organic milk 2%',qty:4,unit:'L',section:'kitchen',itemNumber:'1346909'},
  {name:'Energy drink',qty:1,unit:'pcs',section:'kitchen',itemNumber:'2919781'},
  {name:'Sports drink',qty:1,unit:'pcs',section:'kitchen',itemNumber:'2908438'},
 ]);
 assert.deepEqual(doc.items.map(item=>item.amount),['9.00','10.00','25.00','30.00']);
 assert.equal(doc.items[0].excludedFromPantry,true);
 assert.equal(doc.items[2].receiptName,'Z0A');
 assert.equal(doc.audit.packCount,4);
 assert.equal(doc.audit.netSum,'70.00');
 assert.equal(doc.audit.total,'72.00');
 assert.deepEqual(doc.warnings,[]);
});

test('a priced count line before its label belongs to the following purchase',()=>{
 const lines=['STCC','VHOLESALE','***START OF PRE-SCANNED ITEMS***','1346909 KS ORG 2% 4L 10.29','2 @ 9.69 19.38','430 XL EGGS','***END OF PRE-SCANNED ITEMS***','TOTAL NUMBER OF PRE-SCANNED ITEMS= 3','SUBTOTAL 29.67'];
 const doc=documentFrom([{lines,native:true}], 'synthetic-forward-rate', {ai:true});
 assert.deepEqual(doc.items.map(({name,amount,qty,unit,section})=>({name,amount,qty,unit,section})),[
  {name:'Organic milk 2%',amount:'10.29',qty:4,unit:'L',section:'kitchen'},
  {name:'XL EGGS',amount:'19.38',qty:2,unit:'pcs',section:''},
 ]);
 assert.equal(doc.items[1].excludedFromPantry,true);
 assert.equal(doc.audit.packCount,3);
 assert.deepEqual(doc.warnings,[]);
});

test('a grocery savings footer cannot become products or erase pack rates',()=>{
 const lines=['FRESHCO','Tomatos Diced No Slt $11.94 C','6 @ 1/ $1.99','YOU SAVED $4.20','Milk 2% 1X4L $12.88 C','2 @ 1/ $6.44','YOUR DISCOUNT $1.35','Vinegar $1.69 C','INSTANT SAVINGS -$2.00','CocaCola Zero Can $25.96×HC','2 @ $12.98','YOU PRICE MATCHED & SAVED $6.02','SUBTOTAL $49.12','TOTAL $50.00'];
 const doc=documentFrom([{lines,native:true}], 'synthetic-grocery-savings', {ai:true});
 assert.deepEqual(doc.items.map(({amount,qty,unit,section})=>({amount,qty,unit,section})),[
  {amount:'11.94',qty:6,unit:'pcs',section:'kitchen'},
  {amount:'12.88',qty:8,unit:'L',section:'kitchen'},
  {amount:'1.69',qty:1,unit:'pcs',section:'kitchen'},
  {amount:'25.96',qty:2,unit:'pcs',section:'kitchen'},
 ]);
 assert.equal(doc.audit.discounts,'3.35');
 assert.equal(doc.audit.netSum,'49.12');
 assert.deepEqual(doc.warnings,[]);
});

test('hyphenated stock numbers stay separate from names and measurements',()=>{
 const rows=parseReceipt('527-8910-2 TEST STORAGE BOX $7.25\n3 638-1029-4 TEST TOWEL $9.00');
 assert.deepEqual(rows.map(({name,itemNumber,qty,unit,amount})=>({name,itemNumber,qty,unit,amount})),[
  {name:'TEST STORAGE BOX',itemNumber:'527-8910-2',qty:1,unit:'pcs',amount:'7.25'},
  {name:'TEST TOWEL',itemNumber:'638-1029-4',qty:3,unit:'pcs',amount:'9.00'},
 ]);
 const other=parseReceipt('2026-10-24 TEST NOTE $1.00\n555-010-1234 TEST CONTACT $2.00');
 assert.equal(other[0].itemNumber,undefined);assert.ok(other[0].name.startsWith('2026-10-24'));
 assert.equal(other[1].itemNumber,undefined);assert.ok(other[1].name.startsWith('555-010-1234'));
});

test('a numeric item code before PC is not a billion-piece package',()=>{
 const row=parseReceiptFields({label:'06038389781 PC GIGANTICO BUN MRJ',amount:'12.00',quantityLine:'4 @ $3.00 MRJ'});
 assert.equal(row.name,'PC GIGANTICO BUN');
 assert.equal(row.itemNumber,'06038389781');
 assert.equal(row.qty,4);
 assert.equal(row.unit,'pcs');
 assert.equal(row.packSize,undefined);
 assert.equal(row.warning,undefined);
});

test('a terminal OCR dot after a price does not merge adjacent purchases',()=>{
 const rows=parseReceipt('4032 WMELON RED SDLS MRJ 3.44.\n(2)4090 SPINACH BUNCHED MRJ\n2 @ $2.79 5.58\nSUBTOTAL 9.02');
 assert.deepEqual(rows.map(({name,amount,qty})=>({name,amount,qty})),[
  {name:'WMELON RED SDLS',amount:'3.44',qty:1},
  {name:'SPINACH BUNCHED',amount:'5.58',qty:2},
 ]);
 const offers=parseReceipt("TEST YOGURT 5.99\nIn-Sture Offers 500 Pts\n(3)18275700051 BRAR'S MALAI PAN MRJ\n3 @ $6.29 18.87\nSUBTOTAL 24.86");
 assert.deepEqual(offers.map(({name,amount})=>({name,amount})),[
  {name:'TEST YOGURT',amount:'5.99'},
  {name:"BRAR'S MALAI PAN",amount:'18.87'},
 ]);
});

test('OCR letter O inside a printed metric pack size can be read as zero',()=>{
 const rows=parseReceipt('MTR RICE IDLI MIX 50OGM 13.16\n4 @ $3.29\nSESAME SEED BROWN 80OGM 5.49\nSESAME SEED BROWN 8O0GM 5.49\nCROWN 20OZ OATS 4.99');
 assert.deepEqual(rows.map(({name,qty,unit})=>({name,qty,unit})),[
  {name:'MTR RICE IDLI MIX',qty:2000,unit:'g'},
  {name:'SESAME SEED BROWN',qty:800,unit:'g'},
  {name:'SESAME SEED BROWN',qty:800,unit:'g'},
  {name:'CROWN OATS',qty:566.990463,unit:'g'},
 ]);
 assert.match(rows[0].raw,/50OGM/);
});

test('a single OCR-damaged tax marker after a printed price retains the purchase',()=>{
 const rows=parseReceipt('3458556 TIDE COLDWTR 27.99 H\n3458556 TIDE COLDWTR 27.99 工\nSUBTOTAL 55.98');
 assert.deepEqual(rows.map(({name,amount})=>({name,amount})),[
  {name:'TIDE COLDWTR',amount:'27.99'},
  {name:'TIDE COLDWTR',amount:'27.99'},
 ]);
 assert.match(rows[1].raw,/27\.99 工/);
});

test('OCR-damaged numeric item codes do not become product names',()=>{
 const rows=parseReceiptFields({label:'057379(501 TEST WATERS',amount:'4.75'});
 assert.equal(rows.name,'TEST WATERS');assert.equal(rows.raw,'057379(501 TEST WATERS $4.75');
 const lines=parseReceipt('0603838:100 TEST CORN $4.99\n252411V TEST PEPPER $10.99\n*4087 TEST TOMATO $3.00');
 assert.deepEqual(lines.map(r=>r.name),['TEST CORN','TEST PEPPER','TEST TOMATO']);
 assert.equal(parseReceipt('(2)0333#367101 TEST CUCUMBER $2.58')[0].name,'TEST CUCUMBER');
 assert.equal(parseReceipt('2026-10-24 TEST NOTE $1.00')[0].name,'2026-10-24 TEST NOTE');
 assert.equal(parseReceipt('7UP TEST SODA $2.00')[0].name,'7UP TEST SODA');
 const slash=parseReceipt('98765432/123 TEST OATS $3.99\nTOTAL $3.99')[0];
 assert.equal(slash.name,'TEST OATS');
 assert.equal(slash.itemNumber,'98765432/123');
 assert.equal(slash.amount,'3.99');
 assert.equal(slash.raw,'98765432/123 TEST OATS $3.99');
 assert.equal(parseReceipt('2026/10/24 TEST NOTE $1.00')[0].name,'2026/10/24 TEST NOTE');
});

test('a digit-damaged department heading stays separate from the next priced product',()=>{
 const text='21-6ROCERY\n03904700115 TEST SHORTBREAD $5.49\n0333836!162 TEST ROMAINE $4.99\n41-HOME\n123456 TEST SOAP $2.49\nSUBTOTAL $12.97';
 const rows=parseReceipt(text);
 assert.deepEqual(rows.map(({name,amount,department})=>({name,amount,department})),[
  {name:'TEST SHORTBREAD',amount:'5.49',department:'kitchen'},
  {name:'TEST ROMAINE',amount:'4.99',department:'kitchen'},
  {name:'TEST SOAP',amount:'2.49',department:'household'},
 ]);
 assert.equal(rows[1].raw,'0333836!162 TEST ROMAINE $4.99');
});

test('repeated OCR decoration cannot merge a basket heading into the first priced product',()=>{
 const rows=parseReceipt('哈哈哈哈哈哈 BASKET HEADER\n1234567 TEST OATS $4.25\n1234568 TEST RICE $5.50\nTOTAL $9.75');
 assert.deepEqual(rows.map(({name,amount})=>({name,amount})),[
  {name:'TEST OATS',amount:'4.25'},
  {name:'TEST RICE',amount:'5.50'},
 ]);
});

test('a currency glyph read as s is repaired only when quantity and line total reconcile',()=>{
 const rows=parseReceipt('TEST MALAI PAN\n3 @ s6.29 18.87\nTEST YOGURT 5.99\nTOTAL 24.86');
 assert.deepEqual(rows.map(({name,amount,qty})=>({name,amount,qty})),[
  {name:'TEST MALAI PAN',amount:'18.87',qty:3},
  {name:'TEST YOGURT',amount:'5.99',qty:1},
 ]);
 const structured=parseReceiptFields({label:'TEST MALAI PAN',amount:'18.87',quantityLine:'3 @ s6.29'});
 assert.equal(structured.qty,3);
 assert.equal(structured.unitPrice,'6.29');
 assert.equal(structured.warning,undefined);
 const mismatch=parseReceiptFields({label:'TEST MALAI PAN',amount:'17.87',quantityLine:'3 @ s6.29'});
 assert.equal(mismatch.qty,1);
 assert.match(mismatch.warning,/not understood/);
 assert.deepEqual(parseReceipt('TEST MALAI PAN\n3 @ s6.29 17.87\nTEST YOGURT 5.99').map(row=>row.name),['TEST YOGURT']);
});

test('a printed POS marker after the unit price does not hide purchased quantity',()=>{
 const row=parseReceiptFields({label:'SPINACH BUNCHED',amount:'5.58',quantityLine:'2 @ $2.79 MRJ'});
 assert.equal(row.qty,2);assert.equal(row.unit,'pcs');assert.equal(row.unitPrice,'2.79');assert.equal(row.warning,undefined);
 assert.match(row.raw,/2 @ \$2\.79 MRJ/);
 assert.deepEqual(parseReceipt('SPINACH BUNCHED 5.58\n2 @ $2.79 MRJ\nTOTAL 5.58').map(item=>[item.name,item.qty,item.amount]),[['SPINACH BUNCHED',2,'5.58']]);
 const unknown=parseReceiptFields({label:'SPINACH BUNCHED',amount:'5.58',quantityLine:'2 @ $2.79 EXTRA'});
 assert.equal(unknown.qty,1);assert.match(unknown.warning,/not understood/);
});

test('a wrapped package size below the current priced product adds stock without changing price',()=>{
 const rows=parseReceipt('TEST CRACKERS $3.49\n400G\nTEST OATS $6.00\n3 @ $2.00\n250GM\nTOTAL $9.49');
 assert.deepEqual(rows.map(({name,qty,unit,packCount,amount})=>({name,qty,unit,packCount,amount})),[
  {name:'TEST CRACKERS',qty:400,unit:'g',packCount:1,amount:'3.49'},
  {name:'TEST OATS',qty:750,unit:'g',packCount:3,amount:'6.00'},
 ]);
 assert.equal(rows[0].raw,'TEST CRACKERS $3.49\n400G');
 const conflict=parseReceipt('TEST MILK 2L $6.00\n1L')[0];
 assert.equal(conflict.qty,2);assert.equal(conflict.unit,'L');assert.match(conflict.warning,/conflicts/);assert.equal(conflict.unmatchedQuantity,'1L');
 const separated=parseReceipt('TEST SOAP $2.00\nDiscount -$0.25\n400G\nTEST PEARS $3.00');
 assert.equal(separated[0].qty,1);assert.equal(separated[1].qty,1);
});

test('receipt prices and tax flags never become product names or pantry quantities',()=>{
 const rows=pantryReceipt('FAMILY MARKET\n123 Main Street\n123456 MILK 2L    $5.99 F\nBASMATI RICE 5 kg  18.49H\nBREAD 3.49 A\nSUBTOTAL 27.97\nHST 1.20\nTOTAL 29.17\nVISA 29.17\nTHANK YOU');
 assert.deepEqual(rows.map(({name,qty,unit,amount,quantityKnown,pick})=>({name,qty,unit,amount,quantityKnown,pick})),[
  {name:'MILK',qty:2,unit:'L',amount:'5.99',quantityKnown:true,pick:false},
  {name:'BASMATI RICE',qty:5,unit:'kg',amount:'18.49',quantityKnown:true,pick:false},
  {name:'BREAD',qty:1,unit:'pcs',amount:'3.49',quantityKnown:false,pick:false},
 ]);
 const reversedTax=parseReceipt('TEST SOAP $2.00\n13% HST $0.26\nTOTAL $2.26');
 assert.deepEqual(reversedTax.map(({name,amount})=>({name,amount})),[{name:'TEST SOAP',amount:'2.00'}]);
 assert.equal(parseReceipt('SOUR CREAM 13% $4.00')[0].name,'SOUR CREAM 13%');
});
test('counts, weights, decimal commas and currency-prefixed whole prices are distinct fields',()=>{
 const rows=parseReceipt('2 x YOGURT 500g 4.98\nAPPLES 3 @ 0.99 2.97 T\nTOMATOES 0.742 kg @ 2.99/kg 2.22 F\nTOFU 400 g €3,49\nLENTILS 1kg ₹120\nRICE 5 kg Rs. 450.00');
 assert.deepEqual(rows.map(({name,qty,unit,amount})=>({name,qty,unit,amount})),[
  {name:'YOGURT',qty:1000,unit:'g',amount:'4.98'},
  {name:'APPLES',qty:3,unit:'pcs',amount:'2.97'},
  {name:'TOMATOES',qty:.742,unit:'kg',amount:'2.22'},
  {name:'TOFU',qty:400,unit:'g',amount:'3.49'},
  {name:'LENTILS',qty:1,unit:'kg',amount:'120.00'},
  {name:'RICE',qty:5,unit:'kg',amount:'450.00'},
 ]);
});
test('wrapped item and weight lines attach to the product while repeated purchases stay separate',()=>{
 const rows=parseReceipt('BANANAS\n0.742 kg @ 2.99/kg 2.22 F\nMILK 2L\n5.99 F\nTOFU 3.49\nTOFU 3.49\nGST 0.20\nDISCOUNT -1.00\n2 @ 1.00 2.00');
 assert.equal(rows.length,4);assert.equal(rows[0].name,'BANANAS');assert.equal(rows[0].qty,.742);assert.equal(rows[0].unit,'kg');assert.equal(rows[1].name,'MILK');assert.equal(rows[1].qty,2);assert.equal(rows[1].amount,'5.99');assert.equal(rows[2].name,'TOFU');assert.equal(rows[3].name,'TOFU');
});
test('expense drafts use the line total, omit receipt metadata, and skip ambiguous numeric columns',()=>{
 const text='MILK 2L 5.99 F\nRICE 2 @ 3.00 6.00\nBREAD 2 1.99 3.98\nTOTAL 15.97\nCARD 15.97';
 const rows=expenseReceipt(text);assert.deepEqual(rows.map(({name,amount})=>({name,amount})),[{name:'MILK',amount:'5.99'},{name:'RICE',amount:'6.00'}]);assert.equal(rows[1].raw,'RICE 2 @ 3.00 6.00');
});

test('wrapped product names retain the full flavour, size and leading fat qualifier',()=>{
 const rows=parseReceipt('TEST BRAND PICKLE MASALA 250G\nSWEET\n2 @ $4.49 $8.98\nTEST BRAND SPICY VEGGIE BURGERS\n400G $4.99\n35%\nTEST BRAND WHIPPING CREAM $8.99\nTOTAL $22.96');
 assert.equal(rows.length,3);
 assert.equal(rows[0].name,'TEST BRAND PICKLE MASALA SWEET');
 assert.equal(rows[0].qty,500);
 assert.equal(rows[0].raw,'TEST BRAND PICKLE MASALA 250G\nSWEET\n2 @ $4.49 $8.98');
 assert.equal(rows[1].name,'TEST BRAND SPICY VEGGIE BURGERS');
 assert.equal(rows[1].qty,400);
 assert.equal(rows[2].name,'35% TEST BRAND WHIPPING CREAM');
});
test('wrapped repeated products keep every price and do not absorb the receipt heading',()=>{
 const text='FAMILY MARKET\n123 Main Street\n35%\n$8.99\nTEST WHIPPING CREAM\n35%\nTEST WHIPPING CREAM $8.99\nTEST SPICY SNACK\nTEST CHEVDO $1.69 Tx1\nTEST SPICY SNACK\nTEST CHEVDO $1.69 Tx]\nTEST SPICY SNACK\nTEST CHEVDO\n13 @ $1.69ea. $21.97 Tx1\nSUBTOTAL $43.33\nTOTAL $43.33';
 const rows=parseReceipt(text);
 assert.deepEqual(rows.map(({name,amount,qty})=>({name,amount,qty})),[
  {name:'35% TEST WHIPPING CREAM',amount:'8.99',qty:1},
  {name:'35% TEST WHIPPING CREAM',amount:'8.99',qty:1},
  {name:'TEST SPICY SNACK TEST CHEVDO',amount:'1.69',qty:1},
  {name:'TEST SPICY SNACK TEST CHEVDO',amount:'1.69',qty:1},
  {name:'TEST SPICY SNACK TEST CHEVDO',amount:'21.97',qty:13},
 ]);
 assert.deepEqual(auditReceipt(text,rows).warnings,[]);
 assert.equal(rows[3].raw,'TEST SPICY SNACK\nTEST CHEVDO $1.69 Tx]');
 const incomplete=parseReceipt('35%\n$8.99\nTEST MILK $5.00\nTOTAL $13.99');
 assert.deepEqual(incomplete.map(({name,amount})=>({name,amount})),[{name:'TEST MILK',amount:'5.00'}]);
});

test('tilted OCR price-first percent rows keep each independent purchase',()=>{
 const text='$8.99\n35%\nTEST WHIPPING CREAM\n$8.99\n35%\nTEST WHIPPING CREAM\n35%\nTEST WHIPPING CREAM $8.99\nSUBTOTAL $26.97';
 const rows=parseReceipt(text);
 assert.deepEqual(rows.map(({name,amount,qty})=>({name,amount,qty})),Array(3).fill({name:'35% TEST WHIPPING CREAM',amount:'8.99',qty:1}));
 assert.equal(rows[0].raw,'35%\n$8.99\nTEST WHIPPING CREAM');
 assert.deepEqual(auditReceipt(text,rows).warnings,[]);
 const interrupted=parseReceipt('$8.99\n35%\nSUBTOTAL $8.99\nTEST WHIPPING CREAM $8.99');
 assert.equal(interrupted.length,1);
 assert.equal(interrupted[0].name,'TEST WHIPPING CREAM');
});

test('a leading count belongs to the next product only when its printed amount supports it',()=>{
 const rows=parseReceipt('TEST BRAND CHEESE $13.99\n5 @ $5.99\nTEST BRAND SOUR CREAM $29.95\nTOTAL $43.94');
 assert.equal(rows.length,2);
 assert.equal(rows[0].qty,1);
 assert.equal(rows[0].amount,'13.99');
 assert.equal(rows[0].warning,undefined);
 assert.equal(rows[1].qty,5);
 assert.equal(rows[1].quantityKnown,true);
 assert.equal(rows[1].amount,'29.95');
 assert.equal(rows[1].raw,'5 @ $5.99\nTEST BRAND SOUR CREAM $29.95');
 assert.equal(rows[1].warning,undefined);
 const uncertain=parseReceipt('TEST BRAND CHEESE $13.99\n5 @ $5.99\nTEST BRAND SOUR CREAM $28.95');
 assert.ok(uncertain[0].warning);
 assert.equal(uncertain[0].qty,1);
 assert.equal(uncertain[1].qty,1);
 const first=parseReceipt('5 @ $5.99\nTEST BRAND SOUR CREAM $29.95');
 assert.equal(first[0].qty,5);
 assert.equal(first[0].amount,'29.95');
});

test('tax codes and each-price rows stay metadata, and sale notices never become stock',()=>{
 const rows=parseReceipt('TEST BRAND SNACK 200G\n13 @ $1.69ea. $21.97 Tx1\nTEST BRAND MILK $3.59\nFinal Sale $3.59\nSHOPPING BAG $0.35 TX1\nSUB TOTAL\nDUPLICATED FOOTER PRODUCT $1.00');
 assert.equal(rows.length,3);
 assert.equal(rows[0].name,'TEST BRAND SNACK');
 assert.equal(rows[0].qty,2600);
 assert.equal(rows[0].packCount,13);
 assert.equal(rows[0].amount,'21.97');
 assert.equal(rows[1].name,'TEST BRAND MILK');
 assert.equal(rows[2].name,'SHOPPING BAG');
 assert.equal(rows[2].amount,'0.35');
});

test('repeated French VAT digits are removed from product names when the heading was missed',()=>{
 const text='6 *1356 CHIPS VINAIG 2.58€\n2 x 1.29€\n7 75BBOX AOC RG BLAIS 4.49€\n6 *EXCEL.NOIR FRAMBOI 2.55€\n6 *FLTS DE MAQ. UB AR 2.75€\nTOTAL ALIMENTAIRE 12.37€\n5 ARTICLE(S)';
 const rows=parseReceipt(text);
 assert.deepEqual(rows.map(row=>[row.name,row.amount]),[
  ['CHIPS VINAIG','2.58'],['75BBOX AOC RG BLAIS','4.49'],
  ['EXCEL.NOIR FRAMBOI','2.55'],['FLTS DE MAQ. UB AR','2.75']
 ]);
 assert.equal(rows[0].packCount,2);
 assert.equal(rows[0].raw.startsWith('6 *1356 CHIPS VINAIG'),true);
 assert.equal(parseReceipt('7 75BBOX AOC RG BLAIS 4.49€')[0].name,'7 75BBOX AOC RG BLAIS');
});

test('a printed per-one-unit rate does not discard the actual purchased weight',()=>{
 const rows=parseReceipt('PAPAYA(LB) $8.12\n3.26 lb @ $2.49 per 1 lb\nGINGER $2.79\n1 kg @ $2.79 per 1 kg');
 assert.equal(rows[0].qty,1.478711);assert.equal(rows[0].unit,'kg');assert.equal(rows[0].quantityKnown,true);assert.equal(rows[1].qty,1);assert.equal(rows[1].unit,'kg');
});

test('a one-digit OCR rate error before a discount retains the adjacent pack count for review',()=>{
 const text='TEST DRINK 75CL 15,98 € 13\n2 X 7,93 UF\nREMISE SPECIAL -2.00\nTEST RICE 1KG 4,00 € 11\n1 X 4,00 EUR\nTOTAL [3] Articles\n17,98 €';
 const rows=parseReceipt(text);
 assert.equal(rows.length,2);
 assert.deepEqual(rows.map(row=>[row.amount,row.packCount]),[['15.98',2],['4.00',1]]);
 assert.equal(rows[0].unitPrice,'7.93');
 assert.match(rows[0].warning,/does not match/);
 assert.equal(auditReceipt(text,rows).packCount,3);
 const distant=parseReceipt(text.replace('7,93','6,93'));
 assert.equal(distant[0].packCount,1);
 assert.match(distant[0].warning,/Stock was left unchanged/);
});

test('an interposed discount does not discard a uniquely matching pack quantity',()=>{
 for(const discount of ['-$1.14','Coupon -$1.14','$1.14-']){
  const rows=parseReceipt('TEST OATS 250G $9.51\n'+discount+'\n3 @ $3.17\nTEST PEARS $4.00\nSUBTOTAL $12.37');
  assert.equal(rows.length,2);assert.equal(rows[0].qty,750);assert.equal(rows[0].unit,'g');
  assert.equal(rows[0].packCount,3);assert.equal(rows[0].amount,'9.51');assert.equal(rows[0].warning,undefined);
  assert.ok(rows[0].raw.endsWith('3 @ $3.17'));assert.equal(rows[1].qty,1);
 }
 const end=parseReceipt('TEST OATS 250G $9.51\n-$1.14\n3 @ $3.17');
 assert.equal(end[0].qty,750);
});

test('a quantity after a discount can belong to the next product; equal totals remain ambiguous',()=>{
 const next=parseReceipt('TEST SOAP $5.00\n-$1.00\n2 @ $3.17\nTEST RICE 1KG $6.34');
 assert.equal(next[0].qty,1);assert.equal(next[1].qty,2);assert.equal(next[1].unit,'kg');
 const both=parseReceipt('TEST SOAP $6.34\n-$1.00\n2 @ $3.17\nTEST RICE 1KG $6.34');
 assert.equal(both[0].qty,1);assert.equal(both[1].qty,1);
 for(const row of both){assert.match(row.warning,/matches two/);assert.equal(row.unmatchedQuantity,'2 @ $3.17');}
 const neither=parseReceipt('TEST SOAP $5.00\n-$1.00\n2 @ $3.17\nTEST RICE 1KG $7.00');
 assert.equal(neither[0].qty,1);assert.equal(neither[1].qty,1);assert.ok(neither[0].warning);
});

test('discount quantity recovery stops at a heading, return line or sale notice',()=>{
 for(const boundary of ['23-FROZEN','Final Sale','RETURNED PRODUCT -$1.14','Regular price $12.00']){
  const rows=parseReceipt('TEST OATS 250G $9.51\n'+boundary+'\n3 @ $3.17\nTEST PEARS $4.00');
  assert.equal(rows[0].qty,250);assert.equal(rows[1].qty,1);
 }
});

test('a partial basket count never replaces the whole receipt count',()=>{
 const text='TEST OATS $3.00\n*** BOB Count 1 ***\nTEST RICE $4.00\nSUBTOTAL $7.00';
 const partial=auditReceipt(text);
 assert.equal(partial.partialBasketCount,1);assert.equal(partial.productCount,undefined);assert.equal(partial.packCount,2);assert.deepEqual(partial.warnings,[]);
 const whole=auditReceipt(text+'\nNumber of items: 2');
 assert.equal(whole.partialBasketCount,1);assert.equal(whole.productCount,2);assert.deepEqual(whole.warnings,[]);
 const missing=auditReceipt(text+'\nNumber of items: 3');
 assert.match(missing.warnings[0],/3 purchased units/);
});

test('a standalone gift card activation notice cannot join the next purchase',()=>{
 const text='SAMPLE STORE\nLCBO CARD $400.00\nACTIVATED\n2773717 MONSTER VRTY $44.99\nSUBTOTAL $444.99';
 const rows=parseReceipt(text);
 assert.deepEqual(rows.map(({name,amount})=>[name,amount]),[['LCBO CARD','400.00'],['MONSTER VRTY','44.99']]);
 assert.deepEqual(auditReceipt(text,rows).warnings,[]);
 const product=parseReceipt('ACTIVATED CHARCOAL $3.99\nSUBTOTAL $3.99');
 assert.equal(product[0].name,'ACTIVATED CHARCOAL');
});

test('a positive OCR amount on an instant savings line still reduces the basket subtotal',()=>{
 const text='BATH TISSUE $17.99\nINSTANT SAVINGS $6.00\nYOU SAVED $2.00\nSOFT DRINK $17.98\n-$2.00\nINSTANT SAVINGS\nSPRITE ZERO $53.94\nINSTANT SAVINGS\n-$6.00\nSUBTOTAL $75.91';
 const rows=parseReceipt(text),audit=auditReceipt(text,rows);
 assert.deepEqual(rows.map(({name,amount})=>[name,amount]),[['BATH TISSUE','17.99'],['SOFT DRINK','17.98'],['SPRITE ZERO','53.94']]);
 assert.equal(audit.discounts,'14.00');
 assert.equal(audit.netSum,'75.91');
 assert.deepEqual(audit.warnings,[]);
});

test('a loyalty points footer cannot become another purchase when its subtotal is damaged',()=>{
 const text='BREAD $2.75\nBonus Points 1 Pts\nFRUIT 400 Pts\n200 Pts\nSAMPLE BREAD 300 Pts\naVTES 34.56\nSAMPLE COOKIES\nSUBTOTAL\nTOTAL 35.12';
 assert.deepEqual(parseReceipt(text).map(row=>[row.name,row.amount]),[['BREAD','2.75']]);
 const offer='OATS $3.00\nBonus Points 100 Pts\nRICE $4.00\nSUBTOTAL $7.00';
 assert.deepEqual(parseReceipt(offer).map(row=>row.name),['OATS','RICE']);
});

test('a printed item beside a merged points offer keeps its own supported count and amount',()=>{
 const text='MILK $3.99\nX8900T005fers TEST OATS BAR MRJ 500 Pts\n(3)12345678901\n3 @ $2.13 6.39\nYOGURT $5.99\nSUBTOTAL $16.37';
 const rows=parseReceipt(text);
 assert.deepEqual(rows.map(row=>[row.name,row.amount,row.qty]),[['MILK','3.99',1],['TEST OATS BAR','6.39',3],['YOGURT','5.99',1]]);
 assert.match(rows[1].raw,/500 Pts/);
 assert.match(rows[1].raw,/\(3\)12345678901/);
 const noPrice=parseReceipt('MILK $3.99\nX8900T005fers TEST OATS BAR MRJ 500 Pts\n(3)12345678901\n3 @ $2.13\nYOGURT $5.99');
 assert.deepEqual(noPrice.map(row=>row.name),['MILK','YOGURT']);
 assert.deepEqual(parseReceipt('MILK $3.99\nIn-Stare Offers 500 Pts\nRICE $4.00\nSUBTOTAL $7.99').map(row=>row.name),['MILK','RICE']);
});

test('a department joined to a purchase keeps the product, while a two-line bottle deposit remains a charge',()=>{
 const text='21-GROCERY SAMPLE ORANGE SODA HMRJ 8.29\n22-DAIRY\n12345678901 SAMPLE MILK RQ\n5.00\n26-LIQUOR\n(2)12345678902 SAMPLE BEER HQ\n2 @ $2.79 5.58\nDEPOSIT 1\n2@$0.10 0.20\n27-PRODUCE\n(2)12345678903 SAMPLE POTATO 10LB MRJ\n2 @ $1.99 3.98\n-0.98\n31-MEATS\n12345678904 SAMPLE CHICKEN DRUMSTICKS 4.47\n41-HOME\n(3)24633 DIG STAMP EARN Q\n3 @ $0.00 0.00\nSUBTOTAL 26.54';
 const rows=parseReceipt(text),audit=auditReceipt(text,rows);
 assert.deepEqual(rows.map(row=>[row.name,row.amount,row.department]),[
  ['SAMPLE ORANGE SODA','8.29','kitchen'],['SAMPLE MILK','5.00','kitchen'],['SAMPLE BEER','5.58','exclude'],
  ['SAMPLE POTATO','3.98','kitchen'],['SAMPLE CHICKEN DRUMSTICKS','4.47','exclude']
 ]);
 assert.equal(rows[0].raw,'21-GROCERY SAMPLE ORANGE SODA HMRJ 8.29');
 assert.equal(rows[3].qty,9.071847);assert.equal(rows[3].unit,'kg');assert.equal(rows[3].packCount,2);
 assert.equal(audit.charges,'0.20');assert.equal(audit.discounts,'0.98');assert.equal(audit.netSum,'26.54');assert.deepEqual(audit.warnings,[]);
});

test('a survey prize before a basket never becomes stock or attaches to the first barcode-labelled item',()=>{
 const text='Walmart\nHow did we do today?\nComplete our short customer survey at\nSURVEY.EXAMPLE.CA\n1 of 3 $1000\ngift cards\nRules and regulations apply.\nSee contest rules for details.\nSAMPLE SODA 056000010660 $8.28 J\nSAMPLE CLEANER 059631882930 $3.97 J\nSAMPLE CLEANER 059631882930 $3.97 J\nSUBTOTAL $16.22\n# ITEMS SOLD 3';
 const rows=parseReceipt(text),audit=auditReceipt(text,rows);
 assert.deepEqual(rows.map(({name,amount,itemNumber})=>[name,amount,itemNumber]),[
  ['SAMPLE SODA','8.28','056000010660'],['SAMPLE CLEANER','3.97','059631882930'],['SAMPLE CLEANER','3.97','059631882930']
 ]);
 assert.equal(rows[0].raw,'SAMPLE SODA 056000010660 $8.28 J');
 assert.equal(audit.productCount,3);assert.equal(audit.netSum,'16.22');assert.deepEqual(audit.warnings,[]);
});

test('a printed six-pack is one package and a trailing W tax code is not part of the name',()=>{
 const rows=parseReceipt('TEST SODA 6 PK W $13.99\n2 @ $13.99 W $27.98\nSUBTOTAL $27.98');
 assert.equal(rows.length,1);
 assert.equal(rows[0].name,'TEST SODA');
 assert.equal(rows[0].qty,2);
 assert.equal(rows[0].unit,'packet');
 assert.equal(rows[0].packSize,6);
 assert.equal(rows[0].packUnit,'pcs');
 assert.equal(rows[0].packCount,2);
 assert.equal(rows[0].amount,'27.98');
});

test('implausibly large OCR package sizes require stock correction',()=>{
 const [row]=parseReceipt('DISH SOAP 2504L $2.83\nTOTAL $2.83');
 assert.equal(row.amount,'2.83');
 assert.equal(row.qty,1);
 assert.equal(row.unit,'pcs');
 assert.equal(row.quantityKnown,false);
 assert.match(row.warning,/implausibly large/);
 assert.match(row.raw,/2504L/);
});

test('French weighed rate repairs one OCR digit only when printed weight and total reconcile',()=>{
 const rows=parseReceipt('CHEESE 4.22 € 11\nPesée manuelle\n0.,302 kg X 13.99 (/kg\nTOMATO 5.47 € 11\nPes@e nanuelle\n1.371 kg X 3.93 t/kg\nTOTAL 9.69 €');
 assert.equal(rows.length,2);
 assert.equal(rows[0].qty,0.302);
 assert.equal(rows[0].unit,'kg');
 assert.equal(rows[0].amount,'4.22');
 assert.equal(rows[1].amount,'5.47');
 assert.equal(rows[1].quantityKnown,true);
 assert.equal(rows[1].qty,1.371);
 assert.equal(rows[1].unit,'kg');
 assert.equal(rows[1].unitPrice,'3.99');
 assert.deepEqual(rows[1].rateCorrection,{read:'3.93',reconciled:'3.99'});
 assert.match(rows[1].warning,/OCR unit price was reconciled/);
 assert.match(rows[1].raw,/3\.93 t\/kg/);
 const unresolved=parseReceipt('TOMATO 5.47 € 11\n1.371 kg X 2.33 t/kg\nTOTAL 5.47 €')[0];
 assert.equal(unresolved.quantityKnown,false);
 assert.match(unresolved.warning,/weight × unit price/);
});

test('damaged French departments stay separate from priced product labels',()=>{
 const text='CONDINENIS-SAUCES FRO DF\nOLIVES NYONS 230G (T) 3.62 € 11\nCONFIMURES MIEL P.A.TMRIINER\nCONFITURE MYRTILLES 370G (T) 2.64 € 11\nFRUITS\nRAISIN NOIR MUSCAT (T) 3.04 € 11\nLEGUNES\nTOMATE RONDE EN GRAPPE (市) 5.47 € 11\nKIZ\nRIZ 10MN RAPIDE 900G (T) 4.30 € 11\nTOTAL 19.07 €';
 const rows=parseReceipt(text);
 assert.deepEqual(rows.map(row=>[row.name,row.amount]),[
  ['OLIVES NYONS','3.62'],['CONFITURE MYRTILLES','2.64'],
  ['RAISIN NOIR MUSCAT','3.04'],['TOMATE RONDE EN GRAPPE','5.47'],
  ['RIZ 10MN RAPIDE','4.30']
 ]);
 assert.deepEqual(parseReceipt('CONFITURE MIEL 370G 2.64 € 11\nTOTAL 2.64 €').map(row=>row.name),['CONFITURE MIEL']);
});

test('interleaved count and weighed rows preserve each printed purchase',()=>{
 const text=[
  'SPINACH BUNCHED MRJ 5.58',
  '2 @ $2.79 TOMATO RED MRJ',
  '3.915 kg @ $2.18/kg 8.53',
  '3.815 kg @ $2.18/kg 8.32',
  '7.35',
  '3.370 kg @ $2.13/kg 7.20',
  '3.305 kg @ $2.18/kg',
  'SUBTOTAL 35.98'
 ].join('\n');
 const rows=parseReceipt(text);
 assert.deepEqual(rows.map(row=>row.amount),['5.58','8.53','8.32','7.35','7.20']);
 assert.deepEqual(rows.map(row=>row.name),['SPINACH BUNCHED','TOMATO RED','TOMATO RED','TOMATO RED','TOMATO RED']);
 assert.equal(rows[0].packCount,2);
 assert.deepEqual(rows.slice(1).map(row=>row.qty),[3.915,3.815,3.37,3.305]);
 assert.match(rows[3].raw,/2\.13\/kg 7\.20/);
 assert.match(rows[3].warning,/does not match/i);
});

test('interleaved weighed prices stay untouched without arithmetic proof',()=>{
 const lines='SPINACH BUNCHED MRJ 5.58\n2 @ $2.79 TOMATO RED MRJ\n3.915 kg @ $2.18/kg 8.53\n7.35\n3.370 kg @ $2.13/kg 7.20\n3.305 kg @ $2.99/kg';
 const rows=parseReceipt(lines);
 assert.equal(rows.some(row=>row.amount==='7.20'&&row.name==='TOMATO RED'),false);
 assert.equal(rows.some(row=>row.amount==='7.35'&&row.name==='TOMATO RED'),false);
});

test('a tilted department and count row keep two separate printed purchases',()=>{
 const text='34-BAKERY COMMERCIALPC GIGANTICO BUN MRJ\n(4)06038389781\n2.50\n4 @ $3.00 WHOLE WHEAT BREAD MRJ 12.00\nSUBTOTAL $14.50';
 const rows=parseReceipt(text);
 assert.deepEqual(rows.map(row=>[row.name,row.amount,row.packCount]),[
  ['GIGANTICO BUN','12.00',4],['WHOLE WHEAT BREAD','2.50',1]
 ]);
 assert.match(rows[0].raw,/34-BAKERY/);
 assert.match(rows[1].raw,/2\.50/);
 assert.equal(auditReceipt(text,rows).netSum,'14.50');
 const unproved=text.replace('4 @ $3.00','4 @ $4.00');
 assert.notDeepEqual(parseReceipt(unproved).map(row=>row.amount),['12.00','2.50']);
});

test('a slanted footer uses repeated payment and basket arithmetic to align observed amounts',()=>{
 const text='CREAM $8.99\nMILK $3.59\nSUB TOTAL\nHST $12.58\nTOTAL $0.42\nVisa $13.00';
 const audit=auditReceipt(text);
 assert.equal(audit.subtotal,'12.58');assert.equal(audit.tax,'0.42');assert.equal(audit.total,'13.00');
 assert.deepEqual(audit.warnings,[]);
 const unproved=auditReceipt(text.replace('Visa $13.00','Visa $13.50'));
 assert.equal(unproved.total,'0.42');
});

test('a loyalty footer aligns observed subtotal, tax and payable only when all arithmetic agrees',()=>{
 const text='Bonus Points 100 Pts\nOFFER 200 Pts\nWONDER BREAD 20.00\nNO NAME COOKIES 0.65\nSUBTOTAL 5.00 @ 13.000% 20.65\nH=HST 13%\nTOTAL';
 const items=[{name:'TEST ITEM',amount:'20.00',packCount:1}];
 const audit=auditReceipt(text,items);
 assert.equal(audit.subtotal,'20.00');assert.equal(audit.tax,'0.65');assert.equal(audit.total,'20.65');
 assert.deepEqual(audit.warnings,[]);
 assert.equal(auditReceipt(text.replace('20.65','20.75'),items).total,undefined);
});

test('EACH count multiplies package stock and OCR zero is repaired only by a matching line amount',()=>{
 const text='SAMPLE MARKET\nTEST BLACK BEANS 420GRAM $1.80\n2 @ $O.90 EACH\nTEST TOMATO PASTE 500GRAM $2.80\n2 @ $1.40 EACH\nTOTAL $4.60';
 const rows=parseReceipt(text);
 assert.equal(rows.length,2);
 assert.deepEqual(rows.map(row=>[row.qty,row.unit,row.packCount,row.amount]),[[840,'g',2,'1.80'],[1000,'g',2,'2.80']]);
 assert.match(rows[0].raw,/\$O\.90 EACH/);
 const mismatch=parseReceipt('SAMPLE MARKET\nTEST BLACK BEANS 420GRAM $1.90\n2 @ $O.90 EACH');
 assert.equal(mismatch[0].qty,420);
 assert.equal(mismatch[0].quantityKnown,true);
 assert.equal(mismatch[0].unitPrice,undefined);
});

test('digital selfscan imports only basket rows and proves printed count by amount',()=>{
 const text='Début Selfscan\nPDT 500G MICRO ON.. 2*1,00 2.00\nPOMME PINK LADY 2.25\nFin Selfscan\nPROMOTION 2.99';
 const rows=parseReceipt(text);
 assert.deepEqual(rows.map(row=>[row.name,row.amount,row.packCount,row.qty,row.unit]),[
  ['PDT MICRO ON','2.00',2,1000,'g'],['POMME PINK LADY','2.25',1,1,'pcs']
 ]);
 assert.match(rows[0].raw,/2\*1,00/);
 const mismatch=parseReceipt(text.replace('2*1,00 2.00','2*1,00 2.50'));
 assert.notEqual(mismatch[0].packCount,2);
});

test('Dutch till columns keep counts, item totals, discount and deposit separate',()=>{
 const text=[
  'Aant Omschrijving Prijs Bedrag',
  '2 COURGETTE 0,72 1,44 1',
  'KORTING COURGETTE -0,06 1',
  '1 APPELS 1,15 1,12 1',
  '1 STATIEGELD 0.15 0,15 0,15',
  'Jouw voordeel 0,06',
  '3 Totaal 2,65',
  'PINBETALING 2,65',
 ].join('\n');
 const rows=parseReceipt(text);
 assert.deepEqual(rows.map(row=>[row.name,row.amount,row.packCount,row.quantityKnown]),[
  ['COURGETTE','1.44',2,true],['APPELS','1.12',1,false]
 ]);
 assert.match(rows[1].warning,/quantity and unit price/);
 assert.equal(rows[0].raw,'2 COURGETTE 0,72 1,44 1');
 const audit=auditReceipt(text,rows);
 assert.deepEqual([audit.discounts,audit.charges,audit.total,audit.netSum,audit.productCount],['0.06','0.15','2.65','2.65',3]);
 assert.equal(audit.warnings.length,1);
 assert.equal(auditReceipt(text.replace('Aant Omschrijving Prijs Bedrag','OTHER MARKET')).productCount,undefined);
});

test('a split Dutch description heading keeps the original amounts and their columns',()=>{
 const text=[
  'Aant. Omschr1jv ing Prijs Bedrag',
  '2 COURGETTE O.72 1.44 1',
  '1 APPELS 2.10 2.10 1',
  'KORTING APPELS -0,20 1',
  '3 Totaal 3.34'
 ].join('\n');
 assert.deepEqual(parseReceipt(text).map(row=>[row.name,row.amount,row.packCount]),[
  ['COURGETTE','1.44',2],['APPELS','2.10',1]
 ]);
 assert.equal(auditReceipt(text).netSum,'3.34');
 assert.equal(auditReceipt(text.replace('Prijs Bedrag','Bedrag')).productCount,undefined);
});

test('an OCR-damaged counted total must agree with the following printed total',()=>{
 const receipt=['ROT KOHL 2.70','BIO REIS 3.20','SUMNE [2] 5.90','SUMME 5.90'].join('\n');
 const rows=parseReceipt(receipt);
 assert.deepEqual(rows.map(row=>[row.name,row.amount]),[['ROT KOHL','2.70'],['BIO REIS','3.20']]);
 assert.equal(auditReceipt(receipt,rows).netSum,'5.90');
 const mismatch=parseReceipt(receipt.replace('SUMME 5.90','SUMME 6.00'));
 assert.equal(mismatch.length,3);
});

test('a damaged count price uses only digits proved by an independent amount',()=>{
 const rows=parseReceipt('OAT FLOUR 250G\n4 @ $t.27 17.08');
 assert.equal(rows.length,1);assert.equal(rows[0].qty,1000);
 assert.equal(rows[0].unit,'g');assert.equal(rows[0].unitPrice,'4.27');
 assert.match(rows[0].raw,/\$t\.27/);assert.ok(rows[0].warning);
 for(const disputed of ['4 @ $t.28 17.08','4 @ $t.27 17.09','4 @ $t.?? 17.08']){
  assert.equal(parseReceipt('OAT FLOUR 250G\n'+disputed).length,0);
 }
});

test('a detached produce amount requires matching unit rates and both adjacent totals',()=>{
 const first='PEARS\n1.500 kg @ $3.12/kg 4.68';
 const rest='6.24\n2.000 kg @ $3.17/kg\n1.250 kg @ $3.12/kg 3.90';
 const restored=parseReceipt(first+'\n'+rest);
 assert.equal(restored.length,3);
 const item=restored[1];assert.equal(item.amount,'6.24');assert.equal(item.qty,2);
 assert.equal(item.unitPrice,'3.12');assert.ok(item.warning);
 assert.match(item.raw,/6.24\n2.000 kg @ \$3.17/);
 for(const text of [first+'\n'+rest.replace('3.90','3.94'),first+'\n'+rest.replace('1.250 kg','1.250 lb'),first+'\nDISCOUNT -0.10\n'+rest]){
  assert.ok(!parseReceipt(text).some(r=>r.rateCorrection?.reconciled==='3.12'));
 }
});

test('counted product evidence survives a damaged currency symbol, label and VAT code',()=>{
 const label='2 x 1.50\nCULTURED MILK 2.58 1L ABC 3.00 B';
 const [milk]=parseReceipt(label);
 assert.deepEqual([milk.qty,milk.unit,milk.amount,milk.raw],[2,'L','3.00',label]);
 assert.match(milk.warning,/decimal/);
 assert.equal(parseReceipt(label.replace('1.50','1.20')).length,0);
 const raw='OAT CLUSTERS\n2 @ $t2.00 4.00';
 const [oats]=parseReceipt(raw);
 assert.deepEqual([oats.qty,oats.amount,oats.raw],[2,'4.00',raw]);
 assert.equal(parseReceipt(raw.replace('4.00','5.00')).length,0);
 const line='*200G OAT CEREAL @ 2l0s9 4.80€';
 const [cereal]=parseReceipt('TVA DESCRIPTION QTE X P.U. MONTANT TTC\n'+line);
 assert.deepEqual([cereal.name,cereal.qty,cereal.amount,cereal.raw],['OAT CEREAL',200,'4.80',line]);
});

test('a damaged label before a verified new count never repeats the previous purchase',()=>{
 const rows=parseReceipt('GREEN FRUIT\n2 @ $1.10 2.20\nBLUE PG1.78 CEREAL\n4 @ $1.00 4.00');
 assert.deepEqual(rows.map(r=>[r.name,r.qty,r.amount]),[['GREEN FRUIT',2,'2.20'],['BLUE PG1.78 CEREAL',4,'4.00']]);
 assert.match(rows[1].warning,/decimal/);
});

test('a Dutch footer or payment cannot create inventory when the header is clipped',()=>{
 const items=parseReceipt('OATS 2.50\n3 zegels Vivo bestek 0.50\n1 Totaal 2.50\nPINBETALING 2.50');
 assert.deepEqual(items.map(r=>r.name),['OATS']);
 const [a,b,c]=parseReceipt('Aant Omschrijving Prijs Bedrag\nBREAD 1.10 2.20 1\nFRUIT 1.00 1.65 1\n3 BEANS 2.00 4.00 1');
 assert.equal(a.packCount,2);assert.match(a.warning,/calculated/i);
 assert.equal(b.quantityKnown,false);
 assert.equal(c.packCount,3);assert.equal(c.quantityKnown,false);
});
