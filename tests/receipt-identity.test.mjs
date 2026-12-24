import test from 'node:test';
import assert from 'node:assert/strict';
import {identifyReceiptItems,receiptSection,supportedName,qualifiedReceiptName} from '../receipts/identity.mjs';
import {documentFrom} from '../receipts/document.mjs';
import {parseReceipt,auditReceipt} from '../receipts/parser.mjs';
test('confirmed cheese variants can enter Pantry while other variants retain review',()=>{
 const text=[
  'ST MORET NATURE 17,8%MG 400G 5.15',
  'MOZZARELLA PAST.19%U BI0125G 2.85',
  'Fromage à tartiner Madame Loïk - Fouetté Nature - 320g 3.85',
  'ST MORET NATURE 17,8%MG 200G 3.10',
  'MOZZARELLA PAST.19%U BI EXTRA 125G 3.25',
  'MADAME LOIK FOUETTE SAUMON 320G 4.15',
  'F.FRAIS NATU. U BIO 500G 4.35'
 ].join('\n');
 const rows=identifyReceiptItems(parseReceipt(text));
 assert.deepEqual(rows.slice(0,3).map(({name,section,qty})=>[name,section,qty]),[
  ['Plain cheese spread 17.8%','kitchen',400],
  ['Organic mozzarella 19%','kitchen',125],
  ['Plain whipped cheese spread','kitchen',320]
 ]);
 assert.ok(rows.slice(0,3).every(row=>row.nameSource==='verified-catalog'&&!row.warning));
 assert.ok(rows.slice(3).every(row=>row.section===''));
 assert.equal(rows.at(-1).name,'Plain organic fromage blanc');
 assert.match(rows.at(-1).warning,/rennet/);
});

test('recognizable multilingual receipt phrases retain the flavor, form and original scan',()=>{
 const text=[
  'CONFITURE CASSIS U BI0 290G 4.27',
  'BONDUELLE PEPERONI GRIGL 450G 5.90',
  'PANE AFFETTATO CASERECCI0 740G 3.20',
  'WEISSKRAUT/KOHL LOSE 6QB 2.49',
  '365WFM 0G NO SGR KETCHUP 460G 3.99',
  'ROSETTA NOIR SPECIAL 3.29'
 ].join('\n');
 const original=parseReceipt(text),items=identifyReceiptItems(original);
 assert.deepEqual(items.map(row=>row.name),[
  'Organic blackcurrant jam','Grilled peppers','Sliced country bread','Loose white cabbage',
  'Organic ketchup, no added sugar','ROSETTA NOIR SPECIAL'
 ]);
 assert.deepEqual(items.map(row=>[row.receiptName,row.raw,row.qty,row.amount]),
  original.map(row=>[row.name,row.raw,row.qty,row.amount]));
 assert.equal(items[4].qty,460);
 assert.equal(items[4].unit,'g');
});

