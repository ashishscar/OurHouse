import {positionPages} from './position.mjs';
import {pantryReceipt,auditReceipt} from './parser.mjs';
import {receiptLines,mergeTranscriptions} from './layout.mjs';
import {identifyReceiptItems} from './identity.mjs';
import {reviewedReceiptNames,validateReceiptNameCorrections} from './name-review.mjs';

function reviewNames(original,pages,annotations){
 let hasCorrections=false;
 const alternatePages=pages.map(page=>{
  const corrections=validateReceiptNameCorrections(page.regions,page.nameCorrections);
  if(!corrections.length)return page;
  hasCorrections=true;
  const regions=page.regions.slice();
  for(const [index,name] of corrections)regions[index]=[name,...regions[index].slice(1)];
  return {...page,regions};
 });
 if(!hasCorrections)return original;
 const alternate=positionPages(alternatePages);
 if(!alternate)return original;
 const text=alternate.lines.join('\n');
 const candidate=identifyReceiptItems(pantryReceipt(text,alternate.priceReadings),annotations,text);
 return reviewedReceiptNames(original,candidate);
}
export function documentFrom(pages,source,{ai=false,elapsedMs=0}={}){
 if(pages.some(page=>page.unread)){
  const missingSections=[],groups=[];let current=[];
  for(const [index,page] of pages.entries()){
   if(page.unread){missingSections.push(index+1);current=[];continue;}
   if(!current.length)groups.push(current);
   current.push(page);
  }
  if(!groups.length)throw Error('No receipt section could be read. Try another photo.');
  // A missing strip breaks label/price continuity. Parse either side separately.
  const documents=groups.map(group=>documentFrom(group,source,{ai,elapsedMs}));
  const lines=documents.flatMap(doc=>doc.ocr.lines),text=lines.map(line=>line.text).join('\n');
  const items=documents.flatMap(doc=>doc.items).slice(0,500),audit=auditReceipt(text,items);
  const sections=pages.map(page=>({section:page.section,lines:page.lines||[],labels:page.labels||[],...(page.unread?{unread:true}:{})}));
  const engines=new Set(documents.map(doc=>doc.engine));
  const warning='Could not read '+(missingSections.length===1?'section ':'sections ')+missingSections.join(', ')+' of '+pages.length+'. Compare the photo and add any missing purchases before importing.';
  const warnings=[...new Set([warning,...audit.warnings,...documents.flatMap(doc=>doc.warnings)])];
  return {...documents[0],engine:engines.size===1?documents[0].engine:'mixed-receipt-readers',sections:pages.length,missingSections,ocr:{text,lines,sections},items,audit,warnings};
 }
 const positioned=ai&&pages.length&&pages.every(page=>Array.isArray(page.regions));
 const aligned=positioned?positionPages(pages):null;
 const merged=aligned||(ai?mergeTranscriptions(pages):null),lines=ai?merged.lines.map(text=>({text,confidence:null,bbox:null})):receiptLines(pages),text=lines.map(line=>line.text).join('\n');
 const annotations=ai?pages.flatMap(page=>(page.labels||[]).map(label=>({...label,source:page.lines?.[label.line]})).filter(label=>typeof label.source==='string')):[];
 const original=identifyReceiptItems(pantryReceipt(text,aligned?.priceReadings),annotations,text);
 const items=aligned?reviewNames(original,pages,annotations):original,audit=auditReceipt(text,items);
 return {schema:'ourhouse.receipt.v1',engine:ai?(pages.every(page=>page.native)?'on-device':pages.some(page=>page.native)?'mixed-receipt-readers':'cloudflare-receipt-ai'):'on-device',source,sections:pages.length,elapsedMs,ocr:{text,lines,sections:pages.map(page=>({section:page.section,lines:page.lines||receiptLines([page]).map(l=>l.text),labels:page.labels||[]}))},items,audit,warnings:[...audit.warnings,...(aligned?.uncertain?['Some amounts could not be matched to products. Check the photo before importing.']:positioned&&!aligned?['Receipt too large for full alignment. Check section boundaries.']:merged?.conflicts?['Overlapping sections disagree on an amount or quantity. The first read was kept; compare the flagged receipt with the photo.']:merged?.uncertain?['Section overlaps could not all be matched. Check repeated or missing products.']:[]),...(lines.some(line=>line.confidence!==null&&line.confidence<60)?['Some text is uncertain. Compare it with the photo.']:[]),...(items.length>=500?['The 500-product review limit was reached. Scan the remaining receipt separately.']:[])]};
}
