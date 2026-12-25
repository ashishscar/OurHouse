// Suggestions never replace source evidence, quantities or prices. Unknown
// identities keep the printed label; a section remains editable before import.
import {isDutchReceiptHeading} from './metadata.mjs';
const aliases={homo:'homogenized',whol:'whole',wht:'white',sourcrm:'sour cream',bodywash:'body wash',evoo:'extra virgin olive oil',veg:'vegetable',veggie:'vegetable',vegoil:'vegetable oil',tomatos:'tomato',cocacola:'cola',choc:'chocolate',sgrredu:'sugar reduced',slt:'salt',sdls:'seedless',pul:'pulp',org:'organic',blk:'black',chilli:'chili',chillies:'chili',chilis:'chili',cashews:'cashew',tomatoes:'tomato',bananas:'banana',apples:'apple',peppers:'pepper',olives:'olive',flaxseed:'flax seed',chhas:'chaas',chat:'chaat',seffrong:'saffron',corriender:'coriander',kcp:'ketchup',fr:'french',chs:'cheese',rch:'ranch',ssme:'sesame',bn:'bun',swt:'sweet',niblets:'niblets',wtr:'water',tiss:'tissue',jmbo:'jumbo',reusebag:'reuse bag',mnstr:'monster','0nions':'onions','0range':'orange'};
Object.assign(aliases,{artchk:'artichoke',kmbch:'kombucha',hbscus:'hibiscus',gngr:'ginger',lmn:'lemon'});
// Public retailer records are an optional, exact-SKU fallback for opaque till
// labels. An entry needs the retailer header and printed product words too;
// numbers alone are not proof of a product identity. No receipt is sent out.
const verifiedCatalog={walmart:{
 '056000010660':{terms:['CRUSH','ZERO'],name:'Crush Zero Orange',section:'kitchen',source:'https://www.walmart.ca/browse/household-supplies-pantry/drinks/6000195358079-21076'},
 '059631882930':{terms:['LYSOL','BATH','P'],name:'Bathroom cleaner',section:'household',source:'https://www.lysol.ca/our-products/bathroom-cleaners/lysol-bathroom-cleaner-spray-power/'},
},costco:{
 '25771':{terms:['MINI','CUKES'],name:'Mini cucumbers',section:'kitchen',source:'https://www.costco.ca/p/-/mini-cucumbers-907-g/100544094'},
 '1474938':{terms:['COLGATE','PR'],name:'Pro-Relief toothpaste',section:'household',source:'https://www.costco.ca/p/-/colgate-sensitive-pro-relief-repair-and-prevent-toothpaste-4-x-120-ml/100716429'},
 '1346909':{terms:['KS','ORG','2%'],name:'Organic milk 2%',section:'kitchen',source:'https://www.costco.ca/p/-/kirkland-signature-organic-2-milk-4-l/100677467'},
 '435259':{terms:['2%','FINE','FILT'],name:'Fine-filtered milk 2%',section:'kitchen',source:'https://www.costco.ca/p/-/natrel-fine-filtered-2-milk-4-l/100553304'},
 '295619':{terms:['KS','BAGS','60'],name:'Multi-purpose bags',section:'household',source:'https://www.costco.ca/p/-/kirkland-signature-quad-tie-clear-multi-purpose-bags-60-pack/100417352'},
 '1944033':{terms:['CHAMP','SHORT'],name:'Shorts',section:'household',source:'https://github.com/Endle/beanbeaver-core/blob/463f2979f2269aa3c980d510f5451b54fcc447d5/crates/receipt-core/tests/receipts_e2e/costco_20260301_redact.expected.json'},
 '2919781':{terms:['ZOA'],name:'Energy drink',section:'kitchen',source:'https://sameday.costco.ca/store/costco-canada/products/109468979-zoa-energy-drink-variety-pack-355-ml'},
 '2908438':{terms:['BIOSTEEL'],name:'Sports drink',section:'kitchen',source:'https://sameday.costco.ca/store/costco-canada/products/109351028-biosteel-hydration-drink-variety-pack-473-ml'},
 '161552':{terms:['QUE','PASA'],name:'Tortilla chips',section:'kitchen',source:'https://www.costco.ca/p/-/kirkland-signature-organic-que-pasa-tortilla-chips-908-g/100541978'},
 '1081570':{terms:['CHEESE','SA'],name:'Nacho cheese sauce',section:'kitchen',source:'https://www.costco.ca/p/-/muy-fresco-nacho-cheese-sauce-3-kg/100498751'},
 '1974989':{terms:['EVRST','12X600'],name:'White towel rolls',section:'household',source:'https://www.costco.ca/p/-/everest-pro-signature-white-towel-roll-197-cm-x-18288-m/4000393138'},
 '2633624':{terms:['CHARMIN','ULTR'],name:'Toilet paper',section:'household',source:'https://www.costco.ca/p/-/charmin-ultra-soft-toilet-paper-jumbo-rolls-30-200-sheets/4000399694'},
 '3458556':{terms:['TIDE','COLDWTR'],name:'Coldwater laundry detergent',section:'household',source:'https://www.costco.ca/p/-/tide-ultra-coldwater-clean-liquid-laundry-detergent-124-loads/4000363006'},
 '1957847':{terms:['BOUNCE'],strictLabel:true,name:'Dryer sheets',section:'household',source:'https://www.costco.ca/p/-/bounce-select-a-size-dryer-sheets-400-count/4000422092'},
 '1370764':{terms:['DEMP','TEX','WHT'],name:'White Texas toast',section:'kitchen',source:'https://www.costcobusinesscentre.ca/p/-/dempsters-tranches-de-pain-blanc-3-675-g/100363782'},
 '232952':{terms:['COKE','ZERO'],name:'Coke Zero',section:'kitchen',source:'https://www.costco.ca/p/-/coca-cola-zero-355-ml-32-pack/100548619'},
 '1041477':{terms:['PINEAP','JUICE'],name:'Pineapple juice',section:'kitchen',source:'https://www.costco.ca/p/-/freshn-pure-pineapple-burst-juice-blend-6-1-l/100461737'},
 '1792990':{terms:['KS','PAD','JLA'],name:'Absorbent pads',section:'household',source:'https://www.costco.ca/p/-/kirkland-signature-absorbent-multipurpose-pads-100-count/4000281816'},
 '305882':{terms:['KS','IBU','400M'],name:'Ibuprofen',section:'household',source:'https://cocoeast.ca/costco-east-pharmacy-vitamin-super-post-oct-25th-2023-ontario-atlantic-canada/305882kirkland-signature-ibuprofen-400mg-es-300-tablets15-99-4/'},
 '399':{terms:['DOORDASH2X50'],name:'DoorDash gift cards',section:'',source:'https://www.costco.ca/p/-/doordash-2-x-50-e-gift-cards/4000311449'},
 '401150':{terms:['NANO'],name:'Drinkable yogurt',section:'kitchen',source:'https://www.costco.ca/p/-/igo-assorted-15-nano-drinkable-yogurt-24-x-93-ml/100552352?langId=-24'}
},lcbo:{
 '00001123':{terms:['BABY','DUCK'],name:'Baby Duck',section:'exclude',source:'https://www.lcbo.com/en/andr-rs-baby-duck-91'}
}};
const words=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/(?<=\p{L})['’](?=s\b)/gu,'').replace(/(\d+(?:[.,]\d+)?)\s*["″]/g,'$1 inch').replace(/(\d+(?:[.,]\d+)?)\s*%/g,(_,n)=>n.replace(/[.,]/,'decimal')+'percent').replace(/[^\p{L}\p{N}]+/gu,' ').trim().split(/\s+/).filter(Boolean).flatMap(w=>(aliases[w]||w).split(' '));
const protectedWords=new Set('whole split ground sliced chopped diced skim skimmed homogenized unsalted salted salt seedless pulp no sugar reduced chocolate sweet spicy plain original black green red brown white raw organic frozen fine mini nylon ratlami surti surati bhavnagari mexican punjabi kewra rose basmati toor moong chilka khichadi paneer tikka masala sour condensed whipping french ranch jalapeno farali upavas'.split(' '));
protectedWords.add('eggplant');
// A supported subset is not enough if it drops the product itself or a visible
// flavour. Keep these identity words while allowing brand/pack words to go.
for(const word of 'rice flour atta dal lentil bean pea cashew peanut almond milk cream yogurt yoghurt dahi cheese butter ghee bread wheat bun pav tortilla ketchup sauce dressing chutney pickle achar papad sev gathiya chevdo bhakharwadi bhakarwadi khari makhania burger biscuit cracker boondi mathia jaggery sugar salt oil tea coffee water juice soda cola spice essence tomato potato ginger chili cumin turmeric cilantro coriander mint lettuce romaine spinach broccoli cucumber carrot pumpkin gourd okra corn banana apple grape clementine avocado papaya mango flax sesame saffron granola soap shampoo conditioner toothpaste toothbrush detergent cleaner tissue napkin towel paper bag lighter plier tool foil bleach sanitizer sponge broom mop laundry body hand wash coconut thai onion orange chicken drink jumbo bouill legum legumes tomacouli pois haricots thon persil thym estragon origan fromage huile pates riz pesto lasag oeuf coquillette veget vegeta vegetales taboule poule soja escalope veloute'.split(' '))protectedWords.add(word);
for(const word of 'uova pane peperoni broccoli tortelli zucca polenta clementine kiwi datteri avena patatine pancake nocciole frutta frutia porcino bauletto cereali piselli carotine sesamo'.split(' '))protectedWords.add(word);
const household=/\b(?:backpacks?|body\s*wash|hand\s*(?:wash|soap)|soap|shampoo|conditioner|toothpaste|toothbrush|toilet\s*(?:paper|roll)|bath\s*tissue|paper\s*towels?|tissues?|mouchoirs?|napkins?|detergent|dish\s*(?:soap|liquid)|dishwasher|cleaner|cleaning|windex|swiffer|lys[o0]l|dryer\s*sheets?|fabric\s*softener|laundry|tide\s+coldwtr|downy\s+beads|colgate\s+tp|ibuprofen|ibu\s*\d{3,4}m|trash\s*bags?|garbage\s*bags?|plastic\s*bags?|shopping\s*bags?|carry\s+bags?|reuse\s*bags?|lighter|pliers?|tools?|foil|cling\s*wrap|parchment|bleach|sanitizer|sponge|broom|mop|cintres?|vaissel\w*|dent\.?\s*[a-z]?\s*\/\s*tartre|piles?\s+(?:spe\s+)?cr\d{4})\b/i;
const food=/\b(?:eggs?|milk|cream|yogurt|yoghurt|yog\s+drinks?|ayran|dahi|paneer|cheese|butter|ghee|rice|flour|atta|dal|lentils?|beans?|peas?|cashews?|peanuts?|almonds?|nuts?|oil|sugar|jaggery|salt|pepper|peppers|tomatoes|tomato|potatoes|potato|banana|bananas|apple|apples|grapes?|cherr(?:y|ies)|clementines?|avocados?|papaya|ginger|chill?i|cumin|turmeric|cilantro|coriander|mint|romaine|lettuce|spinach|broccoli|cucumber|carrot|pumpkin|ash\s*gourd|okra|bhindi|corn|bread|buns?|pav|tortilla|khakh?ra|khakhara|gathiya|gathiya|sev|chevdo|mixture|bhakharwadi|bhakarwadi|khari|makhania|burgers?|biscuits?|crackers?|papad|puri|pickles?|achar|chutney|sauce|ketchup|dressing|tea|coffee|waters?|juice|soda|cola|vinegar|spices?|seasoning|masala|essence|moraiyo|mukhwas|boondi|mathia|snacks?|chips?|olives?|tofu|oats?|barley|quinoa|mango|flax|sesame|saffron|crunchem|chicken|onions?|soft\s+drinks?|limeade|m\s*&\s*ms\b|sprite|coconut|monster\s+(?:ultra|vrty)|wasabi|mustard|noodles?|soya|legumes?|v[ée]g[ée]tales?|yaourts?|fromages?|riz|p[aâ]tes|persil|thym|estragon|origan|huile)\b/i;
const frenchFood=/\b(?:pain\s+de\s+mie|espres(?:so)?|cafe|confitures?|mais|raisins?|tomates?|laitues?|potimarrons?|basma(?:ti|i)|torsades|skyr|moutarde|myrtilles?|[od]eufs|choco(?:lat)?|soja|boisson|broye\s+du\s+poit\w*|wasa\s+fibres|pizza|mues\w*|dattes?|framboises?|pousses?|beur[rm]e|avocats?|granola)\b/i;
const frenchStaples=/\b(?:jus\s+[a-z]+|marrons?|chx\s+de\s+bruxell[a-z]*|asperges?|(?:huile|hle)\s+oliv[a-z]*)\b/i;
// Product nouns remain useful when a digital till truncates the rest of the
// name. These are section hints only; they never complete a printed label.
const frenchPantryTypes=/\b(?:pommes?|poivrons?|courgettes?|pdt|poireaux?|carottes?|baguettes?|gnocchis?|pain|lait|crem(?:e)?\s+(?:epaiss\w*|uht\b)|nectar|p[eé]tales?|bugles|bisc(?:uits?)?|nouilles|pesto|pulco|radiatori|penne|farfalle|cornichons?|eau\s+min[eé]r|skyr|nature\s+valley\s+bar)\b/i;
// Auchan lists chicken cat croquettes in its animal-care catalog.
// https://www.auchan.fr/auchan-croquettes-au-poulet-frais-sans-cereales-pour-chat-sterilise/pr-C1875240
const frenchHousehold=/\bpapier\s+toile(?:tte)?\b|\bauchan\s+croq\s+plt\s+ch\b/i;
// Auchan lists lardons as pork; a truncated meat flavour is also unsuitable
// for the app's strictly vegetarian Pantry.
// https://www.auchan.fr/auchan-lardons-fumes/pr-C1846577
const frenchNonveg=/\blardons?\b|\bboeu(?:f)?(?=\b|\.)/i;
// Lindt identifies Excellence Noir Framboise as chocolate; French till labels
// shorten it to EXCEL.NOIR FRAMBOI. Keep the printed name, classify the type.
// https://www.lindt.fr/excellence-noir-framboise-intense
const verifiedFrenchChocolate=/\bEXCEL(?:LENCE)?[.\s]+NOIR[.\s]+FRAMBOI\w*/i;
// These terms identify a product type even when a thermal glyph is read as 0
// or 1. The exact Kerrygold salted label is a food product in the maker's
// catalog; retain its printed name because the receipt gives no pack details.
// https://www.kerrygold.de/produkte/gesalzene-butter-aus-irischer-weidemilch/
// Product words in German, including common compound endings and OCR's oe/ae
// transliterations. These suggest a section; they never repair the transcript.
const germanFood=/\b(?:[o0]liven[oö0]l|hon[i1l]g|hummus|m[oö]hren|apfel|ananas|z[i1]mtschnecke|haferflocken|apfelsaft|kerrygold\s+gesalzen|sonn\w*blum\w*n(?:oel|öl)|erda?e?pfel|kartoffel\w*|naturjogh\w*|joghurt\w*|bananen?|(?:[a-z]{1,2})?knoblauch|jalapenos?|silberz[wvu]iebeln|maisk(?:oelbchen|ölbchen)|ge(?:w|v)u?erz\w*|(?:frisch|fri[.]|voll|homo)?milch|butter(?:mild|sauer|gesalzen|ungesalzen)\w*|\w+brot|marmelade|zucker|mehl|reis)\b/i;
const germanGroceries=/\b(?:[nm]ougat[-\s]*creme|schoko(?:lade|liebe|creme)\w*|k[uü]e?mm?el|kr[aä]eutertee\w*|\w*broe?tchen|feldsalat|paprika|zucchini|gurken?|champignons?|kopfsalat|\w*radieschen|pastinaken(?:\d+g)?|[wv]eisskraut|karotten|moehren)\b/i;
// Netto identifies Lyoner as a sausage, including in 125 g packs.
// https://www.netto-online.de/lutz-lyoner-125-g-10er-pack/p-2724903000
const germanMeat=/\b(?:hackfleisch|rindfleisch|schweinefleisch|gefl[uü]gel|wurst|speck|\w*lyoner\w*)\b/i;
// The maker lists gelatin in this exact product. The till label alone cannot
// reveal that ingredient, so keep this verified product out of vegetarian stock.
// https://www.haribo.com/de-de/produkte/maoam/kracher
const verifiedGelatinProduct=/\b(?:haribo\s+)?maoam\s+kracher\b/i;
const italianFood=/\b(?:uova|pane|panettone|peperoni|broccoli|tortelli|zucca|polenta|clementine|kiwi|datteri|avena|patatine|pancake|nocciole|marroni|asparagi|olive|yog\w*|succo|infus[oi]|sesamo|arachidi|cacahuetes|frut[ti]a|porcino|bauletto|cereali|piselli|carotine)\b/i;
// Keep local-language product words in the label. Avoid inferring food
// from a retailer or the price when there is no readable product type.
const pantryStaples=/\b(?:farines?|jabuk[ae]|krušk[ae]|grožđe|krumpir|rajčic[ae]|krastavac|salata|rukola|rikula|mrkva|grah|riža|papar|bademi?|napitak|sok|maslac|kruh|brašno|mlijeko|jogurt|[šs]e[ćc]er)\b/iu;
const groundedFoodTypes=/\b(?:artichokes?|blueberr(?:y|ies)|cinnamon|kombucha|hibiscus|watermelons?|wmelon|mini cuc|sipw stwbrry|phila soft plain)\b/i;
const dutchFood=/\b(?:trostomaten|bleekselderij|winterpeen|mandarijnen|bananen|sinaasappel\s*sap|bieslook|tomatenblokjes|kruidnoten|linzen|kwark|slagroom|(?:quiche|taart|croissant)deeg|tante\s+fanny\s+deeg)\b/i;
// The retailer catalog establishes the product type, not a pack size.
// https://www.hoogvliet.com/product/stoney-creek-doos-shiraz
const dutchWine=/\b(?:stoney\s+creek\s+shiraz|rode\s+wijn|witte\s+wijn)\b/i;
const dutchRennetReview=/\b(?:kaasbro[od]{2}j[e8]s?|geitenkaas|parmigiano)\b/i;
const nonVegetarianTypes=/(?:^|\s)(?:šunka|[šs]unkom|salama|piletina|svinjetina|govedina|jaja|jaje)(?:\s|$)/iu;
const excludedEggs=/\b(?:eggs?|eggnog|[o0]eufs?|eier)\b/i;
const fishTypes=/\b(?:salmon|tuna|trout|mackerel|sardines?|anchov(?:y|ies)|haddock|tilapia)\b/i;
export function receiptSection(label){
 // OCR can confuse O with zero inside a word. Use a classification-only copy;
 // the item's printed name, amount and quantity retain their source evidence.
 const literal=String(label||'');
 // Prefer a specific cleaning or personal-care product over a broad food
 // department. Do not use the size, aisle or price to infer its identity.
 // https://www.e.leclerc/fp/batonnets-coton-recharge-x-160-inell-3564706588936
 // https://www.auchan.fr/auchan-gomme-nettoyante-magique/pr-C1853134
 const plain=literal.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 // Classify a broken product word only if a second word supports its type.
 // Keep the printed fragment in review, including any uncertain letters.
 if(!household.test(plain)&&/\b(?:botte aspe[rli]\w*|cho(?:co)? c[o0]{2}k\w*)\b/.test(plain))return 'kitchen';
 if(/\b(?:gommes? nettoyantes?|batonnets? (?:coton )?recharg\w* inell|deo(?:dorant)? \w+ spray|sac kraft|dent caries)\b/.test(plain))return 'household';
 // Require a distinctive product family or explicit food words.
 // https://bosto.be/producten/mediterraneo-risotto-paella-rice/
 // https://www.nestle-cereals.com/it/cereali/fitness/original
 // https://www.pompadour.it/it/infusi-alla-frutta/cannella/pr-1380
 if(!household.test(plain)&&/\b(?:b[o0]sto medit\w+|nestle\s*fitness classic\w*|pompad\w* inf\w* garofano\w*|hauser carre prot\w*|nocc\w* sgu\w* tost\w*|tro[t1i]{2}inette sans alc\w*)\b/.test(plain))return 'kitchen';
 // https://www.e.leclerc/fp/dosettes-de-cafe-souples-corse-x-36-250-g-plantation-3564700702215
 if(!household.test(plain)&&/\b(?:plantation doset\w* corse|fromages?|tomateallongee|spaghetti|rigatoni|coquillet\w* ble|panini|coulis de mangue|wraps? x\d+|harry s 100 mie|excel noi[rk] framboi\w*)\b/.test(plain))return 'kitchen';
 if(/^\s*(?:whol[e]?|multigrain)\s+wheat\s+rolls?\s*$/i.test(literal))return 'kitchen';
 // A damaged till prefix is not food evidence by itself. Require a
 // recognizable flavour on an otherwise ambiguous beverage line.
 if(/^\s*(?:s[i1j]pw\s+)?(?:lychees?|str?wbr+ry|strawberr(?:y|ies))\s*$/i.test(literal))return 'kitchen';
 // https://www.lays.nl/producten/lays-gourmet-original
 if(/^\s*lay['’]?s\s+gourmet(?:\s+original)?\s*$/i.test(literal))return 'kitchen';
 // Distinctive product families in retailer listings. A generic word like
 // "pure" or "carb" alone cannot establish a destination.
 // https://www.auchan.fr/tranquille-la-carbonite-litiere-minerale-pour-chat/pr-C1748635
 if(/^\s*tranquille\s+(?:la\s+)?carb(?:onite)?[. ]*$/i.test(literal))return 'household';
 // https://www.supermarktcheck.de/netto-marken-discount/sortiment/backwaren/?page=19&sort=default
 if(/^\s*kornm(?:ue|ü)hle\s+das\s*pure(?:\s+haferbrot)?(?:\s*\d+\s*g)?\s*$/i.test(literal))return 'kitchen';
 label=literal.replace(/(?<=\p{L})0|0(?=\p{L})/gu,'O');
 const expanded=words(label).join(' '),folded=expanded.normalize('NFD').replace(/\p{M}/gu,'');return household.test(label)||household.test(expanded)||frenchHousehold.test(label)||/\bTAB\.?L[-\s]?VAISS|\bESSUIE[-\s]?TOUT\b|\bDEMAK\s*UP\s+DISQ\b|\bLITI[EÈ]RE\b|\b(?:CAT|DOG|PET)\s+FOOD\b|\bP\s*\/\s*(?:CHAT|CHIEN)\b/i.test(label)?'household':food.test(label)||food.test(expanded)||groundedFoodTypes.test(expanded)||pantryStaples.test(label)||frenchFood.test(folded)||frenchStaples.test(folded)||frenchPantryTypes.test(folded)||verifiedFrenchChocolate.test(label)||dutchFood.test(label)||germanFood.test(label)||germanGroceries.test(label)||germanGroceries.test(literal)||italianFood.test(label)||/\beggplants?\b/i.test(expanded)||/\btom\s+(?:diced|crushed|whole)\b|\b5050\b.*\bsweet\b.*\bsalty\b|\b(?:coke\s+diet|diet\s+coke)\b/i.test(expanded)?'kitchen':'';
}
// The abbreviated Beretta Praga sandwich is verified as a ham product by its
// retailer listing: https://www.coopshop.it/product/tramezzino-praga-beretta140g
const excludedFood=/\b(?:meat|beef|pork|chicken|drumsticks?|fish|seafood|shrimp|bacon|ham|sausage|beer|lager|wine|vodka|whisky|whiskey|coors\s+light|thon|thunfisch|(?:brat)?herings?\w*|poisson|poulet|poule|jambon|jamb\.|porc|agneau|canard|saucisson|viande|sardines?|maquereaux?|boeuf|bœuf|vins?|champagnes?|cr[eé]mant|ci[do]re(?:bret)?|salam[i1]|schinkenw\S*|h[aä]hnchen\S*|pollo|suino|ga[mn]beretti|baccal[aà]|bresaola|mortad(?:ella)?|prosciutto|prosc\.?|salmone|luganeghe|birra|neipa|(?:double\s+)?ipa)\b|\b(?:FLTS?\s+DE\s+MAQ\b|AOC\s+RG\b)|\bsteak\s+hach[eé](?!\p{L})|\bberetta\s+tram\.?\s*praga\b/iu;
// https://www.auchan.fr/henri-raffin-diots-saucisses-de-savoie-fumees-a-l-ancienne/pr-C1221306
// https://www.e.leclerc/fp/flammekueche-alsacienne-600-g-nos-regions-ont-du-talent-3564709162201
// https://laflaquecraftbeer.be/
const frenchExcluded=/\b(?:crabe|saumo[n]?|choriz[o0]|diots?\s+(?:de\s+)?savoie|pastrami|deufs\s+sol|flammekueche\s+alsaci\w*[\s.]*nrt|(?:33|75)\s*cl\s+la\s+flaque)\b/i;
// An OCR label cannot establish whether a ripened cheese uses animal rennet.
// Paneer is acid-set; otherwise leave cheese products unassigned for review.
const uncertainRennet=/\b(?:cheese|fromages?|raclette|maasdam|rocamadour|from\.?past|f\.?frais\b|st\s+moret|morbier|fourme|brie|camembert|camem\w*|limburger\w*|gruy[eè]re|gouda|cheddar|parmesan|feta|emmental|k[aä]se\w*|kaese\w*|padano|asiago|mozzarel[1l]a|mozzarelle|robiola)\b/i;
// A gift card is a purchased expense but never stock, even at a grocery store.
const nonStock=/\b(?:e?gift\s*cards?|doordash\s*\d+\s*x\s*\d+)\b/i;
export function supportedName(proposed,receiptName){
 if(typeof proposed!=='string'||!proposed.trim()||proposed.length>80||/[\u0000-\u001f<>$₹£€@]/.test(proposed))return false;
 const source=new Set(words(receiptName)),candidate=words(proposed),actual=new Set(candidate);
 if(!candidate.length||candidate.some(w=>!source.has(w)&&!['and','with','of'].includes(w)))return false;
 // Removing a leading token from an entirely opaque till abbreviation does
 // not establish that the token was a brand. Preserve the printed label.
 const readable=candidate.some(w=>protectedWords.has(w)||protectedWords.has(w.replace(/s$/,''))||(w.length>=5&&(w.match(/[aeiou]/g)||[]).length>=2));
 const packToken=w=>/^(?:\d+(?:decimal\d+)?(?:g|gm|kg|lb|oz|ml|l|lt|litre|liter|pc|pcs|pk|pack))$/.test(w);
 const omittedOnlyUnits=[...source].every(w=>actual.has(w)||['each','ea','pc','pcs','unit'].includes(w)||packToken(w));
 if(candidate.length<source.size&&!readable&&!omittedOnlyUnits)return false;
 // Dropping an unexplained word can create a neat but meaningless fragment.
 // Keep the printed label unless an abbreviated candidate still has a product
 // identity; a household label cannot become a generic unidentified noun.
 const meaningful=candidate.some(w=>!qualifiersOnly.has(w)&&(protectedWords.has(w)||protectedWords.has(w.replace(/s$/,''))||(w.length>=5&&(w.match(/[aeiou]/g)||[]).length>=2)));
 if(candidate.length<source.size&&!omittedOnlyUnits&&(!meaningful||receiptSection(receiptName)==='household'&&!receiptSection(proposed)))return false;
 // Do not erase a visible type/flavour or a fat percentage while removing a brand.
 for(const word of source)if((protectedWords.has(word)||protectedWords.has(word.replace(/s$/,''))||/^\d+(?:decimal\d+)?percent$/.test(word))&&!actual.has(word))return false;
 return true;
}
const qualifiersOnly=new Set('blue black red green brown white yellow pink grey gray gold silver original organic frozen raw whole split ground sliced chopped skim skimmed unsalted salted sweet spicy plain fine nylon farali upavas'.split(' '));
// Product types follow their flavour/ingredient in a completed display name
// (for example, mango chutney). Qualifiers such as organic stay in front.
const typeSuffixWords=new Set('rice flour atta dal lentil bean pea cashew peanut almond milk cream yogurt yoghurt dahi cheese butter ghee bread bun pav tortilla ketchup sauce dressing chutney pickle achar papad sev gathiya chevdo bhakharwadi bhakarwadi khari makhania boondi mathia jaggery sugar salt oil tea coffee water juice soda cola spice essence soap shampoo conditioner toothpaste toothbrush detergent cleaner tissue napkin towel bag lighter plier tool foil bleach sanitizer sponge broom mop'.split(' '));
export function qualifiedReceiptName(proposed,receiptName){
 if(typeof proposed!=='string')return '';
 const source=words(receiptName),candidate=words(proposed),actual=new Set(candidate);
 // Reordering every word of an opaque brand-only label does not make it a
 // shorter or clearer product name. Keep its printed order for review.
 if(!receiptSection(receiptName)&&candidate.length===source.length&&candidate.every(w=>source.includes(w))&&source.join(' ')!==candidate.join(' '))return receiptName;
 // A colour/adjective does not identify an opaque brand-only receipt label.
 if(candidate.length&&candidate.every(w=>qualifiersOnly.has(w))&&source.join(' ')!==candidate.join(' '))return '';
 if(supportedName(proposed,receiptName))return proposed.trim();
 if(!receiptSection(proposed)||!candidate.length||candidate.some(w=>!source.includes(w)&&!['and','with','of'].includes(w)))return '';
 const missing=[...new Set(source.filter(w=>(protectedWords.has(w)||protectedWords.has(w.replace(/s$/,''))||/^\d+(?:decimal\d+)?percent$/.test(w))&&!actual.has(w)))].sort((a,b)=>Number(/percent$/.test(b))-Number(/percent$/.test(a)));
 // A negation or nutrition claim changes what the product is. An incomplete
 // suggestion must not synthesize its word order from disconnected tokens.
 if(missing.includes('no')&&missing.some(w=>w==='salt'||w==='pulp')||missing.includes('sugar')&&missing.includes('reduced'))return '';
 const display=w=>w.replace(/decimal(\d+)percent$/,'.$1%').replace(/percent$/,'%');
 const typeWord=w=>typeSuffixWords.has(w)||typeSuffixWords.has(w.replace(/s$/,''));
 let positioned=proposed.trim();const inserted=new Set();
 // Keep fasting qualifiers beside the product word they modify when that
 // relative position is visible in the print. Prefixing every qualifier can
 // turn "Potato & peanut farali chevdo" into an awkward reordered name.
 for(const word of missing.filter(w=>w==='farali'||w==='upavas')){
  const next=source.slice(source.indexOf(word)+1).find(w=>candidate.includes(w));
  if(!next)continue;
  const token=new RegExp(`\\b${next}\\b`,'i');
  if(!token.test(positioned))continue;
  positioned=positioned.replace(token,match=>`${word[0].toUpperCase()+word.slice(1)} ${match}`);
  inserted.add(word);
 }
 const prefix=missing.filter(w=>!typeWord(w)&&!inserted.has(w)).map(display).join(' ').replace(/\p{L}/u,c=>c.toUpperCase());
 const suffix=missing.filter(typeWord).map(display).join(' ');
 const completed=[prefix,positioned,suffix].filter(Boolean).join(' ');
 // Complete a grounded suggestion only from qualifiers already in the print.
 // New identities, amounts and measurements are never supplied here.
 return supportedName(completed,receiptName)?completed[0].toUpperCase()+completed.slice(1):'';
}
function labelKey(value){return String(value||'').normalize('NFKC').toUpperCase().replace(/(?<=[A-Z])0(?=[A-Z])/g,'O').replace(/[^A-Z0-9%]+/g,' ').trim();}
function catalogTermsMatch(entry,printed){
 return entry.terms.every(term=>printed.has(term))&&(!entry.strictLabel||[...printed].every(term=>entry.terms.includes(term)));
}
function costcoEvidence(receiptText,lines,first){
 if(/^\s*COSTCO(?:\s+WHOLESALE)?\b/im.test(receiptText))return true;
 // An identified different merchant rules out this retailer's SKU catalog.
 if(/\b(?:store|supermarket|market|mart|no frills|canadian tire|walmart|target)\b/i.test(first))return false;
 // Cropped or faint logos are common. Two independent SKU-plus-label matches
 // establish the retailer without guessing from an isolated number.
 const matches=new Set();
 for(const line of lines){const match=line.match(/^\s*(\d{5,8})\s+(.+)$/);if(!match)continue;const entry=verifiedCatalog.costco[match[1]];if(!entry)continue;const printed=new Set(labelKey(match[2]).split(' '));if(catalogTermsMatch(entry,printed))matches.add(match[1]);}
 if(matches.size>=2)return true;
 // Costco's distinctive pre-scanned basket heading and footer support one
 // exact SKU match when the logo itself is cropped or unreadable.
 return matches.size>=1&&/START OF PRE-SCANNED ITEMS/i.test(receiptText)&&/TOTAL NUMBER OF PRE-SCANNED ITEMS/i.test(receiptText);
}
function catalogMatch(row,retailer){
 const entry=verifiedCatalog[retailer]?.[String(row.itemNumber||'').trim()];
 if(!entry)return null;
 const printed=new Set(labelKey(row.receiptName||row.name).replace(/\bCRLSH\b/g,'CRUSH').split(' '));
 return catalogTermsMatch(entry,printed)?entry:null;
}

function verifiedDairy(row,label){
 if(row.packUnit!=='g'||row.measurementConflict)return null;
 const printed=label.normalize('NFD').replace(/\p{M}/gu,'')
  .toLowerCase().replace(/[\s.-]+/g,' ').trim();
 const approved=(name,source)=>({name,source,section:'kitchen',animalRennet:false});
 if(row.packSize===400&&/^st moret nature 17[, ]8\s*%\s*mg$/.test(printed)){
  return approved('Plain cheese spread 17.8%','https://www.quiveutdufromage.com/as-fromage-vegetarien-et-fromage-vegetal-quelles-differences');
 }
 if(row.packSize===320&&/^fromage a tartiner madame loik fouette nature$/.test(printed)){
  return approved('Plain whipped cheese spread','https://www.paysanbreton.com/faq');
 }
 if(row.packSize===500&&/^(?:f frais natu|fromage (?:blanc )?frais nature) u bio$/.test(printed)){
  return approved('Plain organic fromage blanc','https://nutrifoodindex.com/product/fromage-blanc-frais-nature-lait-pasteurise-500g');
 }
 if(row.packSize===125&&/^mozzarella past 19\s*%\s*u bi[o0]?$/.test(printed)&&
    (/\bbi[o0]$/.test(printed)||/\bu\s+bi[0o]125\s*g\b/i.test(row.raw||''))){
  // U's product record identifies the 125 g, 19% variant and its ingredients
  // list microbial coagulant. A generic mozzarella label remains in review.
  return approved('Organic mozzarella 19%','https://nutrifoodindex.com/product/mozzarella-au-lait-pasteurise-19-de-mg-125g');
 }
 return null;
}
// A partially printed pack can be suggested only when the maker, product
// and surviving weight digits agree. Never override a measured quantity.
const makerPacks=[
 ['Lieken Urkorn','Vitaminbrot',400,'https://www.lieken-urkorn.de/produkte/produkt/vitaminbrot'],
 ['Lieken Urkorn','Fitnessbrot',500,'https://www.lieken-urkorn.de/produkte/produkt/fitnessbrot'],
 ['Lieken Urkorn','Mehrkorn',500,'https://www.lieken-urkorn.de/produkte/produkt/mehrkorn']
];
function suggestMissingSize(item){
 if(item.unit!=='pcs'||item.packSize||item.quantityKnown||item.measurementConflict||item.warning||
    item.excludedFromPantry||item.section==='household'||item.qty!==1||item.packCount!==1)return;
 const label=item.receiptName.trim().toLowerCase();
 const damaged=label.match(/^(.+)\s+(\p{L}{7,})\s+(\d{2})[co(]\s*[gl1]$/u);
 if(!damaged)return;
 const [,brand,product,prefix]=damaged;
 const matches=makerPacks.filter(([maker,title,grams])=>{
  if(brand!==maker.toLowerCase()||product.length!==title.length||String(grams)!==prefix+'0')return false;
  return [...title.toLowerCase()].filter((letter,i)=>letter!==product[i]).length<=1;
 });
 if(matches.length!==1)return;
 const [maker,name,grams,catalogSource]=matches[0];
 Object.assign(item,{name,nameSource:'verified-catalog',catalogSource,section:'kitchen',
  qty:grams,unit:'g',pick:false,quantitySource:'catalog',
  warning:'The pack size is hard to read. '+maker+' lists '+grams+' g. Check your pack before including this item.'});
}
function merchantProduct(receiptName,colesLogo,merchant,row){
 // Coles prints its own brand on every product after a standalone store logo.
 // Require that logo on this receipt; a word at the start of a product alone
 // is not enough evidence to discard it.
 if(colesLogo&&/^COLES\s+/i.test(receiptName)){
  const product=receiptName.replace(/^COLES\s+/i,'').replace(/^SIMPLY\s+(?=LENTILS\b)/i,'');
  // "CA" is a clipped packaging description on the matching can.
  // https://www.coles.com.au/product/coles-baked-beans-canned-regular-425g-145557
  if(/^BAKED BEANS CA$/i.test(product)&&row.packSize===425&&/^g(?:ram)?$/i.test(row.packUnit))return 'Baked beans';
  // Keep the exclusion on the printed chicken label. The shortened title
  // need not guess between corn and cream for an isolated C.
  if(/^CHICKEN C SOUP$/i.test(product))return 'Chicken soup';
  if(receiptSection(product))return product[0].toUpperCase()+product.slice(1).toLowerCase();
 }
 if(merchant.length<2)return '';
 const printed=String(receiptName||'').trim().split(/\s+/);
 const tokens=labelKey(receiptName).split(' ');
 if(printed.length!==tokens.length)return '';
 for(let count=Math.min(merchant.length,printed.length-1);count>=2;count--){
  if(!merchant.slice(0,count).every((word,i)=>word===tokens[i]))continue;
  const product=printed.slice(count).join(' ').replace(/\s+\d+(?:[.,]\d+)?\s*(?:kg|g|gm|lb|l|ml|pcs?)\.?$/i,'').trim();
  if(receiptSection(product))return product[0].toUpperCase()+product.slice(1).toLowerCase();
 }
 return '';
}
// Expand only unambiguous till abbreviations and OCR O/0 substitutions in
// display text. The literal receiptName and raw line remain available for
// review; unfamiliar tokens are never completed from a product guess.
const displayTokens={wtr:'Water',tiss:'Tissue',jmbo:'Jumbo',mnstr:'Monster',lys0l:'Lysol',prsvd:'Preserved','0nions':'Onions','0range':'Orange'};
const brandTrimWords=new Set([...protectedWords,...'wasabi in tube family size light prsvd preserved mustard stem truffle instant noodle sweetened soya drink'.split(' ')]);
// The product must be identifiable independently of the prefix. Keep the
// entire descriptive phrase, including variety, preparation and fat content.
const productFamilies=[
 [/^pc\s+/i,/\b(?:buns?|bread|rolls?|bagels?|milk|butter|coffee|rice|flour|yogurt)\b/i],
 [/^valentina\s+/i,/\bsauce\b/i],
 [/^(?:canada dry|cd)\s+/i,/\bginger ale\b/i],
 [/^kir(?:a)?tiraj\s+/i,/\b(?:mathia|papad|khakhra)\b/i],
 [/^(?:fairlife|frlf)\s+/i,/\bmilk\b/i],
 [/^naya\s+/i,/\bwaters?\b/i],
 [/^(?:lactantia|verka|savera)\s+/i,/\b(?:milk|ghee|butter|paneer|cream|dahi|yogurt)\b/i],
 [/^cedar\s+/i,/\b(?:condensed|evaporated)\s+milk\b/i],
 [/^wagh\s+bak(?:a)?ri\s+/i,/\btea\b/i],
 [/^(?:angur|laxmi)\s+/i,/\b(?:dal|flour|rice|chill?i)\b/i],
 [/^(?:mdh|mtr)\s+/i,/\b(?:masala|chutney|idli|spice)\b/i],
 [/^(?:raju|balaji|shalini)\s+/i,/\b(?:gathiya|sev|chevdo|khakhra|crunchem|masala)\b/i],
 [/^madhur\s+/i,/\bsugar\b/i],
 [/^(?:mm|g\.?c\.?|mirch masala)\s+/i,/\b(?:peanuts?|flour|peas|flax|dal|rice)\b/i],
 [/^(?:rm|dp|mdhi|mo[dh]i)\s+/i,/\b(?:paneer|burgers?|papad|yogurt|khari)\b/i],
 [/^muzda\s+/i,/\b(?:makhania|perwali)\b/i]
];
function displayOrder(product){
 const name=product.toLowerCase().replace(/^(cashews?|peanuts?|almonds?|green peas|sesame seeds?|tomatoes?|tomato|cucumbers?|eggplants?|spinach|cola|coke|milk)\s+(split|whole|brown|white|black|roma|english|baby|bunched|diet|\d+(?:[.,]\d+)?%)$/i,'$2 $1');
 return name.replace(/\p{L}/u,c=>c.toUpperCase());
}
function clarifyPrintedName(label){
 // These descriptions require the printed product words. Apply the short
 // name for review and keep the source text and stock fields as read.
 const text=label.trim().replace(/[.\s-]+/g,' ');
 if(/^bathr[o0]{2}m tissue$/i.test(text))return 'Bathroom tissue';
 // https://www.carrefour.fr/p/boisson-vegetale-soja-nature-bio-carrefour-bio-3270190128717
 if(/^(?:boisson|30isson) soja (?:na|nature)$/i.test(text))return 'Plain soy drink';
 // https://www.rewe.de/shop/p/paprika-rot-500g/1902921
 if(/^paprika r[oa]t$/i.test(text))return 'Red bell pepper';
 // https://www.rewe.de/shop/p/rewe-bio-nuss-nougat-creme-400g/1004052
 if(/^(?:nuss|muss) (?:nuss|muss) [nm]ougat creme$/i.test(text))return 'Nut nougat spread';
 if(/^f frais natu u bio$/i.test(text))return 'Plain organic fromage blanc';
 if(/^(?:r )?raclette tranches?'? 26\s*%$/i.test(text))return 'Sliced raclette 26%';
 if(/^hass avocados?$/i.test(text))return displayOrder(text);
 const folded=text.normalize('NFD').replace(/\p{M}/gu,'');
 if(/^confiture cassis u bi[o0]$/i.test(folded))return 'Organic blackcurrant jam';
 if(/^pdt micro [o0]n$/i.test(folded))return 'Microwave potatoes';
 if(/^(?:chx|choux) de bruxelles?$/i.test(folded))return 'Brussels sprouts';
 if(/^mini botte aspe(?:rges?|[il]\s+\p{Script=Han})$/iu.test(folded))return 'Mini bunch of asparagus';
 if(/^tomate\s*allongee$/i.test(folded))return 'Long tomato';
 if(/^tartelet(?:tes?)? choco(?:lat)? noisettes?(?:\s+[uj])?$/i.test(folded))return 'Chocolate hazelnut tartlets';
 if(/^poud(?:re)? cacaotee nesqu[i1]k bte$/i.test(folded))return 'Chocolate drink powder';
 if(/^soupe li[qg]uide liebig potiron$/i.test(folded))return 'Pumpkin soup';
 if(/^bonduelle peperoni grig(?:liati|l)?$/i.test(folded))return 'Grilled peppers';
 if(/^piselli e carotine(?:\s+[lt]\s+a)?$/i.test(folded))return 'Peas and baby carrots';
 if(/^pane affettato caserecci[o0]$/i.test(folded))return 'Sliced country bread';
 if(/^bananen lose(?: [nm]t)?$/i.test(folded))return 'Loose bananas';
 if(/^wei(?:ss|ß)kraut\/kohl lose(?: [g6]qb)?$/i.test(folded))return 'Loose white cabbage';
 if(/^langnese hon[i1l]g$/i.test(folded))return 'Honey';
 // https://www.wholefoodsmarket.com/grocery/product/365-by-whole-foods-market-365-by-whole-foods-market-organic-no-sugar-added-ketchup-16-6-oz-pack-of-2-b0df98jhl9
 if(/^365wfm [o0]g no sgr ketchup$/i.test(folded))return 'Organic ketchup, no added sugar';
 return '';
}
// Translate recognizable supermarket vocabulary only when the headings
// establish Dutch as the language. Keep unfamiliar words for manual review.
const dutchProducts=new Map(Object.entries({
 aardappelen:'potatoes',aardbeien:'strawberries',appels:'apples',bloemkool:'cauliflower',
 tomaten:'tomatoes',trostomaten:'vine tomatoes',tomatenblokjes:'diced tomatoes',
 bleekselderij:'celery',broccoli:'broccoli',winterpeen:'carrots',wortelen:'carrots',
 bananen:'bananas',mandarijnen:'mandarins',komkommer:'cucumber',bieslook:'chives',
 spinazie:'spinach',sinaasappelsap:'orange juice',appelsap:'apple juice',melk:'milk',
 kaasbroodje:'cheese pastry',geitenkaas:'goat cheese',parmigiano:'parmigiano',
 deeg:'dough',kruidnoten:'kruidnoten',linzen:'lentils',kwark:'quark',slagroom:'whipping cream',
 kikkererwten:'chickpeas',rijst:'rice',volkorenbrood:'whole wheat bread',shiraz:'shiraz'
}));
function dutchDisplay(label){
 const text=label.toLowerCase().replace(/^(?:[t1]|[①-⑨])\s+/u,'').replace(/^cocktail(?=trostomaten)/,'cocktail ')
  .replace(/\b(biol[q0]gische|bio\+?)\s+/g,'biologische ').replace(/\bbroccolt[i1]?$/,'broccoli')
  .replace(/\bkaasbro[od]{2}j8$/,'kaasbroodje').replace(/\bsinaasappel sap$/,'sinaasappelsap');
 if(/^lay['’]?s gourmet(?: original)?$/.test(text))return 'Potato chips';
 const parts=text.replace(/^(?:sanlucar|beemster|bettine|melkan|tante fanny|gw[o0c]on|bolletje|stoney creek|hak|zu[i1t]velmeester)\s+/,'').split(/\s+/);
 const noun=dutchProducts.get(parts.pop());
 if(!noun)return '';
 const modifiers=new Map([['biologische','organic'],['biologisch','organic'],['vers','fresh'],['verse','fresh'],['cocktail','cocktail'],['volle','whole'],['magere','low-fat']]);
 if(!parts.every(p=>modifiers.has(p)))return '';
 return [...parts.map(p=>modifiers.get(p)),noun].join(' ').replace(/^\p{L}/u,c=>c.toUpperCase());
}
function printedProduct(label){
 // A tilted label can split a possessive or turn narrow strokes into other
 // letters. Limit repairs to a complete product phrase in the expected
 // context. Never rewrite the source, product number, size or price.
 label=label.replace(/(\p{L})\s*['’]\s*s\b/giu,"$1's")
  .replace(/^(angur|laxmi)\s+t(?:0o|o0)r(?=\s+dal$)/i,'$1 toor')
  .replace(/^(\d{1,2}(?:[.,]\d{1,2})?%\s+)lactant[ltf]a(?=\s+(?:heavy\s+|whipping\s+|light\s+)?cream$)/i,'$1lactantia')
  .replace(/\bbalaj[t1](?=\s+(?:farali\s+)?chevdo$)/i,'balaji');
 if(/^hle\s+oliv\w*\s+b\s*[io0]?\s*o$/i.test(label))return 'Olive oil';
 if(/^b[o0]sto\s+medit\w+$/i.test(label))return 'Rice';
 if(/^nestle['’ ]*fitness\s+classic\w*(?:\s+gr)?$/i.test(label))return 'Cereal';
 if(/^gomme\s+nettoyante\b/i.test(label))return 'Cleaning sponge';
 if(/^batonnets?\s+recharg\w*[., ]+inell\b/i.test(label))return 'Cotton swabs';
 if(/^plantation\s+doset\w*[., ]+corse\b/i.test(label))return 'Coffee pods';
 const withoutUnit=label.replace(/\s*\((?:lbs?|kgs?|each|ea|pcs?)\)\s*$/i,'').trim();
 if(withoutUnit!==label&&receiptSection(withoutUnit)&&receiptSection(withoutUnit)===receiptSection(label))return printedProduct(withoutUnit)||displayOrder(withoutUnit);
 // Keep a percentage even when the brand appears between it and the food.
 const dairy=label.match(/^(\d{1,2}(?:[.,]\d{1,2})?%)\s+(?:lactantia|verka|savera)\s+((?:(?:heavy|whipping|whole|light)\s+)?(?:milk|cream|yogurt))$/i);
 if(dairy)return dairy[1]+' '+displayOrder(dairy[2]);
 if(/^(?:craft|kraft)\s+(?:\d+(?:[.,]\d+)?\s*L\s+)?kcp$/i.test(label))return 'Ketchup';
 // Preserve the full receipt text, including the roll length or package
 // count. Only the display name drops the size.
 // https://alcan.ca/en/foil
 if(/^alcan\s+(?:alumin(?:um|ium)\s+)?foil(?:\s+\d{1,3}(?:\s*(?:ft|feet|m))?)?$/i.test(label))return 'Foil';
 if(/^whol\s+wheat\s+(?:bread|buns?|rolls?|tortillas?|flour)$/i.test(label))return displayOrder(label.replace(/^whol\b/i,'whole'));
 // https://www.brars.com/products/malai-paneer-375g
 if(/^brar['’]?s\s+malai\s+pan(?:eer)?$/i.test(label))return 'Malai paneer';
 // Identify a family by both the brand and printed variety. Never map a
 // bare brand, pack number or an isolated spelling fragment to a product.
 // https://marchepatel.com/product/sun-brand-superior-saffron-1-kgm/
 if(/^sun brand superior s[ea]ffro(?:n|ng)$/i.test(label))return 'Saffron';
 // https://britannia-international.com/products/product-type/crackers/50-50-sweet-salty/
 if(/^(?:br|britannia)\s+50[- ]?50\s+sweet\s*(?:&|and)\s*salty(?:\s+family)?$/i.test(label))return 'Sweet & salty crackers';
 // https://www.southasiancentral.ca/product/deep-spice-upvas-moraiyo-400g/
 if(/^upav?as\s+deep\s+(?:spice\s+)?moraiyo\s*\.?$/i.test(label))return displayOrder(label.replace(/\s+deep\s+(?:spice\s+)?/i,' ').replace(/\s*\.$/,''));
 // Keep the ingredients on a wrapped snack label, including both halves
 // of a name separated by a brand. A legible "spicy" also stays visible.
 // https://www.balajiwafers.com/products/farali-chevdo
 const wrapped=label.match(/^(?:(spicy|sweet|mild|picy)\s+)?mixture\s+(.+?)\s+balaj[i1]\s+((?:farali\s+)?chevdo)$/i);
 if(wrapped&&/^[\p{L}& ]+$/u.test(wrapped[2])){
  const flavor=wrapped[1]&&wrapped[1].toLowerCase()!=='picy'?wrapped[1]+' ':'';
  const name=flavor+wrapped[2]+' '+wrapped[3];
  if(supportedName(name,label))return displayOrder(name);
 }
 // A shop name can also contain a food word. Only strip the complete
 // prefix if the following words establish a separate staple and variety.
 if(/^mirch masala\s+(?:raw|whole|split|roasted|hand[vw]a|wheat|rice)\s+(?:peanuts?|flour|cashews?|almonds?)$/i.test(label))return displayOrder(label.replace(/^mirch masala\s+/i,''));
 if(/^(?:fm\s+)?mini cuc$/i.test(label))return 'Mini cucumbers';
 if(/^wmelon red sdls$/i.test(label))return 'Red seedless watermelon';
 for(const [brand,type] of productFamilies){
  if(!brand.test(label))continue;
  const product=label.replace(brand,'').trim();
  if(!type.test(product)||receiptSection(product)!=='kitchen'||!supportedName(product,label))return '';
  return displayOrder(product);
 }
 const reordered=displayOrder(label);
 if(reordered.toLowerCase()!==label.toLowerCase()&&receiptSection(label)==='kitchen'&&supportedName(reordered,label))return reordered;
 return '';
}
function normalizedReceiptName(receiptName,italianColumns=false){
 if(!receiptSection(receiptName))return receiptName;
 if(/^TOM\s+(?:DICED|CRUSHED|WHOLE)$/i.test(receiptName))return receiptName.replace(/^TOM\s+(DICED|CRUSHED|WHOLE)$/i,(_,form)=>`${form[0]}${form.slice(1).toLowerCase()} tomatoes`);
 // A short, opaque till prefix may be a brand. Drop it only when the
 // remaining printed words independently identify a product.
 const tokens=receiptName.trim().split(/\s+/),first=tokens[0]||'';
 const shortPrefix=/^(?:[A-Z]{2,4}|[A-Z]&[A-Z])$/.test(first)&&!receiptSection(first)&&!protectedWords.has(first.toLowerCase());
 const second=tokens[1]||'',twoWordPrefix=shortPrefix&&/^[A-Z]{1,2}$/.test(second)&&!receiptSection(second)&&!protectedWords.has(second.toLowerCase());
 let name=receiptName;
 if(shortPrefix){
  const candidate=tokens.slice(twoWordPrefix?2:1).join(' ');
  const groundedWords=candidate.toLowerCase().split(/\s+/);
  if(groundedWords.length>=2&&groundedWords.every(word=>brandTrimWords.has(word)||/^\d+(?:[.,]\d+)?(?:%|g|kg|l|ml|lb|pk)$/.test(word))&&receiptSection(candidate)&&supportedName(candidate,receiptName))name=candidate;
 }
 // Italian tills with explicit description/VAT/price columns put a leading
 // brand before a legible product type. Keep this contextual: on a plain
 // grocery line, an unfamiliar first word may instead be a variety.
 if(name===receiptName&&italianColumns&&tokens.length>=3&&/^[A-Z]{5,}$/.test(first)&&!receiptSection(first)&&!excludedFood.test(first)&&!uncertainRennet.test(first)){
  const candidate=tokens.slice(1).join(' ');
  if(receiptSection(candidate)&&supportedName(candidate,receiptName))name=candidate;
 }
 // Packaging stays in receiptName and raw for exact review and copying.
 const withoutPackage=name.replace(/\s+IN\s+(?:A\s+)?TUBE(?:\s+FAMILY\s+SIZE)?$/i,'').replace(/\s+FAMILY\s+SIZE$/i,'');
 if(withoutPackage!==name&&receiptSection(withoutPackage)&&supportedName(withoutPackage,receiptName))name=withoutPackage;
 return name.replace(/\b(?:wtr|tiss|jmbo|mnstr|lys0l|prsvd|0nions|0range)\b/gi,token=>displayTokens[token.toLowerCase()]||token);
}
function withinTwoEdits(a,b){
 if(Math.abs(a.length-b.length)>2)return false;
 let previous=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){
  const current=[i];for(let j=1;j<=b.length;j++)current[j]=Math.min(current[j-1]+1,previous[j]+1,previous[j-1]+(a[i-1]===b[j-1]?0:1));
  if(Math.min(...current)>2)return false;previous=current;
 }
 return previous[b.length]<=2;
}
function reconcileRepeatedLabels(rows){
 const copied=rows.map(row=>({...row})),byCode=new Map();
 for(const row of copied){const code=String(row.itemNumber||'').trim();if(code.length<4)continue;if(!byCode.has(code))byCode.set(code,[]);byCode.get(code).push(row);}
 for(const bucket of byCode.values()){
  if(bucket.length<2)continue;
  const anchored=bucket.filter(row=>receiptSection(row.receiptName||row.name));
  if(!anchored.length||new Set(anchored.map(row=>labelKey(row.receiptName||row.name))).size!==1)continue;
  const anchor=anchored[0],label=labelKey(anchor.receiptName||anchor.name),digits=label.match(/\d+/g)?.join(',')||'',wordCount=label.split(' ').length;
  for(const row of bucket){
   const original=row.receiptName||row.name,own=labelKey(original);
   if(row===anchor||own===label||receiptSection(original)||own.length<8||own.split(' ').length!==wordCount||(own.match(/\d+/g)?.join(',')||'')!==digits||!withinTwoEdits(own,label))continue;
   row.ocrName=original;row.receiptName=anchor.receiptName||anchor.name;
  }
 }
 // A repeated unnumbered product can lose its wrapped first line in the
 // middle purchase. Two matching full labels on either side and the same
 // printed unit price support restoring only that display label.
 for(let i=1;i<copied.length-1;i++){
  const left=copied[i-1],middle=copied[i],right=copied[i+1];
  if(left.itemNumber||middle.itemNumber||right.itemNumber)continue;
  const full=labelKey(left.receiptName||left.name),short=labelKey(middle.receiptName||middle.name);
  if(full!==labelKey(right.receiptName||right.name)||!full.endsWith(' '+short)||short.length<8||full.length-short.length<8)continue;
  if(left.amount!==middle.amount||right.unitPrice!==middle.amount||left.unit!=='pcs'||middle.unit!=='pcs')continue;
  middle.ocrName=middle.receiptName||middle.name;middle.receiptName=left.receiptName||left.name;
 }
 // Some tills print the same unnumbered purchase on separate lines. A unique
 // repeated spelling can repair OCR-only variants at the same price. Keep the
 // original scan in raw and receiptName; never merge the purchases themselves.
 const byPrice=new Map();
 for(const row of copied){if(row.itemNumber||!row.amount)continue;const key=row.amount+':'+row.qty+':'+row.unit;if(!byPrice.has(key))byPrice.set(key,[]);byPrice.get(key).push(row);}
 for(const bucket of byPrice.values()){
  if(bucket.length<3)continue;
  const counts=new Map();for(const row of bucket){const label=labelKey(row.receiptName||row.name);if(receiptSection(label))counts.set(label,(counts.get(label)||0)+1);}
  const ranked=[...counts].sort((a,b)=>b[1]-a[1]);
  if(!ranked.length||ranked[0][1]<2||ranked[0][1]===(ranked[1]?.[1]||0))continue;
  const [label]=ranked[0],anchor=bucket.find(row=>labelKey(row.receiptName||row.name)===label),digits=label.match(/\d+/g)?.join(',')||'',wordCount=label.split(' ').length;
  for(const row of bucket){const original=row.receiptName||row.name,own=labelKey(original);
   if(own===label||row.ocrName||receiptSection(original)||own.length<8||own.split(' ').length!==wordCount||(own.match(/\d+/g)?.join(',')||'')!==digits||!withinTwoEdits(own,label))continue;
   row.repeatedName=anchor.receiptName||anchor.name;
  }
 }
 return copied;
}
function repeatedNames(items){
 const buckets=new Map();
 for(const item of items){
  const code=String(item.itemNumber||'').trim(),key=code.length>=4?'code:'+code:'price:'+item.amount+':'+item.qty+':'+item.unit;
  if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(item);
 }
 for(const [key,bucket] of buckets){
  if(bucket.length<2)continue;
  const candidates=bucket.filter(item=>item.nameSource==='suggestion'&&receiptSection(item.name));
  if(!candidates.length||new Set(candidates.map(item=>labelKey(item.name))).size!==1)continue;
  const labelCounts=new Map();for(const item of candidates){const label=labelKey(item.receiptName);labelCounts.set(label,(labelCounts.get(label)||0)+1);}
  const label=[...labelCounts].sort((a,b)=>b[1]-a[1])[0]?.[0];
  if(!label||(!key.startsWith('code:')&&labelCounts.get(label)<2))continue;
  const anchor=candidates.find(item=>labelKey(item.receiptName)===label),digits=label.match(/\d+/g)?.join(',')||'',wordsCount=label.split(' ').length;
  for(const item of bucket){
   const own=labelKey(item.receiptName);
   if(item===anchor||!['receipt','repeated-label'].includes(item.nameSource)||(item.section&&item.section!==anchor.section)||own.length<8||own.split(' ').length!==wordsCount||(own.match(/\d+/g)?.join(',')||'')!==digits||!withinTwoEdits(own,label))continue;
   item.name=anchor.name;item.nameSource='repeated';
  }
 }
 return items;
}
// Look for related flavours on the same bill. An unexplained short prefix
// alone might be a meaningful variety. Require different products, related
// barcodes, consistent spelling and an identifiable fruit on every row.
// No price, external search or earlier household scan participates.
function variantNames(rows){
 const groups=new Map(),families=new Map(),result=new Map();
 for(const row of rows){
  const code=String(row.itemNumber||'').replace(/^(\d{8})\/(\d{3,5})$/,'$1$2');
  if(!/^\d{11,13}$/.test(code)||row.department==='household'||row.department==='exclude')continue;
  const print=row.receiptName||row.name||'';
  const match=print.match(/^([A-Z][A-Z01]{2,4})\s+(mango|lychee|lemon|orange|apple|lime|peach|grape|guava|pineapple|blueberry|strawberry|str?wbr+ry)$/i);
  if(!match||receiptSection(match[1])||protectedWords.has(match[1].toLowerCase())||
     (match[1].match(/[AEIOU]/gi)||[]).length>1||
     /^(?:diet|fresh|light|free|dried|sweet|pure|mini|wild|juice|iced|baby|sour|ripe|pink|red|pkd|local|wht|green|black|gold|whole|extra|large|small|zero)$/i.test(match[1]))continue;
  const prefix=match[1].toUpperCase().replace(/[1J]/g,'I').replace(/0/g,'O');
  const item={row,code,flavour:match[2].toLowerCase().replace(/^str?wbr+ry$/,'strawberry')};
  for(const [map,key] of [[groups,code.slice(0,8)+'-'+prefix],[families,code.length+'-'+prefix]]){
   if(!map.has(key))map.set(key,[]);
   map.get(key).push(item);
  }
 }
 for(const group of groups.values()){
  if(new Set(group.map(item=>item.code)).size<2||new Set(group.map(item=>item.flavour)).size<2)continue;
  for(const item of group)result.set(item.row,displayOrder(item.flavour));
 }
 // A damaged barcode prefix can still support a set of flavours when just
 // one column differs. Require at least three distinct products with
 // consecutive suffixes. This only changes display labels on this receipt.
 for(const family of families.values()){
  if(family.length<3||new Set(family.map(v=>v.flavour)).size!==family.length)continue;
  const tail=family.map(v=>Number(v.code.slice(8))).sort((a,b)=>a-b);
  if(tail.some((n,i)=>n!==tail[0]+i))continue;
  const columns=Array.from({length:8},(_,i)=>new Set(family.map(v=>v.code[i])));
  if(columns.filter(c=>c.size>1).length!==1)continue;
  for(const item of family)result.set(item.row,displayOrder(item.flavour));
 }
 return result;
}
export function identifyReceiptItems(rows,annotations=[],receiptText=''){
 const lines=String(receiptText||'').split(/\r?\n/),header=lines.find(line=>line.trim())||'';
 const retailer=costcoEvidence(receiptText,lines,header)?'costco':/^\s*Walmart\b/i.test(header)?'walmart':/^\s*LCB[O0]\b/i.test(header)?'lcbo':'';
 const colesLogo=lines.slice(0,5).some(line=>/^Coles$/i.test(line.trim()));
 const merchant=/\b(?:grocer(?:y|ies)|market|mart|supermarket|store|wholesale|foodmart)\b/i.test(header)&&!/\d+[.,]\d{2}\s*(?:[A-Z*]{0,2})?\s*$/i.test(header)?labelKey(header).split(' '):[];
 const italianColumns=/DESCRIZI(?:ONE|OME)/i.test(receiptText)&&/IVA\s+PREZZ[O0]/i.test(receiptText);
 const dutchColumns=lines.some(isDutchReceiptHeading);
 const reconciled=reconcileRepeatedLabels(rows),variants=variantNames(reconciled);
 const identified=repeatedNames(reconciled.map(row=>{
  const receiptName=row.receiptName||row.name,physical=String(row.raw||'').split('\n').map(s=>s.trim()),matches=annotations.filter(a=>physical.includes(a.source));
  const suggestions=[...new Set(matches.map(a=>qualifiedReceiptName(a.name,receiptName)).filter(Boolean))];
  const translation=dutchColumns?dutchDisplay(receiptName):'';
  const clear=receiptSection(receiptName)||receiptSection(row.repeatedName)||(translation&&receiptSection(translation)),catalog=catalogMatch(row,retailer);
  // This exact printed seasoning has a manufacturer ingredient listing marked
  // plant-based; "meat" describes its intended dish, not its ingredients.
  // The exception must not extend to unverified meat-flavoured products.
  const plantBasedSeasoning=/^TOMAX STEAM MEAT 5 SPICES PDR$/i.test(receiptName)?{name:'Five-spice powder',section:'kitchen',source:'https://www.tomax.com.tw/product/ins.php?index_id=134'}:null;
  // A weighed produce code and a matching printed description are both
  // needed. The same digits on a packaged item could be an unrelated SKU.
  const tomato=String(row.itemNumber)==='4664'&&['kg','lb','g'].includes(row.unit)&&
   /^to[mv]\s+gh\s+red$/i.test(receiptName)?{name:'Red greenhouse tomatoes',section:'kitchen',source:'https://www.redsunfarms.ca/our-vegetables/traditional'}:null;
  // UPC with or without the terminal check digit. Match the fat percentage
  // and dairy label too, so another product cannot inherit this identity.
  const milk=/^81162002178(?:4)?$/.test(String(row.itemNumber||''))&&
   /^(?:f[aer]{1,2}lf|fairlife)\s+milk\s+2%$/i.test(receiptName)?
   {name:'2% Milk',section:'kitchen',source:'https://www.foodbasics.ca/aisles/dairy-eggs/milk-cream-butter/2-whole-milk/2-lactose-free-milk/p/811620021784'}:null;
  // Asiago Food sells these florets as a single-ingredient frozen vegetable.
  // Require both the brand and the full product type before resolving Asiago.
  const broccoli=/^asiago(?: food)? broccoli (?:a )?rosett[ae](?: k(?:g)?)?$/i.test(receiptName)?
   {name:'Frozen broccoli florets',section:'kitchen',animalRennet:false,source:'https://www.asiagofood.it/en/prodotti/broccoli-florets-1kg/'}:null;
  const dairy=verifiedDairy(row,receiptName);
  const verified=catalog&&(!clear||clear===catalog.section)?catalog:plantBasedSeasoning||tomato||milk||dairy||broccoli,merchantName=merchantProduct(receiptName,colesLogo,merchant,row);
  // A short produce abbreviation can lose a single stroke. Require both
  // the full miniature-produce prefix and a printed food department.
  const produce=row.department==='kitchen'&&/^FM MINI C[JV]C$/i.test(receiptName)&&
   /\b\d{5,}[\d/O:]{3,}\s+FM MINI C[JV]C\s+H?MRJ\b/i.test(row.raw||'')?'Mini cucumbers':'';
  const product=translation||variants.get(row)||produce||printedProduct(row.repeatedName||receiptName);
  const clarified=clarifyPrintedName(receiptName);
  const name=/^SURATI\s+BHINDI$/i.test(receiptName)?'Bhindi':verified?verified.name:merchantName||product||clarified||(suggestions.length===1?suggestions[0].trim():row.repeatedName||normalizedReceiptName(receiptName,italianColumns));
  const sections=[...new Set(matches.map(a=>a.section==='pantry'?'kitchen':a.section==='household'?'household':'').filter(Boolean))];
  // A clear printed product type wins over a contradictory model category.
  // A printed department resolves otherwise opaque till labels. A specific
  // product type still wins when a store puts non-food goods under Grocery.
  // Some deli sections sell vegetarian filled pasta. A printed ricotta or
  // spinach filling can override the section, but an explicit meat word cannot.
  const vegetarianPasta=/\b(?:tortellini|ravioli)\b.*\b(?:ricott|epin|spinach|fromage|cheese)/i.test(receiptName)&&!excludedFood.test(receiptName);
  const buckwheatGalette=/\b\d*galet\w*\b.*\bsarrasin\b/i.test(receiptName);
  const foldedName=receiptName.normalize('NFD').replace(/\p{M}/gu,'');
  const excluded=row.department==='exclude'&&!clear&&!vegetarianPasta&&!buckwheatGalette||verified?.section==='exclude'||(excludedFood.test(receiptName)||(frenchExcluded.test(receiptName)||row.packUnit==='cl'&&frenchExcluded.test(row.packSize+'CL '+receiptName))||frenchNonveg.test(receiptName)||germanMeat.test(receiptName)||dutchWine.test(receiptName))&&!plantBasedSeasoning||nonVegetarianTypes.test(receiptName)||excludedEggs.test(receiptName)||fishTypes.test(receiptName)&&clear!=='household'||verifiedGelatinProduct.test(receiptName)||nonStock.test(receiptName)||/\bsalam[lt]\b/i.test(receiptName);
  const rennetReview=verified?.animalRennet!==false&&(uncertainRennet.test(foldedName.replace(/(?<=\p{L})0|0(?=\p{L})/gu,'O'))||dutchRennetReview.test(receiptName)||/\bsir(?:a|evi)?\s+(?:list|tvrdi|ribani)|\b(?:tvrdi|ribani)\s+sir\b/i.test(receiptName))&&!/\b(?:paneer|vegan|plant.based|vegetarian|microbial\s+rennet)\b/i.test(receiptName);
  const dessertReview=/\bmousse\b/i.test(receiptName)&&!/\b(?:vegan|plant.based|vegetarian)\b/i.test(receiptName);
  // This style often contains ham. Preserve the label for review unless
  // the receipt explicitly identifies a vegetarian alternative.
  const toppingReview=/\bcapricciosa\b/i.test(receiptName)&&! /\b(?:vegan|plant.based|vegetarian|vegetarijanska)\b/i.test(receiptName);
  const section=excluded||rennetReview||dessertReview||toppingReview?'':clear||verified?.section||(vegetarianPasta?'kitchen':'')||(product&&receiptSection(product))||(['kitchen','household'].includes(row.department)?row.department:'')||(sections.length===1?sections[0]:'');
  const ingredientWarning=toppingReview?'Check the toppings for meat before adding this product to a vegetarian pantry.':rennetReview?'Check whether this cheese contains animal rennet before adding it to a vegetarian pantry.':dessertReview?'Check the ingredients of this mousse before adding it to a vegetarian pantry.':'';
  // Keep the food classification separate from permission to import. A
  // suggested destination never counts as an explicit ingredient review.
  const suggestion=ingredientWarning&&!excluded?{suggestedSection:'kitchen'}:{};
  return {...row,name,receiptName,section,...suggestion,...(excluded?{excludedFromPantry:true,exclusionReason:nonStock.test(receiptName)?'non-stock':'vegetarian'}:{}),...(ingredientWarning?{warning:[row.warning,ingredientWarning].filter(Boolean).join(' ')}:{}),nameSource:verified?'verified-catalog':merchantName&&name===merchantName?'merchant-prefix':row.repeatedName&&name===row.repeatedName?'repeated-label':name===receiptName?(row.ocrName?'repeated-label':'receipt'):product||clarified||name===normalizedReceiptName(receiptName,italianColumns)?'normalized-receipt':'suggestion',...(verified?{catalogSource:verified.source}:{})};
 }));
 // On some tills the first printed field is the pack size. Retain that
 // prefix in the review label when it agrees with the measured size. Keep
 // the pre-existing item key so rescanning cannot create a second import.
 for(const item of identified){
  suggestMissingSize(item);
  if(!item.packSize||item.itemNumber||item.measurementConflict||item.ocrName)continue;
  const prefix=item.raw?.match(/^(\d+(?:[.,]\d{1,3})?)\s*(kg|g|cl|ml|l)\s+/i);
  if(!prefix||Number(prefix[1].replace(',','.'))!==item.packSize||prefix[2].toLowerCase()!==item.packUnit)continue;
  if(!item.raw.slice(prefix[0].length).startsWith(item.receiptName))continue;
  item.ocrName=item.receiptName;
  item.receiptName=prefix[0]+item.receiptName;
 }
 return identified;
}