test('short names for damaged product phrases keep the OCR evidence and stock intact',()=>{
 const text=['BATHRO0M TISSUE 5.25','30ISSON SOJA NA 1L 1.40',
  'PAPRIKA RAT 500G 3.65','MuSS. MuSS-MoUgat-Creme 400G 4.20'].join('\n');
 const rows=identifyReceiptItems(parseReceipt(text));
 assert.deepEqual(rows.map(({name})=>name),['Bathroom tissue','Plain soy drink','Red bell pepper','Nut nougat spread']);
 assert.deepEqual(rows.map(({receiptName,qty,amount})=>[receiptName,qty,amount]),[
  ['BATHRO0M TISSUE',1,'5.25'],['30ISSON SOJA NA',1,'1.40'],
  ['PAPRIKA RAT',500,'3.65'],['MuSS. MuSS-MoUgat-Creme',400,'4.20']
 ]);
 const ambiguous=identifyReceiptItems(parseReceipt('PAPRIKA RAT SAUCE 4.20\nTEST BATHRO0M CLEANER 2.99'));
 assert.ok(ambiguous.every(row=>!['Red bell pepper','Bathroom tissue'].includes(row.name)));
});
test('tilt corrections require product context and leave the original text available',()=>{
 const labels=['LAXMI T0OR DAL','18% LACTANTLA LIGHT CREAM',"BRAR ’ S MALAI PANEER",'SWEET MIXTURE CORN BALAJT CHEVDO'];
 const items=identifyReceiptItems(labels.map(name=>({name,raw:name})));
 assert.deepEqual(items.map(i=>i.name),['Toor dal','18% Light cream','Malai paneer','Sweet corn chevdo']);
 assert.deepEqual(items.map(i=>i.receiptName),labels);
 assert.deepEqual(items.map(i=>i.raw),labels);
 for(const name of ['T0OR','LAXMI TO0R POWDER','LACTANTTA','BALAJT','BRAR MALAI']){
  const [item]=identifyReceiptItems([{name}]);
  assert.equal(item.name,name);
 }
});
test('a single noisy barcode column needs a consecutive series of three flavours',()=>{
 const samples=['ZXQ APPLE','ZXQ PEACH','ZXQ GUAVA'].map((name,i)=>({name,itemNumber:['90177777041','90877777042','90377777/043'][i]}));
 const names=rows=>identifyReceiptItems(rows).map(r=>r.name);
 assert.deepEqual(names(samples),['Apple','Peach','Guava']);
 assert.deepEqual(names(samples.slice(0,2)),['ZXQ APPLE','ZXQ PEACH']);
 for(const change of [{itemNumber:'90377777047'},{itemNumber:'91377777043'},{department:'household'},{name:'ZXQ APPLE'}]){
  assert.equal(names([samples[0],samples[1],{...samples[2],...change}])[0],samples[0].name);
 }
});
test('front-of-label sizes remain visible in review without changing the import identity',()=>{
 const [r]=identifyReceiptItems(parseReceipt('650ML TEST JUICE 3.05'));
 assert.equal(r.receiptName,'650ML TEST JUICE');assert.equal(r.ocrName,'TEST JUICE');
 assert.deepEqual([r.qty,r.unit,r.amount],[650,'ml','3.05']);
 assert.doesNotMatch(r.name,/650/);
});
test('specific household, egg and meat labels override the grocery department',()=>{
 const items=identifyReceiptItems(['GOMME NETTOYANTE','TORTILLA CHORIZ0','TEST DEUFS SOL','TEST WRAP X4','TEST FROMAGÈ'].map(name=>({name,department:'kitchen'})));
 assert.deepEqual(items.map(r=>[r.section,!!r.excludedFromPantry]),[['household',false],['',true],['',true],['kitchen',false],['',false]]);
 assert.match(items.at(-1).warning,/rennet/);
});
test('recognizable families retain food varieties and packaging stays in the printed label',()=>{
 const labels=['PC WHEAT BUNS','WHOL WHEAT ROLLS','ALCAN FOIL 75FT','ALCAN BLUE 75FT','CD GINGER ALE ZERO','MIXTURE CORN & PEANUT BALAJI FARALI CHEVDO','LYCHEE','LYCHEE HAND SOAP'];
 const rows=identifyReceiptItems(labels.map(name=>({name,raw:name})));
 assert.deepEqual(rows.map(r=>r.receiptName),labels);
 assert.deepEqual(rows.slice(0,6).map(r=>r.name),['Wheat buns','Whole wheat rolls','Foil','ALCAN BLUE 75FT','Ginger ale zero','Corn & peanut farali chevdo']);
 assert.deepEqual(rows.map(r=>r.section),['kitchen','kitchen','household','','kitchen','kitchen','kitchen','household']);
});
test('weighed produce lookup requires both a code and a matching description',()=>{
 const item={name:'TOM GH RED',itemNumber:'4664',unit:'lb'};
 const rows=identifyReceiptItems([item,{...item,itemNumber:'4650'},{...item,unit:'pcs'},{...item,name:'APPLE'}]);
 assert.deepEqual(rows.map(row=>row.name),['Red greenhouse tomatoes','TOM GH RED','TOM GH RED','APPLE']);
});
test('German produce is pantry food while fish is excluded and ripened cheese needs review',()=>{
 const text='SAMPLE MARKET\nJALAPENOS 190G 1.29\nSILBERZWIEBELN 190G 0.99\nMAISKOELBCHEN 190G 1.19\nFRISCHMILCH 1L 0.95\nSKNOBLAUCH-PETERSILIE100G 1.99\nTHUNFISCH 195G 1.11\nBRATHERINGSFILET 200G 1.99\nLIMBURGER 200G 1.99\nTOTAL 11.50';
 const rows=identifyReceiptItems(parseReceipt(text),[],text);
 assert.deepEqual(rows.map(row=>row.section),['kitchen','kitchen','kitchen','kitchen','kitchen','','','']);
 assert.deepEqual(rows.map(row=>Boolean(row.excludedFromPantry)),[false,false,false,false,false,true,true,false]);
 assert.match(rows.at(-1).warning,/animal rennet/);
});
test('German grocery nouns route food while eggs, sausage and uncertain cheese stay out of Pantry',()=>{
 const labels=['Nuss-Mougat-Creme 400G','Schokoliebe 100G','KRAEUTERTEE MINZ-MIX 50G','BO Schnittbroetchen 1ST','BIO Feldsalat 100G','Paprika rot 500G','Zucchini lose','Champignon weiss 400G','Karotten/Moehren lose','BIO Pastinaken500G','Paprikalyoner 125G','VL Eier FH 10ST','M.I. Mozzarel1a 125G'];
 const items=identifyReceiptItems(labels.map(name=>({name,raw:name+' 1,00',amount:'1.00',qty:1,unit:'pcs'})),[],'MUSTER MARKT');
 assert.deepEqual(items.map(item=>[item.section,!!item.excludedFromPantry]),[
  ...Array(10).fill(['kitchen',false]),['',true],['',true],['',false]
 ]);
 assert.match(items.at(-1).warning,/animal rennet/);
 assert.equal(receiptSection('Paprika hand soap'),'household');
});
test('French product terms classify food and exclude explicit fish, crab and eggs',()=>{
 const names=['HLE OLIV BL0','JUS GRENADE 1L','MARRONS PERIGORD','CHX DE BRUXELLES','MINI-BOTTE ASPERGE',
  'DELIO SALADE CRABE','BIO FILET DE SAUMO','12 0EUFS FRAIS B20','ORKNEY CHEDDAR 200','DLL MEL NO1'];
 const rows=names.map((name,i)=>({name,raw:`${name} ${i+1},00`,amount:`${i+1}.00`,qty:1,unit:'pcs'}));
 const items=identifyReceiptItems(rows,[],'SAMPLE MARCHE');
 assert.deepEqual(items.map(item=>[item.section,!!item.excludedFromPantry]),[
  ['kitchen',false],['kitchen',false],['kitchen',false],['kitchen',false],['kitchen',false],
  ['',true],['',true],['',true],['',false],['',false]
 ]);
});
test('French digital labels keep literal names while routing clear products',()=>{
 const labels=['POMME PINK LADY','PDT MICRO ON','POIVRON 2 FRU','BAGUETTE MULTICER','CREME UHT SEMI EP','NATURE VALLEY BAR','AUCH PETALE OIGNO','PAPIER TOILETTE','AUCHAN CROQ PLT CH','AUCHAN LARDONS FU','AUC INSTANT DOUCE','CREME VISAGE'];
 const rows=identifyReceiptItems(labels.map(name=>({name,raw:name+' 2.00',amount:'2.00',qty:1,unit:'pcs'})));
 assert.deepEqual(rows.map(row=>row.section),['kitchen','kitchen','kitchen','kitchen','kitchen','kitchen','kitchen','household','household','','','']);
 assert.equal(rows[9].excludedFromPantry,true);
 assert.equal(rows[10].excludedFromPantry,undefined);
 assert.equal(rows[10].receiptName,'AUC INSTANT DOUCE');
});
test('verified food types are pantry even when a receipt omits the word snack',()=>{
 for(const label of ['DP SPICY VEGGIE BURGERS','DP ORIGINAL KHARI','MUZDA MAKHANIA','BALAJI CRUNCHEM','BR 5050 SWEET&SALTY FAMILY','COKE DIET','BRAND GRANOLA CHOCOLAT BIO'])assert.equal(receiptSection(label),'kitchen',label);
 for(const label of ['BR 5050 FAMILY','UNKNOWN SWEET&SALTY FAMILY','COLDWTR CLEANER'])assert.notEqual(receiptSection(label),'kitchen',label);
 assert.equal(receiptSection('TAB.L-VAISS.FINISH QUANTUM'),'household');
});
test('common spices stay in Pantry and cannot be shortened to a generic powder',()=>{
 for(const label of ['CUMIN SEEDS','TURMERIC POWDER','ORGANIC CUMIN 200G'])assert.equal(receiptSection(label),'kitchen',label);
 assert.equal(supportedName('Powder','TURMERIC POWDER'),false);
 assert.equal(supportedName('Turmeric powder','BRAND TURMERIC POWDER 200G'),true);
});
test('Italian VAT columns stay out of names and grounded products can lose a leading brand',()=>{
 const text='DESCRIZIONE IVA PREZZO(€)\nPAGNAN MISTO FRUTTA ELITE C 5,49\nPODERE UOVA M GIALLE SCAT 10 3,90\nPANE AFFETTATO CASERECCIO 4 0,43\nASIAGO BROCCOLI ROSETTA K 4 2,20\nTOTALE COMPLESSIVO 12,02';
 const doc=documentFrom([{lines:text.split('\n'),native:true}],{name:'synthetic-italian.jpg'},{ai:true});
 assert.deepEqual(doc.items.map(item=>[item.receiptName,item.name,item.amount]),[
  ['PAGNAN MISTO FRUTTA ELITE','MISTO FRUTTA ELITE','5.49'],
  ['PODERE UOVA M GIALLE SCAT','UOVA M GIALLE SCAT','3.90'],
  ['PANE AFFETTATO CASERECCIO','Sliced country bread','0.43'],
  ['ASIAGO BROCCOLI ROSETTA K','ASIAGO BROCCOLI ROSETTA K','2.20']
 ]);
 assert.equal(doc.items[3].section,'');
 assert.match(doc.items[3].warning,/animal rennet/);
 assert.equal(doc.audit.netSum,doc.audit.total);
 assert.equal(identifyReceiptItems([{name:'PAGNAN MISTO FRUTTA ELITE',raw:'PAGNAN MISTO FRUTTA ELITE 5.49',amount:'5.49',qty:1,unit:'pcs'}],[],'GROCERY')[0].name,'PAGNAN MISTO FRUTTA ELITE');
});
test('French fish and meat labels remain excluded while vegetarian labels can enter Pantry',()=>{
 const rows=[
  {name:'TEST THON',raw:'TEST THON 2,40 €',amount:'2.40',qty:1,unit:'pcs'},
  {name:'TEST TABOULE POULE',raw:'TEST TABOULE POULE 3,20 €',amount:'3.20',qty:1,unit:'pcs'},
  {name:'TEST CHIPOS VEGETALES',raw:'TEST CHIPOS VEGETALES 4,10 €',amount:'4.10',qty:1,unit:'pcs'}
 ];
 const named=identifyReceiptItems(rows,[],'SAMPLE MARCHE');
 assert.deepEqual(named.map(row=>[row.section,Boolean(row.excludedFromPantry)]),[['',true],['',true],['kitchen',false]]);
 assert.equal(qualifiedReceiptName('Legumes','TEST BOUILL LEGUMES'),'Bouill Legumes');
 assert.equal(qualifiedReceiptName('Bouill','TEST BOUILL LEGUMES'),'');
});
test('French pet supplies and desserts are routed by their printed department',()=>{
 const text='EXAMPLE MARKET\nCHIEN-CHAT\nEMINC.P/CHAT ADUL.4 10,44 €\n1 X 10,44 EUR\nCONSERVES DE POISSON\nFILET SARDINE 1,69 €\n1 X 1,69 EUR\nDESSERTS TOUT PRETS\nCOUPEL.POM.NAT.SS 2,98 €\n1 X 2,98 EUR\nLITIERE\nTRANQUILLE LITIERE 4,94 €\n1 X 4,94 EUR\nPAIN DE MIE (LS)\nPAIN MIE 2,05 €\n1 X 2,05 EUR\nVIENNOISERIE INDUSTRIELLE\nPAIN LAIT X12 3,02 €\n1 X 3,02 EUR';
 const rows=identifyReceiptItems(parseReceipt(text),[],text);
 assert.deepEqual(rows.map(row=>[row.section,!!row.excludedFromPantry]),[['household',false],['',true],['kitchen',false],['household',false],['kitchen',false],['kitchen',false]]);
 assert.equal(receiptSection('EMINC.P/CHAT ADUL.4'),'household');
 assert.equal(receiptSection('CAT FOOD 12X85G'),'household');
});
test('abbreviated ham is excluded and OCR zero in cheese name stays for rennet review',()=>{
 const text='EXAMPLE MARKET\nJAMB.SUP 140G 7,28 €\n2 X 3,64 EUR\nM0ZZARELLA 125G 6,25 €\n5 X 1,25 EUR\nF.FRAIS 500G 3,64 €\n2 X 1,82 EUR';
 const rows=identifyReceiptItems(parseReceipt(text),[],text);
 assert.equal(rows[0].excludedFromPantry,true);
 for(const row of rows.slice(1)){assert.equal(row.section,'');assert.match(row.warning,/animal rennet/);}
 assert.equal(rows[1].receiptName,'M0ZZARELLA');
});
test('verified abbreviated French chocolate is food while mackerel and red wine stay excluded',()=>{
 const rows=['EXCEL.NOIR FRAMBOI','75BDX AOC RG BLAIS','FLTS DE MAQ. VB-AR','AOC UNKNOWN','EXCEL UNKNOWN'].map((name,index)=>({name,raw:name+' '+(index+1)+'.00 EUR',amount:(index+1)+'.00',qty:1,unit:'pcs'}));
 const named=identifyReceiptItems(rows,[],'EXAMPLE MARKET');
 assert.deepEqual(named.map(row=>[row.receiptName,row.section,Boolean(row.excludedFromPantry)]),[
  ['EXCEL.NOIR FRAMBOI','kitchen',false],
  ['75BDX AOC RG BLAIS','',true],
  ['FLTS DE MAQ. VB-AR','',true],
  ['AOC UNKNOWN','',false],
  ['EXCEL UNKNOWN','',false]
 ]);
});
test('French receipt departments and literal OCR rate lines keep food, wine and household separate',()=>{
 const text='CHAMPAGNES MOUSSEUX\n12.00 € 13\nSAMPLE CUVEE 75CL\n2 X 6.00 UF\nCONDIMENTS-SAUCES FROIDES\nOLIVES 3.00 € 11\n1 X 3.00 EUR\nMOBILIER\nCINTRE 2.00 € 13\n1 X 2.00 EUR\nVINS AOC\nSAMPLE BOTTLE RG 75CL 9.00 € 13\n1 X 9.00 EUR\nTOTL [5] Articles 26.00 €\nSOUS-TOTAL 22.00 € 4.00 B\nTOTAL TVA 4.00 B';
 const items=identifyReceiptItems(parseReceipt(text),[],text);
 assert.deepEqual(items.map(item=>[item.amount,item.section,item.packCount]),[['12.00','',2],['3.00','kitchen',1],['2.00','household',1],['9.00','',1]]);
 assert.deepEqual(auditReceipt(text,items).warnings,[]);
 assert.equal(auditReceipt(text,items).subtotal,undefined);
 assert.equal(receiptSection('ÉSPRESSO'),'kitchen');
 assert.equal(receiptSection('ESPRES SPLEND.CAPS'),'kitchen');
 assert.equal(receiptSection('RI2 BASMAI U BIO'),'kitchen');
});
test('unverified cheese is held for vegetarian review while paneer remains food',()=>{
 const text='FROMAGE COUPE EMBALLE\nMORBIER AOP 45 JOURS 4.22 € 11\nFOURME D AMBERT AOP 1.98 € 11\nPANEER 5.00 € 11\nTOTAL 11.20 €';
 const rows=identifyReceiptItems(parseReceipt(text),[],text);
 assert.deepEqual(rows.map(row=>row.section),['','','kitchen']);
 assert.match(rows[0].warning,/animal rennet/);
 assert.match(rows[1].warning,/animal rennet/);
 assert.equal(rows[2].warning,undefined);
});
test('short receipt names remain grounded in the print and retain type, flavour and fat percentage',()=>{
 for(const [name,source] of [['35% Whipping cream','TEST BRAND WHIPPING CREAM 35%'],['Toor dal','TEST BRAND TOOR DAL'],['Split cashews','TEST BRAND CASHEW SPLIT'],['Spicy vegetable burgers','TEST BRAND SPICY VEGGIE BURGERS'],['Nylon gathiya','TEST BRAND NYLON GATHIYA']])assert.ok(supportedName(name,source));
 for(const [name,source] of [['Cream','TEST BRAND WHIPPING CREAM 35%'],['Cashews','TEST BRAND CASHEW SPLIT'],['Rice','TEST BRAND TOOR DAL'],['Toothpaste','TEST BRAND BLUE'],['Red bhakharwadi','RD MINI BHAKHARWADI'],['TEST BRAND','TEST BRAND RICE'],['Whipping','TEST BRAND WHIPPING CREAM'],['Chili','TEST BRAND THAI CHILLI'],['<img src=x>','TEST BRAND RICE']])assert.equal(supportedName(name,source),false);
});
test('grocery till abbreviations can be expanded without dropping printed product traits',()=>{
 assert.equal(qualifiedReceiptName('Diced tomatoes no salt','Tomatos Diced No Slt'),'Diced tomatoes no salt');
 assert.equal(qualifiedReceiptName('1% chocolate milk sugar reduced','Quebon Choc Milk 1% SgrRedu'),'1% chocolate milk sugar reduced');
 assert.equal(qualifiedReceiptName('Green seedless grapes','Grapes Green Sdls'),'Green seedless grapes');
 assert.equal(qualifiedReceiptName('Vegetable oil','Unico Vegoil'),'Vegetable oil');
 assert.equal(qualifiedReceiptName('Diced tomatoes','Tomatos Diced No Slt'),'');
 assert.equal(qualifiedReceiptName('Chocolate milk','Quebon Choc Milk 1% SgrRedu'),'');
 assert.equal(qualifiedReceiptName('Seedless grapes','Grapes Green Sdls'),'Green Seedless grapes');
 assert.equal(qualifiedReceiptName('Orange juice','Org Juice No Pul NFC'),'');
});
test('decimal fat percentages cannot become a different percentage during name shortening',()=>{
 assert.equal(supportedName('3.25% Milk','TEST BRAND MILK 3.25%'),true);
 for(const name of ['25% Milk','3% Milk','Milk'])assert.equal(supportedName(name,'TEST BRAND MILK 3.25%'),false);
 assert.equal(qualifiedReceiptName('Milk','TEST BRAND MILK 3.25%'),'3.25% Milk');
 assert.equal(qualifiedReceiptName('25% Milk','TEST BRAND MILK 3.25%'),'');
});
test('an opaque receipt label can drop only an explicit pack size',()=>{
 assert.equal(qualifiedReceiptName('HOMO','HOMO 4LT'),'HOMO');
 assert.equal(qualifiedReceiptName('ZQXR','ZQXR 4LT'),'ZQXR');
 assert.equal(qualifiedReceiptName('ZQXR','ZQXR X4'),'');
 assert.equal(qualifiedReceiptName('BRAND','BRAND BLUE 4LT'),'');
 assert.equal(qualifiedReceiptName('Ketchup','SAMPLE 4L KCP'),'Ketchup');
 const row={name:'SAMPLE 4L KCP',raw:'SAMPLE 4L KCP $4.00',qty:1,unit:'pcs',amount:'4.00'};
 const named=identifyReceiptItems([row],[{source:row.raw,name:'Ketchup',section:'pantry'}])[0];
 assert.equal(named.name,'Ketchup');
 assert.equal(named.receiptName,row.name);
 assert.equal(named.raw,row.raw);
 assert.equal(named.amount,row.amount);
 assert.equal(qualifiedReceiptName('TEX white','DEMP TEX WHT'),'');
 assert.equal(qualifiedReceiptName('Beads','DOWNY BEADS'),'');
});
test('opaque brand-only names retain their printed order',()=>{
 assert.equal(qualifiedReceiptName('CLASSIC LAYS','LAYS CLASSIC'),'LAYS CLASSIC');
 assert.equal(qualifiedReceiptName('BLUE BRAND','BRAND BLUE'),'BRAND BLUE');
 assert.equal(qualifiedReceiptName('Roma tomato','TOMATO ROMA'),'Roma tomato');
 assert.equal(qualifiedReceiptName('RUSS potato','POTATO RUSS'),'RUSS potato');
 assert.equal(qualifiedReceiptName('Bunched spinach','SPINACH BUNCHED'),'Bunched spinach');
});
test('short names recover only qualifiers printed on the same product and keep opaque labels',()=>{
 assert.equal(qualifiedReceiptName('Waters','NAYA WATERS'),'Waters');
 assert.equal(qualifiedReceiptName('Cashews','TEST BRAND SPLIT CASHEWS 500G'),'Split Cashews');
 assert.equal(qualifiedReceiptName('Green peas','TEST BRAND ORGANIC GREEN PEAS 1KG'),'Organic Green peas');
 assert.equal(qualifiedReceiptName('Cream','TEST BRAND WHIPPING CREAM 35%'),'35% Whipping Cream');
 for(const name of ['Frozen peas','Whole rice','Paper towels','Blue'])assert.equal(qualifiedReceiptName(name,'TEST BRAND BLUE'),'');
 const row={name:'TEST BRAND BLUE',raw:'TEST BRAND BLUE $2.00',qty:1,unit:'pcs',amount:'2.00'};
 assert.equal(identifyReceiptItems([row],[{source:row.raw,name:'Blue',section:'unknown'}])[0].name,row.name);
 const cream={name:'TEST BRAND WHIPPING CREAM 35%',raw:'TEST BRAND WHIPPING CREAM 35% $4.00',qty:2,unit:'kg',amount:'4.00'};
 const named=identifyReceiptItems([cream],[{source:cream.raw,name:'Cream',section:'pantry'}])[0];
 assert.equal(named.name,'35% Whipping Cream');assert.equal(named.receiptName,cream.name);
 assert.equal(named.qty,2);assert.equal(named.unit,'kg');assert.equal(named.amount,'4.00');assert.equal(named.raw,cream.raw);
 assert.equal(qualifiedReceiptName('PRD VX','TEST BRAND PRD VX'),'');
 assert.equal(qualifiedReceiptName('8 inch T&G plier','TEST 8" T&G PLIER'),'8 inch T&G plier');
 for(const food of ['Jeera puri','Poona mukhwas','Shahi biryani','Paratha'])assert.equal(qualifiedReceiptName(food,'TEST '+food.toUpperCase()),food);
 assert.equal(qualifiedReceiptName('Cut okra','DIVYA OKRA CUT'),'Cut okra');
 assert.equal(qualifiedReceiptName('Cut okra','DIVYA FROZEN OKRA CUT'),'Frozen Cut okra');
 assert.equal(qualifiedReceiptName('Cut okra','DIVYA CARROT CUT'),'');
 assert.equal(qualifiedReceiptName('Bhakharwadi','RD MINI BHAKHARWADI'),'Mini Bhakharwadi');
});
test('fasting food distinctions survive model suggestions that omit them',()=>{
 assert.equal(qualifiedReceiptName('Chevdo','SAMPLE FARALI CHEVDO'),'Farali Chevdo');
 assert.equal(qualifiedReceiptName('Moraiyo','SAMPLE UPAVAS MORAIYO'),'Upavas Moraiyo');
 assert.equal(qualifiedReceiptName('Potato & peanut chevdo','SAMPLE POTATO & PEANUT BRAND FARALI CHEVDO'),'Potato & peanut Farali chevdo');
 assert.equal(qualifiedReceiptName('Farali','SAMPLE FARALI CHEVDO'),'');
 assert.equal(qualifiedReceiptName('Farali chevdo','SAMPLE CHEVDO'),'');
 const row={name:'SAMPLE FARALI CHEVDO',raw:'SAMPLE FARALI CHEVDO $3.00',amount:'3.00',qty:1,unit:'pcs'};
 const result=identifyReceiptItems([row],[{source:row.raw,name:'Chevdo',section:'pantry'}])[0];
 assert.deepEqual([result.name,result.receiptName,result.raw,result.amount],['Farali Chevdo',row.name,row.raw,row.amount]);
});
test('unsupported, conflicting or unbound name suggestions keep the receipt label',()=>{
 const rows=[{name:'TEST BRAND BLUE',raw:'TEST BRAND BLUE $2.00',qty:1,unit:'pcs',amount:'2.00'}];
 for(const labels of [[],[{source:'TEST BRAND BLUE $2.00',name:'Paper towels',section:'household'}],[{source:'OTHER LABEL $2.00',name:'Blue',section:'pantry'}],[{source:'TEST BRAND BLUE $2.00',name:'Blue',section:'household'},{source:'TEST BRAND BLUE $2.00',name:'TEST BRAND BLUE',section:'household'}]])assert.equal(identifyReceiptItems(rows,labels)[0].name,'TEST BRAND BLUE');
 const clear=identifyReceiptItems([{name:'TEST BRAND SOAP',raw:'TEST BRAND SOAP $2.00'}],[{source:'TEST BRAND SOAP $2.00',name:'Soap',section:'pantry'}])[0];assert.equal(clear.section,'household');assert.equal(clear.name,'Soap');assert.equal(clear.receiptName,'TEST BRAND SOAP');
});
test('grounded name completion puts missing product types after their ingredient or flavour',()=>{
 assert.equal(qualifiedReceiptName('Mango','TEST BRAND CHUTNEY MANGO'),'Mango chutney');
 assert.equal(qualifiedReceiptName('Tomato','TEST BRAND KETCHUP TOMATO'),'Tomato ketchup');
 assert.equal(qualifiedReceiptName('Tomato','TEST BRAND ORGANIC KETCHUP TOMATO'),'Organic Tomato ketchup');
 const row={name:'TEST BRAND CHUTNEY MANGO',raw:'TEST BRAND CHUTNEY MANGO $6.25',qty:2,unit:'pcs',amount:'6.25'};
 const result=identifyReceiptItems([row],[{source:row.raw,name:'Mango',section:'pantry'}])[0];
 assert.equal(result.name,'Mango chutney');
 assert.deepEqual([result.raw,result.qty,result.unit,result.amount],[row.raw,row.qty,row.unit,row.amount]);
 assert.equal(qualifiedReceiptName('Mango','TEST BRAND CHUTNEY PEACH'),'');
});
test('Pantry and Household use product words rather than substrings, with no forced section for opaque labels',()=>{
 for(const name of ['Milk','Green peas','Organic ginger','Jaggery bucket 5 kg','Chhas masala','Papad','Plastic-free water','NAYA WATERS','TEST THR CHS RCH','TEST SSME BN','CORRIENDER EACH'])assert.equal(receiptSection(name),'kitchen');
 for(const name of ['Shopping bag','Paper towels','Laundry detergent','Body wash with coconut oil','Pliers','Glass cleaner','TIDE COLDWTR','DOWNY BEADS','COLGATE TP'])assert.equal(receiptSection(name),'household');
 for(const name of ['GROCERY','TEST BRAND BLUE','TEST BRAND 12X600','Potting mix','TEST CRFLY CRFTD'])assert.equal(receiptSection(name),'');
});

