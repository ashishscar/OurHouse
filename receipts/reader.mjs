// Re-score a single uncertain character while decoding the OCR text.
// The product lexicon supplies context, never an entire replacement line.
// If two readings are plausible, keep the model's first choice.
const words=new Set((
 'APPLE APPLES BANANA BANANAS ORANGES BLUEBERRIES MANGO LEMON LIME LYCHEE PINEAPPLE PEACH PEARS PLUMS GRAPES STRAWBERRY FRUIT BERRIES '+
 'CUCUMBER CUCUMBERS GREEN RED YELLOW BROWN PEPPER PEPPERS TOMATO TOMATOES ROMA ROMAINE ONION ONIONS CARROT CARROTS BROCCOLI CAULIFLOWER POTATO POTATOES AVOCADO AVOCADOS CELERY SPINACH LETTUCE MUSHROOMS GARLIC GINGER OLIVES OLIVE CILANTRO JUMBO FRESH ORGANIC FROZEN '+
 'SEEDS SESAME ALMOND ALMONDS CASHEW CASHEWS WALNUT WALNUTS PEANUT PEANUTS LENTILS SPLIT TOOR CHANA MOONG CANOLA BASMATI RICE FLOUR SUGAR GROUND MASALA CHILLI CHUTNEY CINNAMON CORIANDER TURMERIC SAFFRON '+
 'MILK PANEER CHEESE CREAM WHIPPING BUTTER YOGURT YOGHURT SOUR MOZZARELLA RICOTTA CHEDDAR MARGARINE DAIRY SKIM HOMOGENIZED '+
 'BREAD ROLLS WHEAT WHITE TORTILLA TORTILLAS PASTA SAUCE KETCHUP MUSTARD BEANS CHOCOLATE CHIPS CRACKERS COOKIES BISCUITS CHOCO GRANOLA CEREAL HONEY COFFEE WATER JUICE SPARKLING SODA VANILLA COCONUT '+
 'CLEANER CLEANING LAUNDRY BATHROOM TISSUES SOAP TOOTHPASTE DETERGENT PAPER TOWELS DISHES SHAMPOO CONDITIONER SPONGE TISSUE WIPES BLEACH '+
 'BEURRE FARINE POMME POMMES POMMES DE TERRE BANANE BANANES POIRE POIRES CAROTTE CAROTTES COURGETTE COURGETTES TOMATE TOMATES TOMATEN OEUFS LAIT LAITUE LAITS LIQUIDE HUILE PAIN PAINS PALMIER PALMIERS GOURMAND SOCIETE CONFITURE CHICHE CHICHES CHOCOLAT NOIR NOIRE NOIRES BLANC BLANCHE COMPLET COMPLETE CEREALES FROMAGE FROMAGES CHORIZO YAOURT YAOURTS FRAIS FRAICHE SOUPE BOISSON BOISSONS NOIX NOISETTE NOISETTES SUCRE CASSIS BOCAL SPRITS TOMATES LEGUMES CROISSANT BAGUETTE BROCOLI BIO BIOLOGIQUE BISCUIT CITRON PATES CREME CACAO '+
 'APFEL BANANEN ERDBEEREN KARTOFFELN PAPRIKA BROKKOLI GURKE BIRNE SPINAT ZWIEBELN NUSS NÜSSE HONIG OLIVEN OLIVENÖL MILCH KÄSE JOGHURT SCHOKOLADE NOUGAT EIER MEHL ZUCKER BROT BRÖTCHEN WEISS SCHWARZ ZIMTSCHNECKE SALAMI SCHINKEN WURST '+
 'BIOLOGISCHE BIOLOGISCH BROOD KAAS KAASBROODJE MELK ROOM BOTER HAVER SAP APPELS UIEN BIER SAUS WORST NOTEN GROENTE '+
 'OLIO FARINA PANE LATTE FORMAGGIO POMODORI POMODORO FRUTTA VERDURA PATATE PEPERONI BISCOTTI CACAO INTERO FRESCO MISTO'
).split(' '));
const pairs=['0O','1I','8B','RM','MN','RV','TU','TI','IL','IF','DO','DQ','CP','CG','QO','UV','EF','FB','VY','HN','FP','LT','BR','DG','FR','CE','AO','VW','HK','KR'];
const plausible=new Set(pairs.flatMap(pair=>[pair,pair[1]+pair[0]]));
export function decodeLabel(text,votes){
 if(!votes?.length||!/\p{L}{2}/u.test(text))return text;
 const positions=new Map(votes.map(([index,score,alternates])=>[index,{score,alternates}]));
 return text.replace(/[\p{L}\p{N}]+/gu,(word,offset)=>{
  if(word.length<3||word.length>22||!/^[\p{L}018]+$/u.test(word)||/\d{2}/.test(word))return word;
  const source=word.toUpperCase();
  if(words.has(source)||source.length!==word.length)return word;
  const readings=new Set();
  for(let i=0;i<word.length;i++){
   const vote=positions.get(offset+i);
   if(!vote)continue;
   const digit=/\d/.test(source[i]);
   if((!digit&&source.length<5)||vote.score>(digit ? .987 : .953))continue;
   for(const [letter,p] of vote.alternates){
    if(p<(digit ? .012 : .04)||!plausible.has(source[i]+letter.toUpperCase()))continue;
    const guess=source.slice(0,i)+letter.toUpperCase()+source.slice(i+1);
    if(!words.has(guess))continue;
    const corrected=source===word||i===0&&/^\p{Lu}/u.test(word[0])?letter.toUpperCase():letter.toLowerCase();
    readings.add(word.slice(0,i)+corrected+word.slice(i+1));
   }
  }
  return readings.size===1?[...readings][0]:word;
 });
}

