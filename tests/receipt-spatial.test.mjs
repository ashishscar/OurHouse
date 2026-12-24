import test from 'node:test';
import assert from 'node:assert/strict';
import {assembleReceiptColumns,assembleSpatial,assembleTabular,detectReceiptColumnGutter,numberedReceiptProducts,resolveOrphanPrices} from '../receipts/spatial.mjs';
import {documentFrom} from '../receipts/document.mjs';
import {parseReceipt} from '../receipts/parser.mjs';

const quad=(x,y,w,h,slope=0)=>[[x,y],[x+w,y+slope*w],[x+w,y+slope*w+h],[x,y+h]];

test('bottle decimal and separate deposit do not shift subsequent amounts onto the printed count',()=>{
 const texts=['JUICE 0,50','3.50 B','Pfand','0.25*B','BREAD','1.25 A','CHEESE','4.50 A','Posten: 4'];
 const boxes=texts.map((_,i)=>quad(i%2?230:20,20+Math.floor(i/2)*21,i%2?50:135,17));
 const {lines}=assembleSpatial({texts,boxes,scores:texts.map(()=>.98)});
 assert.deepEqual(lines,['JUICE 0,50 3.50 B','Pfand 0.25*B','BREAD 1.25 A','CHEESE 4.50 A','Posten: 4']);
 const rows=parseReceipt(lines.join('\n'));
 assert.deepEqual(rows.map(r=>r.amount),['3.50','1.25','4.50']);
 assert.match(rows[0].warning,/bottle size/);
});

test('two numbered product stacks split at an empty gutter, not at a price column',()=>{
 const entries=[];
 for(let i=0;i<6;i++){
  entries.push([`${i+1}. TEST LEFT ITEM ${i+1}`,20,20+i*35,150],['1.00',210,20+i*35,45]);
  entries.push([`${i+7}. TEST RIGHT ITEM ${i+7}`,520,20+i*35,175],['2.00',750,20+i*35,45]);
 }
 const record={texts:entries.map(e=>e[0]),boxes:entries.map(([,x,y,w])=>quad(x,y,w,15)),scores:entries.map(()=>.98)};
 const gutter=detectReceiptColumnGutter(record);
 assert.ok(gutter.x>255&&gutter.x<520);
 assert.equal(gutter.leftAnchors,6);
 assert.equal(gutter.rightAnchors,6);
 assert.equal(gutter.leftBoxes,12);
 assert.equal(gutter.rightBoxes,12);
 const assembled=assembleReceiptColumns(record);
 assert.equal(assembled.columns.length,2);
 assert.equal(parseReceipt(assembled.lines.join('\n')).length,12);
 assert.match(assembled.lines[0],/^1\. TEST LEFT ITEM 1 1\.00$/);
 assert.match(assembled.lines.at(-1),/^12\. TEST RIGHT ITEM 12 2\.00$/);
 const numbered=numberedReceiptProducts(record);
 assert.deepEqual(numbered.rows.map(row=>[row.position,row.amount]),Array.from({length:12},(_,i)=>[i+1,i<6?'1.00':'2.00']));
 const tilted={...record,baseline_slope:.13,boxes:entries.map(([,x,y,w])=>quad(x,y+.13*x,w,15,.13))};
 assert.deepEqual(numberedReceiptProducts(tilted).rows.map(row=>[row.position,row.amount]),numbered.rows.map(row=>[row.position,row.amount]));
 const scaled={...record,boxes:record.boxes.map(q=>q.map(([x,y])=>[x/3,y/3]))};
 assert.ok(detectReceiptColumnGutter(scaled));
 const single={texts:entries.filter((_,i)=>i%4<2).map(e=>e[0]),boxes:entries.filter((_,i)=>i%4<2).map(([,x,y,w])=>quad(x,y,w,15)),scores:Array(12).fill(.98)};
 assert.equal(detectReceiptColumnGutter(single),null);
 assert.equal(assembleReceiptColumns(single).columns.length,1);
 const scrambled={...record,texts:record.texts.map((text,i)=>i%4===2?`${30-i/4}. TEST RIGHT ITEM`:text)};
 assert.equal(detectReceiptColumnGutter(scrambled),null);
});