test('OCR zero glyphs route stock while printed names and prices stay intact',()=>{
 const raw='600014 0LIVE 0IL 1L 6.25\n600025 DISH S0AP 6.25\n600083 BLACK 0LIVES 10.00\nTOTAL 22.50';
 const rows=identifyReceiptItems(parseReceipt(raw),[],raw);
 assert.deepEqual(rows.map(row=>row.section),['kitchen','household','kitchen']);
 assert.deepEqual(rows.map(row=>[row.raw,row.amount]),[
  ['600014 0LIVE 0IL 1L 6.25','6.25'],
  ['600025 DISH S0AP 6.25','6.25'],
  ['600083 BLACK 0LIVES 10.00','10.00']]);
 assert.equal(receiptSection('600000'),'');
});

test('clear food, drink and household words on mixed-store receipts determine the section',()=>{
 for(const label of ['ROTI CHICKEN','MONSTER VRTY','Mnstr Ultra Paradise','Soft Drink 0range','Sprite Zero','Cocomax Coconut Wtr','0nions Green'])assert.equal(receiptSection(label),'kitchen',label);
 for(const label of ['Bath Tiss Jmbo 202S','Carry Bag Large Ther','FreshCo 2.0 ReuseBag'])assert.equal(receiptSection(label),'household',label);
 for(const label of ['LCBO CARD','MONSTER TOY','ACTIVATED','GIFT CARD'])assert.equal(receiptSection(label),'',label);
 assert.equal(qualifiedReceiptName('Coconut water','Cocomax Coconut Wtr'),'Coconut water');
 assert.equal(qualifiedReceiptName('Green onions','0nions Green'),'Green onions');
 const rows=identifyReceiptItems([
  {name:'Cocomax Coconut Wtr',raw:'Cocomax Coconut Wtr $2.99',amount:'2.99'},
  {name:'Soft Drink 0range',raw:'Soft Drink 0range $8.99',amount:'8.99'},
  {name:'Bath Tiss Jmbo 202S',raw:'Bath Tiss Jmbo 202S $17.99',amount:'17.99'},
  {name:'LCBO CARD',raw:'LCBO CARD $400.00',amount:'400.00'}
 ]);
 assert.deepEqual(rows.map(row=>[row.name,row.receiptName,row.section]),[
  ['Cocomax Coconut Water','Cocomax Coconut Wtr','kitchen'],
  ['Soft Drink Orange','Soft Drink 0range','kitchen'],
  ['Bath Tissue Jumbo 202S','Bath Tiss Jmbo 202S','household'],
  ['LCBO CARD','LCBO CARD','']
 ]);
});
test('printed receipt departments classify unfamiliar labels while clear product types win',()=>{
 const text='21-GROCERY\nZXQ VARIETY 4.99\nTEST SOAP 2.49\n41-HOME\nTEST OPAQUE ITEM 6.89\nTEST MILK 3.99\n27-PRODUC:\nFRESH QT 2.99\nTOTAL 21.35';
 const rows=parseReceipt(text);
 assert.deepEqual(rows.map(row=>row.department),['kitchen','kitchen','household','household','kitchen']);
 assert.deepEqual(identifyReceiptItems(rows).map(row=>row.section),['kitchen','household','household','kitchen','kitchen']);
 assert.deepEqual(rows.map(row=>row.amount),['4.99','2.49','6.89','3.99','2.99']);
 const opaque=parseReceipt('TEST MARKET\nZXQ VARIETY 6.89');
 assert.equal(identifyReceiptItems(opaque)[0].section,'');
 const doc=documentFrom([{lines:['27-PRODUC:','ZXQ VARIETY 4.99','41-HOME','TEST OPAQUE ITEM 6.89','TOTAL 11.88'],labels:[{line:1,name:'ZXQ VARIETY',section:'unknown'},{line:3,name:'TEST OPAQUE ITEM',section:'unknown'}]}],{name:'synthetic.jpg'},{ai:true});
 assert.deepEqual(doc.items.map(row=>row.section),['kitchen','household']);
});
test('repeated purchases repair display names from another printed line while retaining every original line',()=>{
 const row=(name,amount='8.99',itemNumber='')=>({name,raw:`${itemNumber?itemNumber+' ':''}${name} ${amount}`,amount,qty:1,unit:'pcs',itemNumber});
 const cream=[row('35% FIELD WHIPPING CREAM'),row('35% FIELD WHIPPING CREAM'),row('35% FIELD WHIPPING CREAN')];
 const annotations=cream.slice(0,2).map(item=>({source:item.raw,name:'35% Whipping cream',section:'pantry'}));
 const named=identifyReceiptItems(cream,annotations);
 assert.deepEqual(named.map(item=>item.name),['35% Whipping cream','35% Whipping cream','35% Whipping cream']);
 assert.equal(named[2].receiptName,'35% FIELD WHIPPING CREAN');assert.equal(named[2].raw,cream[2].raw);assert.equal(named[2].nameSource,'repeated');
 const produce=[row('EGGPLANT BABY','3.78','123456'),row('EGGPLANI BABY','4.23','123456')];
 const corrected=identifyReceiptItems(produce,[{source:produce[0].raw,name:'Baby eggplant',section:'pantry'},{source:produce[1].raw,name:'EGGPLANI BABY',section:'pantry'}]);
 assert.deepEqual(corrected.map(item=>item.name),['Baby eggplant','Baby eggplant']);assert.deepEqual(corrected.map(item=>item.amount),['3.78','4.23']);
 const different=[row('35% FIELD WHIPPING CREAM'),row('25% FIELD WHIPPING CREAM'),row('35% FIELD WHIPPING CREAM')];
 const separated=identifyReceiptItems(different,[{source:different[0].raw,name:'35% Whipping cream',section:'pantry'},{source:different[2].raw,name:'35% Whipping cream',section:'pantry'}]);
 assert.equal(separated[1].name,'25% FIELD WHIPPING CREAM');
});
test('unnumbered repeated purchases use a unique printed spelling without merging lines',()=>{
 const names=['35% Lactantia Whipping Cream','35% Lactantia Whipping Crean','35% Lactantia Whipping Cream','35% Lactantla Whipping Crean','35% Lactantia Whipping Cream'];
 const rows=names.map(name=>({name,raw:name+' $8.99',amount:'8.99',qty:1,unit:'pcs'}));
 const fixed=identifyReceiptItems(rows);
 assert.equal(fixed.length,5);
 assert.deepEqual(fixed.map(row=>row.name),Array(5).fill('35% Whipping cream'));
 assert.deepEqual(fixed.map(row=>row.receiptName),names);
 assert.deepEqual(fixed.map(row=>row.section),Array(5).fill('kitchen'));
 assert.equal(fixed[1].receiptName,names[1]);
 assert.equal(fixed[3].receiptName,names[3]);
 assert.equal(fixed[3].raw,rows[3].raw);
 const distinct=identifyReceiptItems([
  {name:'TEST MILD SAUCE',raw:'TEST MILD SAUCE $5.00',amount:'5.00',qty:1,unit:'pcs'},
  {name:'TEST MILD SAUCE',raw:'TEST MILD SAUCE $5.00',amount:'5.00',qty:1,unit:'pcs'},
  {name:'TEST WILD SAUCE',raw:'TEST WILD SAUCE $5.00',amount:'5.00',qty:1,unit:'pcs'},
 ]);
 assert.equal(distinct[2].receiptName,'TEST WILD SAUCE');
});
test('verified Costco household labels override conflicting model categories without changing evidence',()=>{
 for(const receiptName of ['TIDE COLDWTR','DOWNY BEADS','COLGATE TP']){
  const row={name:receiptName,receiptName,raw:`${receiptName} $27.99`,qty:1,unit:'item',amount:'27.99'};
  const named=identifyReceiptItems([row],[{source:row.raw,name:receiptName,section:'pantry'}])[0];
  assert.equal(named.section,'household');
  assert.equal(named.receiptName,receiptName);
  assert.equal(named.raw,row.raw);
  assert.equal(named.amount,row.amount);
 }
 assert.equal(receiptSection('TIDE RICE'),'kitchen');
 assert.equal(receiptSection('COLGATE SNACKS'),'kitchen');
});
test('user-confirmed Surati bhindi displays Bhindi without changing the printed purchase',()=>{
 const row={name:'SURATI BHINDI',raw:'(4)06865600856 SURATI BHINDI MRJ\n4 @ $1.79 7.16',qty:4,unit:'pcs',amount:'7.16'};
 const named=identifyReceiptItems([row])[0];
 assert.deepEqual([named.name,named.section,named.receiptName,named.raw,named.qty,named.unit,named.amount],['Bhindi','kitchen',row.name,row.raw,4,'pcs','7.16']);
 assert.equal(receiptSection('SURATI BHINDI'),'kitchen');
 assert.notEqual(identifyReceiptItems([{...row,name:'SURATI GATHIYA'}])[0].name,'Bhindi');
});
test('document evidence and product identity remain separate from quantities, amounts and repeated purchases',()=>{
 const lines=['TEST BRAND WHIPPING CREAM 35% $4.00','TEST BRAND WHIPPING CREAM 35% $4.00','TEST BRAND SOAP $3.00','GROCERY $2.00','TOTAL $13.00'];
 const doc=documentFrom([{lines,labels:[{line:0,name:'35% Whipping cream',section:'pantry'},{line:1,name:'35% Whipping cream',section:'pantry'},{line:2,name:'Soap',section:'household'},{line:3,name:'Grocery',section:'unknown'}]}],{name:'synthetic.jpg'},{ai:true});
 assert.equal(doc.items.length,4);assert.deepEqual(doc.items.map(r=>r.name),['35% Whipping cream','35% Whipping cream','Soap','Grocery']);assert.equal(doc.items[0].qty,1);assert.equal(doc.items[0].amount,'4.00');assert.equal(doc.items[0].receiptName,'TEST BRAND WHIPPING CREAM 35%');assert.equal(doc.items[2].section,'household');assert.equal(doc.items[3].section,'');assert.equal(doc.ocr.text,lines.join('\n'));assert.deepEqual(doc.ocr.sections[0].lines,lines);assert.deepEqual(doc.audit.warnings,[]);
});
test('verified retailer SKU and receipt words resolve opaque products without an outside scan request',()=>{
 const text='COSTCO WHOLESALE\n161552 KS QUE PASA $6.99\n1081570 MF CHEESE SA $13.99\nTOTAL $20.98';
 const rows=identifyReceiptItems(parseReceipt(text),[],text);
 assert.deepEqual(rows.map(row=>[row.name,row.section,row.nameSource]),[['Tortilla chips','kitchen','verified-catalog'],['Nacho cheese sauce','','verified-catalog']]);
 assert.match(rows[1].warning,/animal rennet/);
 assert.deepEqual(rows.map(row=>[row.receiptName,row.amount]),[['KS QUE PASA','6.99'],['MF CHEESE SA','13.99']]);
 const wrongStore=identifyReceiptItems(parseReceipt(text),[],'OTHER STORE\n'+text.split('\n').slice(1).join('\n'));
 assert.deepEqual(wrongStore.map(row=>row.name),['KS QUE PASA','MF CHEESE SA']);
 const wrongLabel=identifyReceiptItems([{name:'KS OTHER ITEM',itemNumber:'161552',raw:'161552 KS OTHER ITEM $6.99',amount:'6.99'}],[],text);
 assert.equal(wrongLabel[0].name,'KS OTHER ITEM');
 const conflicting=identifyReceiptItems([{name:'KS QUE PASA SOAP',itemNumber:'161552',raw:'161552 KS QUE PASA SOAP $6.99',amount:'6.99'}],[],text);
 assert.equal(conflicting[0].name,'KS QUE PASA SOAP');assert.equal(conflicting[0].section,'household');
 const doc=documentFrom([{lines:text.split('\n'),labels:[]}],{name:'synthetic.jpg'},{ai:true});
 assert.deepEqual(doc.items.map(row=>row.name),['Tortilla chips','Nacho cheese sauce']);
});
test('short display names use printed evidence and keep gift cards out of stock',()=>{
 const text='COSTCO WHOLESALE\n305882 KS IBU 400M 16.99\n399 DOORDASH2X50 79.99\n401150 NANO 24X93ML 13.49\nSUBTOTAL 110.47';
 const rows=identifyReceiptItems(parseReceipt(text),[],text);
 assert.deepEqual(rows.map(row=>[row.name,row.section]),[
  ['Ibuprofen','household'],['DoorDash gift cards',''],['Drinkable yogurt','kitchen']
 ]);
 assert.deepEqual(rows.map(row=>row.receiptName),['KS IBU 400M','DOORDASH2X50','NANO']);
 assert.deepEqual(rows.map(row=>row.amount),['16.99','79.99','13.49']);
 assert.deepEqual(rows.map(row=>row.raw),text.split('\n').slice(1,4));
 assert.equal(rows[1].excludedFromPantry,true);
 assert.equal(rows[1].exclusionReason,'non-stock');
 assert.equal(rows[2].qty,2232);
 assert.equal(rows[2].unit,'ml');
 const otherStore=identifyReceiptItems(parseReceipt(text),[],'OTHER STORE\n'+text.split('\n').slice(1).join('\n'));
 assert.deepEqual(otherStore.map(row=>row.name),['KS IBU 400M','DOORDASH2X50','NANO']);
 assert.equal(otherStore[1].excludedFromPantry,true);
 const mismatched=identifyReceiptItems([{name:'KS IBU 200M',itemNumber:'305882',raw:'305882 KS IBU 200M 16.99',amount:'16.99'}],[],text);
 assert.equal(mismatched[0].name,'KS IBU 200M');
});
test('a recognizable produce abbreviation is Pantry without changing its receipt line',()=>{
 const line='Tom Diced $10.76 C';
 const row=identifyReceiptItems([{name:'Tom Diced',raw:line,amount:'10.76',qty:4,unit:'pcs'}])[0];
 assert.deepEqual([row.name,row.section,row.receiptName,row.raw,row.amount,row.qty],['Diced tomatoes','kitchen','Tom Diced',line,'10.76',4]);
 assert.equal(receiptSection('TOM TOY'),'');
});
test('a printed merchant prefix can be removed while keeping the product and receipt evidence',()=>{
 const text='CITRUS SPICE GROCERIES\nCITRUS SPICE WHOLE WHEAT FLOUR 2KG $3.49\nCITRUS SPICE RAW CASHEW 4 LB $8.99\nTOTAL $12.48';
 const rows=identifyReceiptItems(parseReceipt(text),[],text);
 assert.deepEqual(rows.map(row=>[row.name,row.section,row.nameSource]),[['Whole wheat flour','kitchen','merchant-prefix'],['Raw cashew','kitchen','merchant-prefix']]);
 assert.deepEqual(rows.map(row=>[row.receiptName,row.amount]),[['CITRUS SPICE WHOLE WHEAT FLOUR','3.49'],['CITRUS SPICE RAW CASHEW','8.99']]);
 assert.equal(rows[0].raw,'CITRUS SPICE WHOLE WHEAT FLOUR 2KG $3.49');
 assert.equal(identifyReceiptItems(parseReceipt(text),[],'OTHER GROCERIES\n'+text.split('\n').slice(1).join('\n'))[0].name,'CITRUS SPICE WHOLE WHEAT FLOUR');
 assert.equal(identifyReceiptItems([{name:'CITRUS SPICE 2L',raw:'CITRUS SPICE 2L $3.49',amount:'3.49'}],[],text)[0].name,'CITRUS SPICE 2L');
 const firstProduct='TEST BRAND WHIPPING CREAM 35%\n$4.00\nTEST BRAND WHIPPING CREAM 35% $4.00';
 assert.equal(identifyReceiptItems([{name:'TEST BRAND WHIPPING CREAM 35%',raw:'TEST BRAND WHIPPING CREAM 35% $4.00',amount:'4.00'}],[],firstProduct)[0].name,'TEST BRAND WHIPPING CREAM 35%');
});
test('Costco household products use verified SKU and printed words while retaining receipt evidence',()=>{
 const receiptText='COSTCO WHOLESALE\n1974989 EVRST 12X600 42.99 H\n2633624 CHARMIN ULTR 32.49 H\n3458556 TIDE COLDWTR 27.99 H';
 const rows=[['1974989','EVRST 12X600','42.99'],['2633624','CHARMIN ULTR','32.49'],['3458556','TIDE COLDWTR','27.99'],['3458556','TIDE COLDWTR','27.99']].map(([itemNumber,name,amount])=>({itemNumber,name,amount,qty:1,unit:'pcs',raw:itemNumber+' '+name+' '+amount+' H'}));
 const named=identifyReceiptItems(rows,[],receiptText);
 assert.deepEqual(named.map(row=>[row.name,row.section]),[['White towel rolls','household'],['Toilet paper','household'],['Coldwater laundry detergent','household'],['Coldwater laundry detergent','household']]);
 assert.ok(named.every((row,i)=>row.nameSource==='verified-catalog'&&row.receiptName===rows[i].name&&row.raw===rows[i].raw&&row.amount===rows[i].amount&&row.qty===1));
 const missingHeader=receiptText.split('\n').slice(1).join('\n');
 assert.deepEqual(identifyReceiptItems(rows,[],missingHeader).map(row=>row.name),named.map(row=>row.name));
 assert.equal(identifyReceiptItems([rows[0]],[],missingHeader.split('\n')[0])[0].name,'EVRST 12X600');
 assert.equal(identifyReceiptItems([rows[0]],[],'OTHER STORE')[0].name,'EVRST 12X600');
 assert.equal(identifyReceiptItems(rows,[],'OTHER STORE\n'+missingHeader)[0].name,'EVRST 12X600');
 assert.equal(identifyReceiptItems([{...rows[0],name:'EVRST SOAP'}],[],receiptText)[0].name,'EVRST SOAP');
});