// Only probe a damaged unit if the original token or another word on the
// same section supplies evidence for it. Never probe a price in isolation.
function packCandidate(text,votes,hasGrams,hasPrice){
 const badGram=text.match(/^(?:\d\s*)?\*\s*(\d{2}0)[38](?=\s+\p{L}{2})|(?<=\p{L}[.,])(\d{2}0)[38]$/u);
 if(badGram&&hasGrams){
  const index=badGram.index+badGram[0].length-1;
  if(votes?.some(([i,,alts])=>i===index&&alts.some(([c,p])=>c==='G'&&p>=.02))){
   const value=text.slice(0,index)+'G'+text.slice(index+1);
   return {value,match:other=>other.replace(/\s/g,'')===value.replace(/\s/g,''),views:'full'};
  }
 }
 const smudged=text.match(/\p{L}{3}.*\s(B[0-9O]\dG)$/u);
 if(smudged){
  const size=smudged[1].replace('B','8').replace('O','0');
  return {value:text.slice(0,-size.length)+size,match:other=>other.trim().split(/\s+/).at(-1).toUpperCase()===size,views:'short'};
 }
 if(/\p{L}{3,}\s0[,.]\d{2}$/u.test(text)&&!/(?:[$€£@%]|\b(?:total|prix|tax|eur|usd|cad)\b)/i.test(text)&&hasPrice()){
  const size=text.slice(-4).replace(',','.')+'l';
  return {value:text+'l',match:other=>other.toLowerCase().replace(/,/g,'.').endsWith(' '+size),views:'long'};
 }
}

function productWordCandidate(text){
 // A single 0 inside an otherwise spelled-out grocery word is a common
 // thermal-print ambiguity. Keep brands and codes unless the line contains
 // another known product word and new image reads confirm the repair.
 const tokens=[...text.matchAll(/[\p{L}\p{N}]+/gu)];
 const anchors=tokens.filter(token=>token[0].length>=4&&words.has(token[0].toUpperCase()));
 if(!anchors.length)return;
 const candidates=tokens.filter(([word])=>/^\p{L}{2,}0\p{L}+$/u.test(word)&&
  word.length>=6&&words.has(word.toUpperCase().replace('0','O')));
 if(candidates.length!==1)return;
 const [token]=candidates,[word]=token;
 const zero=word.indexOf('0'),letter=/^\p{Ll}$/u.test(word[zero-1])?'o':'O';
 const start=token.index,end=start+word.length;
 const repaired=word.replace('0',letter);
 const value=text.slice(0,start)+repaired+text.slice(end);
 const compact=s=>s.trim().replace(/\s+/gu,' ').toUpperCase();
 return {value,match:other=>compact(other)===compact(value),views:'word'};
}