test('numbered strips keep missing prices unresolved and attach barcode-row amounts once',()=>{
 const entries=[];
 for(let i=0;i<6;i++){
  const y=20+i*50;
  entries.push([`${i+1}. SAMPLE LEFT ${i+1}`,20,y,150],['1.00',210,y+24,45]);
  entries.push([`${i+7}. SAMPLE RIGHT ${i+7}`,520,y,170]);
  if(i!==2)entries.push(['2.00',750,y+24,45]);
 }
 // A faded decimal is normalized only in the established amount column,
 // with the literal OCR reading and a review warning retained.
 entries.push(['2 00',750,20+2*50+24,45]);
 entries.push(['2 x 1.00',640,20+2*50+25,65]);
 const record={texts:entries.map(e=>e[0]),boxes:entries.map(([,x,y,w])=>quad(x,y,w,15)),scores:entries.map(e=>e[0]==='2.00'&&e[2]===(20+4*50+24) ? .81 : .98)};
 const result=numberedReceiptProducts(record);
 assert.equal(result.rows.length,12);
 assert.deepEqual(result.rows.filter(row=>row.position>=7).map(row=>row.amount),['2.00','2.00','2.00','2.00','2.00','2.00']);
 assert.deepEqual(result.rows.find(row=>row.position===9).warnings,['decimal-point-unread']);
 assert.equal(result.rows.find(row=>row.position===9).amountText,'2 00');
 assert.equal(result.rows.find(row=>row.position===9).count,2);
 assert.deepEqual(result.rows.find(row=>row.position===11).warnings,['low-confidence-amount']);
 assert.equal(result.rows.filter(row=>row.evidence.amount!==null).length,12);
 const uncertain={...record,scores:record.scores.map((score,index)=>record.texts[index]==='2 00'?.75:score)};
 assert.deepEqual(numberedReceiptProducts(uncertain).rows.find(row=>row.position===9).warnings,['amount-not-read','rate-unconfirmed']);
 const misplaced={...record,boxes:record.boxes.map((box,index)=>record.texts[index]==='2 00'?quad(640,20+2*50+24,45,15):box)};
 assert.equal(numberedReceiptProducts(misplaced).rows.find(row=>row.position===9).amount,null);
 const tilted={...record,baseline_slope:.11,boxes:record.boxes.map(box=>box.map(([x,y])=>[x,y+.11*x]))};
 assert.deepEqual(numberedReceiptProducts(tilted).rows.map(row=>row.amount),result.rows.map(row=>row.amount));
});

test('four-column order uses line totals and purchased counts across categories',()=>{
 const cells=[
  ['Détail de votre commande',10,-20,120],['du 01/01/2026 (4 produits)',180,-20,125],
  ['Désignation',10,10,90],['Quantité',145,10,65],['Prix unitaire TTC',230,10,105],['Total TTC',340,10,65],
  ['EPICERIE SALÉE (2 produits)',10,40,140],
  ['TEST RICE 500g',10,70,110],['1',150,70,10],['4.00',245,70,40],['4.00',350,70,40],
  ['TEST OATS 200g',10,100,110],['2',150,100,10],['2.00',245,100,40],['4.00',350,100,40],
  ['TEST OATS 200g',10,101,110],
  ['HYGIÈNE BEAUTÉ (1 produit)',10,130,140],
  ['Mouchoirs 2 plis',10,160,110],['1',150,160,10],['1.50',245,160,40],['1.50',350,160,40],
  ['Total de la commande :',180,200,155],['9.50',350,200,40]
 ];
 const record={texts:cells.map(x=>x[0]),boxes:cells.map(([,x,y,w])=>quad(x,y,w,12)),scores:cells.map(()=>.98)};
 const table=assembleTabular(record);
 assert.equal(table.rows,3);
 const doc=documentFrom([{lines:table.lines,native:true}],{name:'order.webp'},{ai:true});
 assert.deepEqual(doc.items.map(item=>[item.amount,item.packCount,item.section]),[['4.00',1,'kitchen'],['4.00',2,'kitchen'],['1.50',1,'household']]);
 assert.equal(doc.audit.productCount,4);
 assert.equal(doc.audit.netSum,'9.50');
 assert.equal(doc.audit.total,'9.50');
 const rotated={...record,baseline_slope:.12,boxes:cells.map(([,x,y,w])=>{const longY=y*5;return quad(x-.12*longY+400,longY+.12*x,w,12,.12);})};
 assert.deepEqual(assembleTabular(rotated)?.lines,table.lines);
});

test('angled receipt columns keep each printed price with its purchase',()=>{
 const slope=.13;
 const record={
  texts:['$7.50','TEST OATS','TEST RICE','$4.25'],
  boxes:[quad(170,44+slope*170,48,12,slope),quad(10,15+slope*10,105,12,slope),quad(10,44+slope*10,105,12,slope),quad(170,15+slope*170,48,12,slope)],
  scores:[.98,.98,.98,.98],
 };
 const result=assembleSpatial(record);
 assert.deepEqual(result.lines,['TEST OATS $4.25','TEST RICE $7.50']);
 assert.deepEqual(result.unmatched,[]);
 assert.deepEqual(result.ambiguous,[]);
 assert.deepEqual(resolveOrphanPrices(record,result).lines,result.lines);
});