test('two independently verified Costco SKUs recover products when the logo is unreadable',()=>{
 const text='VHOLESALE\n25771 MINI CUKES 3.79\n1474938 COLGATE PR 18.99 H\n435259 2% FINE-FILT 6.69\nSUBTOTAL 29.47';
 const rows=identifyReceiptItems(parseReceipt(text),[],text);
 assert.deepEqual(rows.map(row=>[row.name,row.section]),[
  ['Mini cucumbers','kitchen'],['Pro-Relief toothpaste','household'],['Fine-filtered milk 2%','kitchen']
 ]);
 assert.equal(rows[0].receiptName,'MINI CUKES');
 assert.equal(rows[1].raw,'1474938 COLGATE PR 18.99 H');
 assert.equal(identifyReceiptItems(parseReceipt('25771 MINI CUKES 3.79'),[],'OTHER STORE\n25771 MINI CUKES 3.79')[0].name,'MINI CUKES');
});
test('verified food and household SKUs keep each price and printed label across a mixed basket',()=>{
 const text='OSTCO\nWHOLESALE\n232952 COKE ZERO 17.99 H\n1041477 PINEAP JUICE 11.99 H\n1792990 KS PAD - JLA 21.49\n810 LCBO CARD 400.00\nSUBTOTAL 451.47';
 const rows=identifyReceiptItems(parseReceipt(text),[],text);
 assert.deepEqual(rows.map(row=>[row.name,row.amount,row.section]),[
  ['Coke Zero','17.99','kitchen'],['Pineapple juice','11.99','kitchen'],['Absorbent pads','21.49','household'],['LCBO CARD','400.00','']
 ]);
 assert.deepEqual(rows.map(row=>row.receiptName),['COKE ZERO','PINEAP JUICE','KS PAD - JLA','LCBO CARD']);
 assert.equal(rows[2].raw,'1792990 KS PAD - JLA 21.49');
 assert.equal(identifyReceiptItems(parseReceipt(text),[],'OTHER STORE\n'+text.split('\n').slice(2).join('\n'))[2].name,'KS PAD - JLA');
});
test('food categories recognize weighed fruit, yogurt drinks, limeade and chocolate candy',()=>{
 for(const label of ['Cherries Red','Yog Drink Ayran','Simply Chy Limeade','M&Ms Minis'])assert.equal(receiptSection(label),'kitchen',label);
 for(const label of ['Cherry scented cleaner','Limeade shampoo','Mini tools'])assert.notEqual(receiptSection(label),'kitchen',label);
});
test('repeated item numbers repair one-letter OCR labels without merging purchases or hiding source lines',()=>{
 const lines=['123456 TEST TOVATO $2.11','123456 TEST TOMATO $3.22','123456 TEST TOMATO $4.33','654321 TEST TOVATO $5.44'];
 const rows=identifyReceiptItems(parseReceipt(lines.join('\n')));
 assert.equal(rows.length,4);
 assert.deepEqual(rows.map(row=>row.receiptName),['TEST TOMATO','TEST TOMATO','TEST TOMATO','TEST TOVATO']);
 assert.equal(rows[0].ocrName,'TEST TOVATO');assert.equal(rows[0].nameSource,'repeated-label');
 assert.deepEqual(rows.map(row=>row.amount),['2.11','3.22','4.33','5.44']);
 assert.equal(rows[0].raw,lines[0]);assert.equal(rows[3].raw,lines[3]);
 const doc=documentFrom([{lines,labels:[]}],{name:'synthetic.jpg'},{ai:true});
 assert.equal(doc.items[0].receiptName,'TEST TOMATO');assert.equal(doc.items[0].ocrName,'TEST TOVATO');
 assert.equal(doc.ocr.text,lines.join('\n'));
 const variants=identifyReceiptItems(parseReceipt('123456 TEST TOMATO $2.11\n123456 TEST POTATO $3.22'));
 assert.deepEqual(variants.map(row=>row.receiptName),['TEST TOMATO','TEST POTATO']);
});
test('two full repeated labels support one middle wrapped-line dropout at the same printed unit price',()=>{
 const text='SAMPLEBOX SPICY CRACKER $2.25\nSPICY CRACKER $2.25\nSAMPLEBOX SPICY CRACKER\n13 @ $2.25ea. $29.25\nSUBTOTAL $33.75';
 const rows=identifyReceiptItems(parseReceipt(text),[],text);
 assert.deepEqual(rows.map(row=>row.receiptName),Array(3).fill('SAMPLEBOX SPICY CRACKER'));
 assert.deepEqual(rows.map(row=>row.amount),['2.25','2.25','29.25']);
 assert.equal(rows[1].raw,'SPICY CRACKER $2.25');
 assert.equal(rows[1].ocrName,'SPICY CRACKER');
 const different=identifyReceiptItems(parseReceipt(text.replace('SPICY CRACKER $2.25','SPICY CRACKER $2.35')),[],text);
 assert.equal(different[1].receiptName,'SPICY CRACKER');
});