// Reuse the detector's quadrilateral. A fractional offset follows the
// baseline even when the last few characters are tilted or foreshortened.
function subregion(q,image,left,right,height){
 const point=(u,v)=>q[0].map((_,k)=>{
  const top=q[0][k]*(1-u)+q[1][k]*u,bottom=q[3][k]*(1-u)+q[2][k]*u;
  return Math.max(0,Math.min((k?image.height:image.width)-1,top*(1-v)+bottom*v));
 });
 const a=(1-height)/2,b=1-a;
 return [point(left,a),point(right,a),point(right,b),point(left,b)];
}
const views={
 full:[[0,1,.88],[0,1,.94],[-.0125,1.0125,.94],[-.01,1.01,.9],[-.005,1.005,1.22]],
 short:[[5,.95,.93],[5,1.4,1.05],[6,.25,1],[6,1.4,1.05]],
 long:[[10,.95,.93],[10,2.3,.9],[13,.95,.93],[13,2.3,.9],[18,1.4,1.05]],
 word:[[0,1,.90],[0,1,1.08],[-.016,1.016,1.02],[.007,.993,1.15]]
};
function hasSeparatePrice(record,i){
 const [,right,bottom]=record.boxes[i];
 const height=bottom[1]-right[1];
 if(height<=0)return false;
 return record.texts.some((t,j)=>{
  const [left,,,base]=record.boxes[j];
  return left[0]>right[0]&&Math.abs(left[1]+base[1]-right[1]-bottom[1])<=height&&
   /^\d+[.,]\d\d(?:\s+[a-z])?$/i.test(t);
 });
}
function stretch(q,image,w,h){
 const mid=[0,1].map(axis=>q.reduce((s,p)=>s+p[axis],0)/4);
 return q.map(([x,y])=>[
  Math.min(image.width-1,Math.max(0,mid[0]+(x-mid[0])*w)),
  Math.min(image.height-1,Math.max(0,mid[1]+(y-mid[1])*h))
 ]);
}
export async function readProductText(image,record,keep,recognize){
 const boxes=[],byBox=new Map(),probes=[];
 const wordProbes=[];
 const ambiguous=record.texts.filter(t=>/^(?:\d\s*)?\*\s*\d{2}0[38]\s+\p{L}{2}/u.test(t));
 const hasGrams=record.texts.some(t=>/\d{2,4}g\b/i.test(t))||new Set(ambiguous).size>1;
 for(const [i,text] of record.texts.entries()){
  const votes=record.vote?.[i];
  record.texts[i]=decodeLabel(text,votes);
  const spec=packCandidate(text,votes,hasGrams,()=>hasSeparatePrice(record,i));
  if(!spec){
   const wordSpec=productWordCandidate(record.texts[i]);
   if(wordSpec)wordProbes.push([i,wordSpec]);
   continue;
  }
  addProbes(i,spec);
 }
 // Unit checks get priority within the existing per-section crop budget.
 for(const [i,spec] of wordProbes)addProbes(i,spec);
 function addProbes(i,spec){
  if(boxes.length+views[spec.views].length>20)return;
  const text=record.texts[i];
  const p={i,spec,hits:0,high:0};
  probes.push(p);
  for(const [a,b,h] of views[spec.views]){
   const full=spec.views==='full'||spec.views==='word';
   const q=full?stretch(record.boxes[i],image,b-a,h):
    subregion(record.boxes[i],image,Math.max(0,1-a/(text.length+1)),1+b/(text.length+1),h);
   if(keep(q)){boxes.push(q);byBox.set(q,p);}
  }
 }
 if(!boxes.length)return;
 const other=await recognize(image,boxes);
 for(const [j,q] of other.boxes.entries()){
  const probe=byBox.get(q);
  if(!probe||!probe.spec.match(other.texts[j])||!(other.scores[j]>=.93))continue;
  byBox.delete(q);
  probe.hits++;
  if(other.scores[j]>=.95)probe.high++;
 }
 for(const {hits,high,i,spec} of probes){
  if(hits<(spec.views==='full'||spec.views==='word'?2:3)||!high)continue;
  record.texts[i]=decodeLabel(spec.value,record.vote?.[i]);
 }
}