test('a mildly overlapping pack size stays with its purchase without joining a nearby department',()=>{
 const row={
  texts:['600060','TEST RICE','10LB','8.75','600061','TEST FLOUR','10.00'],
  boxes:[quad(75,100,90,28),quad(230,100,190,28),quad(407,100,80,28),quad(920,100,60,28),quad(75,143,90,28),quad(230,143,250,28),quad(920,143,60,28)],
  scores:Array(7).fill(.99),
 };
 assert.deepEqual(assembleSpatial(row).lines,['600060 TEST RICE 10LB 8.75','600061 TEST FLOUR 10.00']);
 const heading={
  texts:['35-BAKERY COMMERCIAL','TEST BREAD','(4006038389781','12.00'],
  boxes:[quad(500,100,300,36,-.03),quad(740,128,350,36,-.03),quad(500,137,210,36,-.02),quad(1150,137,60,36,-.02)],
  scores:Array(4).fill(.99),baseline_slope:.035,
 };
 assert.deepEqual(assembleSpatial(heading).lines,['35-BAKERY COMMERCIAL','(4006038389781 TEST BREAD 12.00']);
});

test('an isolated amount cannot be assigned across distant receipt rows',()=>{
 const record={texts:['TEST OATS','$4.25'],boxes:[quad(10,15,100,12),quad(170,80,50,12)],scores:[.98,.98]};
 const result=assembleSpatial(record);
 assert.deepEqual(result.unmatched,[1]);
 assert.deepEqual(result.lines,['TEST OATS','$4.25']);
});

test('a sale notice cannot take a nearby repeated product price',()=>{
 const record={
  texts:['CREAM','CREAM','CREAM','Final Sale','$3.59','$3.59','$3.59'],
  boxes:[quad(10,10,90,12),quad(10,50,90,12),quad(10,90,90,12),quad(10,102,90,12),quad(160,20,50,12),quad(160,60,50,12),quad(160,100,50,12)],
  scores:Array(7).fill(.98),
 };
 const result=assembleSpatial(record);
 assert.equal(result.lines.filter(line=>line==='CREAM $3.59').length,3);
 assert.ok(result.lines.includes('Final Sale'));
 assert.deepEqual(result.unmatched,[]);
});

test('an ambiguous amount cannot be rescued onto a sale notice',()=>{
 const record={texts:['Final Sale','Shopping Bag','$0.35'],boxes:[quad(10,10,90,12),quad(10,60,90,12),quad(160,12,50,12)],scores:[.98,.98,.98]};
 const assembly={lines:[...record.texts],observations:[{anchors:[0],prices:[]},{anchors:[1],prices:[]},{box:2,unassigned:true}],ambiguous:[2]};
 const result=resolveOrphanPrices(record,assembly);
 assert.deepEqual(result.lines,record.texts);
 assert.equal(result.remaining_ambiguous,1);
});

test('a tax marker remains part of a price on an angled receipt',()=>{
 const record={
  texts:['Final Sale','Shopping Bag','$0.35 Tx1'],
  boxes:[quad(10,10,90,12,.13),quad(10,40,90,12,.13),quad(160,40+.13*150,80,12,.13)],
  scores:[.98,.98,.98],
 };
 const result=assembleSpatial(record);
 assert.ok(result.lines.includes('Final Sale'));
 assert.ok(result.lines.includes('Shopping Bag $0.35 Tx1'));
});

test('document baseline and separate unit-price column preserve every literal amount',()=>{
 const texts=['TEST APPLES','TEST PEARS','TEST JUICE','3 X','2.42 (','TEST MILK','TEST BREAD','TEST OATS','1.99 €','4.99 ( 11','3.49 € 11','7.26 6 11','2.00 € 11','1.50 € 11','4.25 € 11'];
 const ys=[10,40,70,88,88,110,140,170,150,10,40,70,110,140,170];
 const boxes=texts.map((t,i)=>{const x=i===4||i===8?115:i>=9?190:i===3?40:10,w=i===4||i===8?55:i>=9?80:110;return quad(x,ys[i]+.02*x,w,12,i>=9?.16:.02)});
 const record={texts,boxes,scores:texts.map(()=>.98),baseline_slope:.02};
 const result=assembleSpatial(record,{threshold:1.2,margin:.05});
 assert.ok(result.price_column>115&&result.price_column<190);
 assert.deepEqual(result.lines.filter(x=>x.startsWith('TEST ')),[
  'TEST APPLES 4.99 ( 11','TEST PEARS 3.49 € 11','TEST JUICE 7.26 6 11','TEST MILK 2.00 € 11','TEST BREAD 1.50 € 11','TEST OATS 4.25 € 11'
 ]);
 assert.ok(result.lines.includes('2.42 ('));
 assert.equal(record.texts[9],'4.99 ( 11');
});