test('meat and alcohol purchases stay visible for bill review without being assigned to vegetarian pantry',()=>{
 const text='21-GROCERY SAMPLE SODA 1.00\n26-LIQUOR SAMPLE BEER 2.00\n31-MEATS SAMPLE DRUMSTICKS 3.00\nSUBTOTAL 6.00';
 const rows=identifyReceiptItems(parseReceipt(text),[],text);
 assert.deepEqual(rows.map(row=>[row.name,row.amount,row.section]),[
  ['SAMPLE SODA','1.00','kitchen'],['SAMPLE BEER','2.00',''],['SAMPLE DRUMSTICKS','3.00','']
 ]);
 assert.equal(rows[1].excludedFromPantry,true);assert.equal(rows[2].excludedFromPantry,true);
 assert.deepEqual(auditReceipt(text,rows).warnings,[]);
});

test('a Walmart barcode plus visible words can identify drink and cleaner while preserving the OCR evidence',()=>{
 const text='Walmart\nCRLSH ZERO 0 056000010660 $8.28 J\nLYS0L BATH P 059631882930 $3.97 J\nLYSOL BATH P 059631882930 $3.97 J\nSUBTOTAL $16.22';
 const rows=identifyReceiptItems(parseReceipt(text),[],text);
 assert.deepEqual(rows.map(row=>[row.name,row.section,row.nameSource]),[
  ['Crush Zero Orange','kitchen','verified-catalog'],['Bathroom cleaner','household','verified-catalog'],['Bathroom cleaner','household','verified-catalog']
 ]);
 assert.deepEqual(rows.map(row=>row.receiptName),['CRLSH ZERO 0','LYS0L BATH P','LYSOL BATH P']);
 assert.equal(rows[0].raw,'CRLSH ZERO 0 056000010660 $8.28 J');
 assert.equal(identifyReceiptItems(parseReceipt(text),[],'OTHER STORE\n'+text.split('\n').slice(1).join('\n'))[0].name,'CRLSH ZERO 0');
 assert.equal(identifyReceiptItems([{...rows[0],name:'OTHER ZERO 0',receiptName:'OTHER ZERO 0'}],[],text)[0].name,'OTHER ZERO 0');
 assert.equal(identifyReceiptItems([{...rows[0],itemNumber:'000000000000'}],[],text)[0].name,'CRLSH ZERO 0');
});

test('a manufacturer-verified plant seasoning is pantry food but unrelated meat stays excluded',()=>{
 const text='TOMAX STEAM MEAT 5 SPICES PDR W $2.99\nSAMPLE MEAT SPICES PDR W $3.99\nSUBTOTAL $6.98';
 const rows=identifyReceiptItems(parseReceipt(text),[],text);
 assert.equal(rows[0].name,'Five-spice powder');
 assert.equal(rows[0].receiptName,'TOMAX STEAM MEAT 5 SPICES PDR');
 assert.equal(rows[0].section,'kitchen');
 assert.equal(rows[0].nameSource,'verified-catalog');
 assert.equal(rows[0].raw,'TOMAX STEAM MEAT 5 SPICES PDR W $2.99');
 assert.equal(rows[1].section,'');
 assert.equal(rows[1].excludedFromPantry,true);
});

test('short till prefixes are removed only when remaining printed words identify a product',()=>{
 const text='SAMPLE MARKET\nAB WASABI IN TUBE FAMILY SIZE $6.59\nXY LIGHT PRSVD MUSTARD STEM $6.97\nQW TRUFFLE INSTANT NOODLE $4.49\nYZ ON SWEETENED SOYA DRINK $5.98\nMF CHEESE SA $13.99\nTEST TOMATO $2.11\nSUBTOTAL $40.13';
 const rows=identifyReceiptItems(parseReceipt(text),[],text);
 assert.deepEqual(rows.map(row=>row.name),[
  'WASABI','LIGHT Preserved MUSTARD STEM','TRUFFLE INSTANT NOODLE','SWEETENED SOYA DRINK','MF CHEESE SA','TEST TOMATO'
 ]);
 assert.deepEqual(rows.map(row=>row.receiptName),[
  'AB WASABI IN TUBE FAMILY SIZE','XY LIGHT PRSVD MUSTARD STEM','QW TRUFFLE INSTANT NOODLE','YZ ON SWEETENED SOYA DRINK','MF CHEESE SA','TEST TOMATO'
 ]);
 assert.equal(rows[0].raw,'AB WASABI IN TUBE FAMILY SIZE $6.59');
 assert.deepEqual(rows.map(row=>row.amount),['6.59','6.97','4.49','5.98','13.99','2.11']);
});