test('digital selfscan boundaries cannot steal product prices across columns',()=>{
 const texts=['Début Selfscan','POMME PINK LADY','2.25','PDT 500G MICRO ON..','2*1,00','2.00','PAPIER TOILETTE','3.50','Fin Selfscan','PROMOTION','2.99'];
 const ys=[10,40,40,70,70,70,100,100,130,160,160];
 const amounts=new Set(['2.25','2.00','3.50','2.99']);
 const boxes=texts.map((value,i)=>quad(amounts.has(value)?200:value==='2*1,00'?110:10,ys[i],amounts.has(value)?45:value==='2*1,00'?60:95,12));
 const assembled=assembleSpatial({texts,boxes,scores:Array(texts.length).fill(.99)});
 assert.deepEqual(assembled.unmatched,[]);
 assert.deepEqual(assembled.ambiguous,[]);
 assert.deepEqual(assembled.lines.slice(0,6),[
  'Début Selfscan','POMME PINK LADY 2.25','PDT 500G MICRO ON.. 2*1,00 2.00','PAPIER TOILETTE 3.50','Fin Selfscan','PROMOTION 2.99'
 ]);
 const rows=parseReceipt(assembled.lines.join('\n'));
 assert.deepEqual(rows.map(row=>[row.name,row.amount,row.packCount]),[
  ['POMME PINK LADY','2.25',1],['PDT MICRO ON','2.00',2],['PAPIER TOILETTE','3.50',1]
 ]);
});

test('tilted Dutch table gives the product its gross amount before the stamp notice',()=>{
 const cells=[
  ['Aant Omschrijv ing',10,0,120],['Prijs',200,0,40],['Bedrag',290,0,50],
  ['2 COURGETTE',10,24,100],['0,72',200,24,40],['1,44 1',290,24,50],
  ['KORTING COURGETTE',10,48,125],['-0,06 1',290,48,50],
  ['SLAGROOM',10,72,100],['1,34',200,72,40],['1,34',290,72,50],
  ['3 zegels',10,96,85],['3 Totaal',10,120,85],['2,72',290,120,50],
 ];
 const slope=-.16;
 const boxes=cells.map(([,x,y,w])=>quad(x,y+slope*x,w,14,slope));
 const report=assembleSpatial({texts:cells.map(cell=>cell[0]),boxes,scores:cells.map(()=>.98),baseline_slope:slope});
 assert.ok(report.lines.includes('SLAGROOM 1,34 1,34'));
 assert.ok(report.lines.includes('3 zegels'));
 assert.deepEqual(parseReceipt(report.lines.join('\n')).map(row=>[row.amount,row.packCount]),[['1.44',2],['1.34',1]]);
});

test('a numeric lookalike in an established VAT column stays with its price',()=>{
 const entries=['B','B','8','B'].flatMap((mark,i)=>[
  ['TEST PRODUCE '+String.fromCharCode(65+i),15,20+i*30,140],[String(i+1)+'.99 '+mark,330,20+i*30,68]
 ]);
 const record={texts:entries.map(a=>a[0]),boxes:entries.map(([,x,y,w])=>quad(x,y,w,16)),scores:entries.map(()=>.98)};
 const z=assembleSpatial(record);
 assert.equal(z.assignments.length,4);
 assert.equal(z.lines[2],'TEST PRODUCE C 3.99 8');
 assert.deepEqual(parseReceipt(z.lines.join('\n')).map(r=>r.amount),['1.99','2.99','3.99','4.99']);
 record.boxes[5]=quad(240,80,68,16);
 assert.ok(!assembleSpatial(record).assignments.some(row=>row.price===5));
});

test('separate quantity confirmation prevents a tilted price from crossing products',()=>{
 const entries=[['12345 RED PEARS',10,5,160],['1.75',280,17,50],['(2)12346 YELLOW PEARS',10,29,170],['2 @ $2.25',10,53,90],['4.50',280,53,50]];
 const record={texts:entries.map(a=>a[0]),boxes:entries.map(([,x,y,w])=>quad(x,y,w,18)),scores:entries.map(()=>.97)};
 const assembly=assembleSpatial(record);
 assert.deepEqual(assembly.lines,['12345 RED PEARS 1.75','(2)12346 YELLOW PEARS','2 @ $2.25 4.50']);
});