test('a verified Coles header shortens names and keeps nonvegetarian soup out of pantry',()=>{
 const text='Tax Invoice ABN: 45 004 189 708\nColes\nTEST ALTONA\nCOLES SIMPLY LENTILS 420GRAM $1.90\n2 @ $0.95 EACH\nCOLES SEASONING 40GRAM $2.50\n2 @ $1.25 EACH\nCOLES CHICKEN C SOUP 430GRAM $5.60\n2 @ $2.80 EACH';
 const rows=identifyReceiptItems(parseReceipt(text),[],text);
 assert.deepEqual(rows.map(row=>[row.name,row.section]),[['Lentils','kitchen'],['Seasoning','kitchen'],['Chicken soup','']]);
 assert.equal(rows[2].receiptName,'COLES CHICKEN C SOUP');
 assert.equal(rows[2].excludedFromPantry,true);
 assert.equal(rows[0].receiptName,'COLES SIMPLY LENTILS');
 const unverified=text.replace('\nColes\n','\nOther store\n');
 assert.equal(identifyReceiptItems(parseReceipt(unverified),[],unverified)[0].name,'COLES SIMPLY LENTILS');
});

test('related flavours need distinct barcodes on the same receipt and retain their evidence',()=>{
 const a={name:'ZXQ LEMON',itemNumber:'90000001011'},b={name:'ZXQ PEACH',itemNumber:'90000001012'};
 assert.deepEqual(identifyReceiptItems([a,b]).map(x=>[x.name,x.receiptName]),[['Lemon','ZXQ LEMON'],['Peach','ZXQ PEACH']]);
 for(const other of [{...b,itemNumber:a.itemNumber},{...b,itemNumber:'90000003012'},{...b,department:'household'},a]){
  assert.equal(identifyReceiptItems([a,other])[0].name,a.name);
 }
 assert.equal(identifyReceiptItems([a])[0].name,a.name);
 assert.deepEqual(identifyReceiptItems([{...a,name:'PINK LEMON'},{...b,name:'PINK PEACH'}]).map(x=>x.name),['PINK LEMON','PINK PEACH']);
});

test('a dairy barcode cannot override a contradictory product or percentage',()=>{
 const sample={name:'FRLF MILK 2%',itemNumber:'811620021784'};
 const rows=identifyReceiptItems([sample,{...sample,name:'FRLF MILK 1%'},{...sample,name:'HAND SOAP'}]);
 assert.equal(rows[0].name,'2% Milk');
 assert.notEqual(rows[1].name,'2% Milk');
 assert.equal(rows[2].section,'household');
});

test('a recognizable product survives a missing or incomplete AI label with its variety intact',()=>{
 const lines=['LACTANTIA ORGANIC WHIPPING CREAM 35% 1L $4.95','NAYA WATERS $2.00','KRAFT 2L KCP $6.15','SAVERA PANEER 500G $3.99'];
 const {items}=documentFrom([{lines,labels:[{line:0,name:'Cream',section:'household'}]}],{},{ai:true});
 assert.deepEqual(items.map(x=>x.name),['Organic whipping cream 35%','Waters','Ketchup','Paneer']);
 assert.ok(items.every(x=>x.section==='kitchen'));
 assert.deepEqual(items.map(x=>x.raw),lines);
 assert.deepEqual(items.map(x=>x.amount),['4.95','2.00','6.15','3.99']);
 assert.deepEqual([items[2].qty,items[2].unit],[2,'L']);
 for(const name of ['CEDAR SOAP','NAYA BLUE','KRAFT KCP REFILL KIT','CEDAR WOOD','MTR BOX']){
  assert.equal(identifyReceiptItems([{name}])[0].name,name);
 }
});
test('abbreviated produce stays separate from cleaning products and from opaque labels',()=>{
 const rows=identifyReceiptItems(['FM MINI CUC','WMELON RED SDLS','SIPW STWBRRY','PHILA SOFT PLAIN','WMELON HAND SOAP','MINI BOX'].map(name=>({name})));
 assert.deepEqual(rows.map(row=>row.section),['kitchen','kitchen','kitchen','kitchen','household','']);
 assert.deepEqual(rows.map(row=>row.name),['Mini cucumbers','Red seedless watermelon','SIPW STWBRRY','PHILA SOFT PLAIN','WMELON HAND SOAP','MINI BOX']);
});

test('regional grocery labels preserve piece counts and vegetarian review',()=>{
 const lines=['KRUSKA 6 KOM 3.10','JABUKE 3 KOM 4.10','GRAH 250G 2.15','FARINE 1KG 2.40','PIZZA CAPRICCIOSA 5.50','SIR TVRDI 300G 6.00'];
 const rows=documentFrom([{lines,labels:lines.map((_,line)=>({line,section:'pantry'}))}],{},{ai:true}).items;
 assert.deepEqual(rows.map(x=>x.section),['kitchen','kitchen','kitchen','kitchen','','']);
 assert.equal(rows[1].qty,3);assert.equal(rows[1].unit,'pcs');
 assert.equal(rows[1].raw,lines[1]);
 assert.match(rows[4].warning,/toppings/);assert.match(rows[5].warning,/rennet/);
 assert.equal(receiptSection('JABUKE'),'kitchen');assert.equal(receiptSection('GRAH'),'kitchen');
 assert.equal(receiptSection('SALATA'),'kitchen');assert.equal(receiptSection('TERRA KOM'),'');
});

test('product names preserve measurements, qualifiers and receipt evidence separately',()=>{
 const rows=identifyReceiptItems([{name:'PEANUTS SPLIT'},{name:'ORGANIC PEARS (LB)'},{name:'MILK 2%'},{name:'UNKNOWN TYPE (LB)'}]);
 assert.equal(rows[0].name,'Split peanuts');
 assert.equal(rows[2].name,'2% Milk');
 assert.equal(rows[2].receiptName,'MILK 2%');
 assert.equal(rows[3].name,'UNKNOWN TYPE (LB)');
});

test('Dutch vocabulary requires a table header and preserves unknown identifiers and dietary review',()=>{
 const labels=['BIOLOGISCHE AARDBEIEN','VERSE SPINAZIE','MELKAN GEITENKAAS','OPAQUE DEEG','KIP MET KAAS'];
 const named=identifyReceiptItems(labels.map(name=>({name})),[],'Aant Omschrijving Prijs Bedrag');
 assert.deepEqual(named.map(x=>x.name),['Organic strawberries','Fresh spinach','Goat cheese','OPAQUE DEEG','KIP MET KAAS']);
 assert.equal(named[2].section,'');assert.equal(named[2].suggestedSection,'kitchen');
 assert.match(named[2].warning,/rennet/);
 assert.equal(identifyReceiptItems([{name:labels[0]}])[0].name,labels[0]);
 assert.equal(receiptSection('CARB'),'');
 assert.equal(receiptSection('PURE'),'');
});
