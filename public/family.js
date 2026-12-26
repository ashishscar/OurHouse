/* OurHouse household adapter. No Firebase initialization or production services. */
const RoomioFamily=(()=>{
 let session=null,observed=null,queue=[],busy=false,polling=false,poller=null,connection='Starting',storageError='',queueReadError=false,inviteToken='',inviteInfo=null;
 const copy=v=>JSON.parse(JSON.stringify(v));
 const same=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null);
 const editableData=v=>Object.fromEntries(Object.entries(v||{}).filter(([k])=>!['members','sabha'].includes(k)));
 function changes(a,b,path=[]){if(same(a,b))return [];if(a&&b&&!Array.isArray(a)&&!Array.isArray(b)&&typeof a==='object'&&typeof b==='object')return [...new Set([...Object.keys(a),...Object.keys(b)])].flatMap(k=>changes(a[k],b[k],[...path,k]));return [{path:path.join('/'),before:a??null,value:b??null}];}
 async function api(path,body){if(!window.RoomioVault)throw Error('Encryption could not load. Reload the app before entering family data.');return RoomioVault.api(path,body); }
 function queueKey(){return 'roomio.e2ee.queue:'+session?.user.id+':'+session?.house?.id;}
 function persist(next){if(queueReadError)throw Error(storageError);try{const prefix=queueKey()+':op:';for(const op of next)localStorage.setItem(prefix+op.id,RoomioVault.sealLocal(op,prefix+op.id));for(const op of queue)if(!next.some(n=>n.id===op.id))localStorage.removeItem(prefix+op.id);localStorage.removeItem(queueKey());storageError='';}catch(e){storageError='This device could not keep your changes. Keep the form open and free some storage.';status();throw Error(storageError);}}
 function clearFamilyViews(){window.RoomioRecipes?.forget();window.OurHouseDesign?.reset();lastDeleted=null;expenseDraft=null;expenseGroupDraft=null;expenseGroupId=null;expenseHouse=null;clearExpenseReceiptView();closeAllSheets();closeDrawer();window.OurHouseCover?.cancel();window.OurHouseGuide?.reset();personalPhoto.revision++;personalPhoto.record=null;personalPhoto.busy=false;setPersonalPhotoURL(null);personalPhoto.scope='';personalPhoto.loaded=false;cancelFamilyReceipt();for(const id of ['expensesBody','expenseEditorBody','expenseDetailBody','expenseReviewBody','expenseGroupEditorBody','groceryList','dishList','pantryList','familyReviewBody','familySettingsBody','familyActivityBody'])if($(id))$(id).replaceChildren();currentScreen='home';document.querySelectorAll('.screen').forEach(e=>e.classList.toggle('active',e.id==='screen-home'));}
 function status(){const el=$('familyStatus');if(!el)return;el.hidden=!session?.house;el.className='family-status '+(queue.length?'pending':'');el.replaceChildren();const text=document.createElement('span');text.textContent=storageError||(queue.some(o=>o.blocked)?'A change needs review':queue.length?`${queue.length} change${queue.length===1?'':'s'} waiting to sync`:connection);el.append(text);if(queue.length){const b=document.createElement('button');b.textContent='Review';b.onclick=review;el.append(b);}if(session?.house)$('familyMemberCount').textContent=Object.values(DB.members||{}).filter(m=>m.active).length+' family member'+(Object.values(DB.members||{}).filter(m=>m.active).length===1?'':'s');}
 function overlay(data){const next=copy(data);for(const op of queue)for(const c of op.changes)setValueAt(next,c.path,c.value);return next;}
 function apply(result,loadQueue=false){window.RoomioVault?.assertView?.(result);if(result===session&&result.house&&!loadQueue){connection='Family synced';status();return;}const switched=session&&(session.user.id!==result.user.id||session.house?.id!==result.house?.id);if(switched){clearFamilyViews();queue=[];observed=null;loadQueue=true;}session=result;if(!result.house){authOk=false;firstSyncDone=false;myUid=result.user.id;myRole=null;siteId=null;DB=freshDB();gate('house');return;}
  const changed=!same(result.data,observed?.server)||observed?.revision!==result.house.revision||loadQueue;
  mode='local';myUid=result.user.id;siteId=result.house.id;siteName=result.house.name;myRole=result.house.role;authOk=true;firstSyncDone=true;fbRoot=null;
  restoreReceiptPreference();
  if(loadQueue){queueReadError=false;try{const prefix=queueKey()+':op:',legacy=[];if(!Array.isArray(legacy))throw Error('Invalid queue');const records=[...legacy,...Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).filter(k=>k.startsWith(prefix)).map(k=>RoomioVault.openLocal(localStorage.getItem(k),k))];if(records.some(o=>!o||!o.id||o.actor!==myUid||o.house!==siteId||!Array.isArray(o.changes)))throw Error('Invalid queue');queue=[...new Map(records.map(o=>[o.id,o])).values()].sort((a,b)=>a.at-b.at);if(legacy.length)persist(queue);}catch(e){queue=[];queueReadError=true;storageError='The device queue could not be read. Do not clear storage until your drafts are recovered.';}}
  DB=overlay(result.data);observed={data:copy(editableData(DB)),server:copy(result.data),revision:result.house.revision};connection=result.offline?'Offline · encrypted device copy':'Family synced';$('familyGate').hidden=true;document.body.classList.remove('family-gated');
  if(changed){renderAll();if($('sheet-settings')?.classList.contains('show'))renderSettings();}RoomioRecipes.modeChanged();status();if(!DB.settings?.diet&&isAdmin())gate('diet');
 }
 function save(){if(queueReadError)throw Error(storageError);if(!session?.house||!observed)throw Error('Open your household before saving');if(!canEdit())throw Error('Read only access cannot change household records');const delta=changes(observed.data,editableData(DB));if(!delta.length)return;const op={id:crypto.randomUUID().replaceAll('-',''),actor:myUid,house:siteId,changes:delta,at:Date.now()};
  try{RoomioRecipes.validateChanges(observed.data,editableData(DB));persist([...queue,op]);}catch(e){DB=overlay(observed.server);renderAll();throw e;}queue.push(op);observed.data=copy(editableData(DB));status();void flush();
 }
 async function flush(){if(busy||!queue.length||!session?.house)return;busy=true;const actor=session.user.id,house=session.house.id;
  try{while(queue.length&&!queue[0].blocked){const op=queue[0];try{const result=await api('changes',{id:op.id,changes:op.changes});if(session?.user.id!==actor||session?.house?.id!==house)return;
    persist(queue.slice(1));queue.shift();apply(result);connection='Family synced';
   }catch(e){if(session?.user.id!==actor||session?.house?.id!==house)return;if(e.status===409||e.status===400||e.status===403){op.blocked=e.code||'REVIEW';op.error=e.message;persist(queue);connection='Review unsent change';}else connection='Offline · changes kept on this device';status();break;}}}
  finally{busy=false;status();}
 }
 async function poll(){if(busy||polling||document.hidden||!session)return {skipped:true};const actor=session.user.id,house=session.house?.id,previous=session;polling=true;try{const result=await api('session');if(session?.user.id!==actor||session.house?.id!==house)return {skipped:true};apply(result);void flush();return {changed:result!==previous};}catch(e){if(session?.user.id!==actor)return {skipped:true};if(e.status===401){clearFamilyViews();session=null;DB=freshDB();observed=null;queue=[];authOk=false;firstSyncDone=false;gate('signin');}else{connection='Offline · reconnecting';status();}return {failed:true};}finally{polling=false;}}

 function field(label,id,type='text',extra=''){return `<label class="family-field" for="${id}">${label}<input id="${id}" type="${type}" ${extra}></label>`;}
 function getDiet(){return RoomioRecipes.diets[DB.settings?.diet]?DB.settings.diet:'vegetarian';}
 function dietOptions(selected=''){return `<fieldset class="diet-choices"><legend>Choose your kitchen</legend>${Object.entries(RoomioRecipes.diets).map(([id,d])=>`<label class="diet-choice"><input type="radio" name="familyDiet" value="${id}" ${selected===id?'checked':''} required><span><b>${d.label}</b><small>${d.description}</small></span></label>`).join('')}</fieldset>`;}
 function selectedDiet(){const value=document.querySelector('input[name="familyDiet"]:checked')?.value;if(!RoomioRecipes.diets[value])throw Error('Choose Swaminarayan, Vegetarian or Vegan to continue.');return value;}
 async function chooseDiet(){return formAction(async()=>{if(!isAdmin())throw Error('A family admin chooses the kitchen mode.');dbSet('settings/diet',selectedDiet());$('familyGate').hidden=true;document.body.classList.remove('family-gated');RoomioRecipes.modeChanged();renderAll();});}
 function changeDiet(value){if(!isAdmin())return showToast('A family admin chooses the kitchen mode.',true);if(!RoomioRecipes.diets[value])return;try{dbSet('settings/diet',value);RoomioRecipes.modeChanged();renderSettings();showToast(RoomioRecipes.diets[value].label+' kitchen selected. Recipes are filtered for your family.');}catch(e){renderSettings();showToast(e.message,true);}}
 function gate(page,error=''){
  document.body.classList.add('family-gated');const el=$('familyGate');el.hidden=false;
  el.classList.toggle('family-loading',page==='restoring');
  if(page==='restoring'){el.innerHTML='<div class="app-launch" role="status" aria-live="polite" aria-label="Opening OurHouse"><img class="app-launch-icon" src="/icons/ourhouse-192.png" alt="OurHouse" width="88" height="88" draggable="false"><span class="app-launch-spinner" aria-hidden="true"></span><span class="app-launch-label">Opening OurHouse</span></div>';return;}
  const invited=inviteInfo?`<div class="family-invite-note">You’re invited to <b>${esc(inviteInfo.name)}</b> · ${inviteInfo.role==='viewer'?'Read only':'Member'} access</div>`:'';
  let html=`<div class="family-onboard"><div class="family-logo">${icon('home',28)}</div><div class="family-brand">OurHouse<span>Your household, together.</span></div>${invited}`;
  if(page==='restore-error')html+='<h1>Couldn’t open OurHouse</h1><p>Check your connection and try again.</p><button class="btn primary block" onclick="location.reload()">Try again</button>';
  else if(page==='house')html+=`<h1>${inviteInfo?'Join your family':'Make room for your family'}</h1><p>${inviteInfo?'Your family’s meals, lists and shared expenses will appear here.':'One private space for meals, shopping, chores and money. You own it and choose who joins.'}</p>${inviteInfo?'<button class="btn primary block" onclick="RoomioFamily.join()">Accept invitation</button>':`<form id="familyCreate" onsubmit="event.preventDefault();RoomioFamily.create()">${dietOptions()}${field('Household name','familyHouseName','text','maxlength="80" autocomplete="off" placeholder="e.g. The Patel family" required')}${field('People to cook for','familySize','number','min="1" max="50" value="4" inputmode="numeric" required')}<button class="btn primary block" type="submit">Create my household</button></form>`}<button class="family-text" onclick="RoomioFamily.deleteAccount()">Delete my OurHouse account</button><button class="family-text" onclick="RoomioFamily.logout()">Sign out</button>`;
  else if(page==='diet')html+=`<h1>Your kitchen, your way</h1><p>Choose the recipes your family cooks. Everyone in this household uses this selection. An admin can change it later in Settings.</p><form onsubmit="event.preventDefault();RoomioFamily.chooseDiet()">${dietOptions()}<button class="btn primary block" type="submit">Use this kitchen mode</button></form>`;
  else if(window.OurHouseTest?.active)html+=OurHouseTest.markup();
  else if(window.OurHouseAuth?.enabled)html+=OurHouseAuth.markup();
  else if(window.OurHouseAuth&&new URLSearchParams(location.search).get('legacy')!=='1')html+=OurHouseAuth.pendingMarkup();
  else html+='<h1>Welcome home.</h1><p>One private space for your family’s meals, shopping, chores and shared expenses.</p><a class="btn primary block" href="/signin-with-chatgpt?return_to=%2F" target="_top">Continue with ChatGPT</a><p class="finehint">Use your own ChatGPT account. OurHouse never receives your password. Your sign-in provider handles account verification and recovery.</p>';
  html+='<p id="familyGateError" role="alert">'+esc(error)+'</p><div class="family-preview-label">Early access · Your household is private to invited family members.<br><a href="/privacy">Privacy & data</a> · <a href="/support">Help & support</a></div></div>';el.innerHTML=html;
 }
 async function formAction(fn){const b=$('familyGate')?.querySelector('button[type="submit"],button.primary');if(b)b.disabled=true;try{await fn();}catch(e){$('familyGateError').textContent=e.message;}finally{if(b?.isConnected)b.disabled=false;}}
 async function authenticate(kind){return formAction(async()=>{const result=await api(kind,{email:$('familyEmail').value,password:$('familyPassword').value,...(kind==='register'?{name:$('familyName').value}:{})});apply(result,true);if(result.house&&inviteToken){showToast('You already have a household. This invitation has not been used.');}if(result.house)void flush();});}
 async function create(){return formAction(async()=>{apply(await api('house',{name:$('familyHouseName').value,people:Number($('familySize').value),diet:selectedDiet()}),true);goTo('home');});}
 async function join(){return formAction(async()=>{const result=await api('join',{token:inviteToken});inviteToken='';inviteInfo=null;try{sessionStorage.removeItem('roomio.pending-invite');}catch{}history.replaceState(null,'',location.pathname+location.search);apply(result,true);goTo('home');});}
 async function logout(){if(busy){showToast('Wait for the current save to finish before signing out.',true);return;}if(queue.length&&!confirm('Your unsent changes stay on this device for this account. Sign out?'))return;try{await api('logout',{});}catch(e){showToast(e.message,true);return;}clearFamilyViews();session=null;observed=null;queue=[];DB=freshDB();myUid=null;myRole=null;siteId=null;authOk=false;firstSyncDone=false;expenseDraft=null;expenseGroupId=null;setPersonalPhotoURL(null);personalPhoto.scope='';personalPhoto.loaded=false;clearExpenseReceiptView();closeAllSheets();closeDrawer();window.OurHouseAuth?.enabled?OurHouseAuth.signOut():window.OurHouseTest?OurHouseTest.signOut():location.assign('/signout-with-chatgpt?return_to=%2F');}
 async function newInvite(){try{const result=await api('invite',{role:$('familyInviteRole').value});const link=location.origin+'/?'+(window.OurHouseTest?.active?'test=1':'')+'#join='+result.token;const el=$('familyInviteResult');el.innerHTML='<label class="family-field">Invitation link<input id="familyInviteLink" readonly></label><button class="btn tint block" onclick="RoomioFamily.copyInvite()">Copy invitation</button><p class="finehint">Single use · expires in 7 days. Share only with the person you want to invite.</p>'; $('familyInviteLink').value=link;void renderInvitations();}catch(e){showToast(e.message,true);}}
 async function copyInvite(){const link=$('familyInviteLink')?.value;if(!link)return;try{await navigator.clipboard.writeText(link);showToast('Invitation copied');}catch(e){$('familyInviteLink').select();showToast('Select and copy this invitation link');}}
 async function renderInvitations(){try{const {invites}=await api('invitations');if(!$('familyInvitations'))return;$('familyInvitations').innerHTML=invites.filter(i=>!i.used&&i.expires>Date.now()).map(i=>`<div class="family-person"><span>${i.role==='viewer'?'Read only':'Member'} invite<small>Expires ${new Date(i.expires).toLocaleDateString()}</small></span><button class="btn sm grey" onclick="RoomioFamily.revoke('${i.id}')">Revoke</button></div>`).join('')||'<p class="finehint">No active invitations.</p>';}catch(e){if($('familyInvitations'))$('familyInvitations').textContent=e.message;}}
 async function revoke(id){try{await api('revoke',{id});void renderInvitations();}catch(e){showToast(e.message,true);}}
 async function member(id,role,active){try{apply(await api('member',{id,role,active}));renderSettings();}catch(e){showToast(e.message,true);renderSettings();}}
 function review(){const el=$('familyReviewBody');el.innerHTML=queue.map((op,index)=>`<div class="card"><b>${op.blocked?'Needs review':'Waiting to sync'}</b><p class="finehint">${esc(op.error||'This device has kept this change until the family server confirms it.')}</p>${op.changes.map(c=>`<div class="family-change"><b>${esc(c.path)}</b><small>Was: ${esc(JSON.stringify(c.before))}</small><small>Your change: ${esc(JSON.stringify(c.value))}</small></div>`).join('')}<button class="btn grey block" onclick="RoomioFamily.discard(${index})">Keep shared version · discard this draft</button></div>`).join('')||'<p class="finehint">All household changes are confirmed.</p>';openSheet('familyReview');}
 function discard(index){if(busy)return showToast('Wait for the current save',true);if(!confirm('Discard this unsent change and keep the shared version?'))return;try{const next=queue.slice();next.splice(index,1);persist(next);queue=next;DB=overlay(observed.server);observed.data=copy(editableData(DB));renderAll();status();review();void flush();}catch(e){showToast(e.message,true);}}
 async function activity(){try{const result=await api('activity');$('familyActivityBody').innerHTML=result.activity.map(a=>`<div class="family-person"><span><b>${esc(DB.members[a.actor]?.name||'Former member')}</b><small>${esc(new Date(a.at).toLocaleString())}</small>${[...new Set(a.changes.map(c=>c.path.split('/')[0]))].map(k=>esc(k)).join(' · ')}</span></div>`).join('')||'<div class="expense-empty"><h3>A fresh start</h3><p>Confirmed household changes appear here.</p></div>';openSheet('familyActivity');}catch(e){showToast(e.message,true);}}
 function setupDOM(){void window.OurHouseApp?.boot();
  ['signinScreen','sitePicker','nameGate','sheet-sabha','sabhaDeclineModal','sheet-vrat','sheet-copyDishes','sheet-notif'].forEach(id=>$(id)?.remove());
  document.querySelectorAll('[onclick*="Sabha"],[onclick*="Vrat"],[onclick*="copyDishes"],[onclick*="switchSite"]').forEach(el=>el.remove());
  $('signinNote')?.remove();document.querySelector('.signin-note')?.remove();$('dName').placeholder='e.g. Tomato pasta';$('sheet-howitworks')?.remove();
  const gateEl=document.createElement('section');gateEl.id='familyGate';gateEl.setAttribute('aria-label','Family account setup');document.body.append(gateEl);
  const statusEl=document.createElement('div');statusEl.id='familyStatus';statusEl.setAttribute('role','status');statusEl.setAttribute('aria-live','polite');document.querySelector('#screen-home .lheader').append(statusEl);
  const count=document.createElement('div');count.id='familyMemberCount';count.className='family-meta';document.querySelector('#screen-home .lheader').append(count);
  for(const [id,title,body] of [['familyReview','Unsent changes','familyReviewBody'],['familyActivity','Household activity','familyActivityBody'],['familyChores','This week’s chores','familyChoresBody']]){const el=document.createElement('div');el.className='sheet';el.id='sheet-'+id;el.setAttribute('aria-hidden','true');el.innerHTML=`<div class="grab"></div><div class="shead"><h3>${title}</h3><button class="btn sm grey" onclick="closeAllSheets()">Done</button></div><div class="sbody" id="${body}"></div>`;document.body.append(el);}
  $('sheet-settings').querySelector('.sbody').innerHTML='<div id="familySettingsBody"></div>';
  const drawer=document.querySelector('.drawer-nav');drawer.querySelectorAll('#dnav-home,#dnav-week,#dnav-grocery,[onclick*="openExpenses"],[onclick*="openNotifCenter"]').forEach(el=>el.remove());const recipes=$('dnav-dishes');if(recipes)recipes.innerHTML=icon('book')+'Recipes';const choresButton=drawer.querySelector('[onclick*="openDutiesSheet"]');if(choresButton){choresButton.innerHTML=icon('broom')+'Chores';choresButton.setAttribute('onclick','closeDrawer();RoomioFamily.chores()');}const pulse=drawer.querySelector('[onclick*="openIntelligenceSheet"]');if(pulse)pulse.innerHTML=icon('sparkles')+'Household pulse';drawer.insertAdjacentHTML('beforeend','<button class="drawer-item" onclick="closeDrawer();RoomioFamily.activity()"><span data-icon="clipboard"></span>Household activity</button>');
  drawer.insertAdjacentHTML('beforeend','<button class="drawer-item" onclick="OurHouseGuide.open()"><span class="di-ic" data-icon="book"></span>User guide</button>');
  drawer.insertAdjacentHTML('beforeend','<button class="drawer-item" onclick="OurHouseMaintenance.open()"><span class="di-ic" data-icon="sparkles"></span>AI app care</button>');
  document.querySelector('.home-shortcuts').innerHTML=`<button class="home-shortcut plan" onclick="openSuggest()"><span class="hs-label">Meals made easier</span><b>Plan a week</b><span class="hs-sub" id="aiCardSub">Pantry & portion aware</span></button><button class="home-shortcut" onclick="openExpenses()"><span class="hs-label">Money, together</span><b>Shared expenses</b><span class="hs-sub">Groups, receipts & settle up</span></button>`;
  document.querySelectorAll('[onclick*="openSabha"],[onclick*="openVrat"]').forEach(el=>el.remove());
  document.querySelectorAll('input,textarea,select').forEach(el=>el.style.fontSize='16px');
 }
 async function boot(){try{appearance(localStorage.getItem('roomio.appearance')||'system',false);}catch{}setupDOM();mode='local';DB=freshDB();DB.settings.sattvik=false;firstSyncDone=false;authOk=false;gate('restoring');$('splash')?.remove();
  try{inviteToken=new URLSearchParams(location.hash.slice(1)).get('join')||sessionStorage.getItem('roomio.pending-invite')||'';if(inviteToken)sessionStorage.setItem('roomio.pending-invite',inviteToken);}catch{}
  try{if(window.OurHouseAuth)await window.OurHouseAuth.ready;const result=await api('session');if(inviteToken){try{inviteInfo=await api('invite-info',{token:inviteToken});}catch(e){if(e.status!==401){inviteToken='';inviteInfo=null;sessionStorage.removeItem('roomio.pending-invite');history.replaceState(null,'',location.pathname+location.search);showToast(e.message,true);}}}apply(result,true);window.OurHouseMetrics?.startup();void flush();}catch(e){gate(e.status===401?'signin':'restore-error',e.status===401?'':e.message);}
  poller?.stop?.();poller=window.OurHouseSync?.start(poll);window.addEventListener('online',()=>{void flush();});
 }
 async function demo(){return formAction(async()=>{apply(await api('demo',{}),true);goTo('home');});}
 function appearance(value,persistChoice=true){value=['system','light','dark'].includes(value)?value:'system';document.documentElement.dataset.appearance=value;const dark=value==='dark'||value==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.style.colorScheme=dark?'dark':'light';document.querySelector('meta[name="theme-color"]')?.setAttribute('content',dark?'#101B2B':'#EBF2F8');if(persistChoice)try{localStorage.setItem('roomio.appearance',value);}catch{showToast('Appearance changed for this session; the device could not save it.',true);}}
 function chores(){renderFamilyChores();openSheet('familyChores');}
 async function deleteAccount(){if(busy||queue.length){showToast('Sync or review all unsent changes before deleting your account.',true);return;}const owner=session?.house?.owner===session?.user.id;const confirmation=prompt(owner?'This permanently deletes your OurHouse account, the entire household and all family records and receipts. Other members lose this household. Export a backup first. Type the household name to confirm:':'This deletes your OurHouse account and family membership. Shared household records and their financial history remain. Type DELETE to confirm:');if(confirmation===null)return;try{await api('delete-account',{confirmation});try{await personalPhotoStore('delete',personalPhotoScope());}catch{}clearFamilyViews();window.OurHouseAuth?.enabled?OurHouseAuth.signOut():window.OurHouseTest?OurHouseTest.signOut():location.assign('/signout-with-chatgpt?return_to=%2F');}catch(e){showToast(e.message,true);}}
function lockView(){clearFamilyViews();session=null;observed=null;queue=[];DB=freshDB();authOk=false;firstSyncDone=false;myUid=null;siteId=null;myRole=null;document.body.classList.add('family-gated');if($('familyGate')){$('familyGate').hidden=false;$('familyGate').replaceChildren();}}
 return {lockView,deleteAccount,boot,api,gate,getDiet,chooseDiet,changeDiet,authenticate,create,join,logout,save,demo,chores,appearance,newInvite,copyInvite,revoke,member,review,discard,activity,renderInvitations,flush,poll,changes,getSession:()=>session,getQueue:()=>copy(queue)};
})();
window.RoomioFamily=RoomioFamily;
// Reuse kitchen and ledger domain functions, with family-scoped identity and persistence.
getConfig=()=>null;
saveLocal=()=>RoomioFamily.save();
localDataKey=()=> 'roomio.family.data:'+myUid+':'+siteId;
effectiveRole=()=>authOk?myRole:null;
isOwner=()=>RoomioFamily.getSession()?.house?.owner===myUid&&!!myUid;
isAdmin=()=>effectiveRole()==='admin';
canEdit=()=>authOk&&['admin','editor'].includes(effectiveRole());
canManage=()=>canEdit();
expenseCanEdit=()=>canEdit();
expenseReceiptToken=async()=> 'session-cookie';
expenseWriteHint=()=> 'Read only members can review expenses. Ask your family admin for Member access to make changes.';
personalPhotoScope=()=>myUid?'roomio-account:'+myUid:'';
signOutNow=()=>RoomioFamily.logout();
renderPlaceSwitch=()=>{}; renderPlacePanel=()=>{};renderAccessPanel=()=>{};
renderSabhaHomeCard=()=>{};renderSabhaSheet=()=>{};renderGooglePrompt=()=>{};renderNamePrompt=()=>{};
nextVratSoon=()=>null;
openSabhaSheet=()=>{};openVratSheet=()=>{};toggleVrat=()=>{};
renderNotifCard=()=>{};scheduleGuardianCheck=()=>{};
checkWeekMilestone=()=>{};
notifyHouse=async()=>({error:'preview_only',sent:0});
openNotifCenter=()=>RoomioFamily.activity();
showPendingReview=()=>RoomioFamily.review();
sevakAskAI=async()=>sevakLog('💬','I can help with the household actions below. Household AI chat and background voice access are not connected. AI app care checks technical faults separately.',false,'assistant');
const originalDbSetDirect=dbSetDirect,originalDbUpdateDirect=dbUpdateDirect;
dbSetDirect=(path,value)=>{if(!canEdit())return showToast('Read only access cannot change household records',true);if(path.startsWith('members/'))return showToast('Manage family access in Settings',true);return originalDbSetDirect(path,value);};
dbUpdateDirect=pairs=>{if(!canEdit())return showToast('Read only access cannot change household records',true);if(Object.keys(pairs).some(p=>p.startsWith('members/')))return showToast('Manage family access in Settings',true);for(const [path,value] of Object.entries(pairs))setValueAt(DB,path,value);saveLocal();renderAll();};
const originalSaveExpense=queueExpenseChange;
queueExpenseChange=(...args)=>{if(!canEdit())throw Error(expenseWriteHint());return originalSaveExpense(...args);};
const originalOpenSheet=openSheet;
openSheet=name=>{if(['sabha','vrat'].includes(name))return;originalOpenSheet(name);};
renderSettings=function(){
 const session=RoomioFamily.getSession(),el=$('familySettingsBody');if(!el||!session?.house)return;
 const memberRows=Object.entries(DB.members||{}).map(([id,m])=>`<div class="family-person"><span class="family-avatar">${esc(m.name[0])}</span><span><b>${esc(m.name)}</b><small>${id===session.house.owner?'Owner · full access':m.active?(m.role==='editor'?'Member':m.role==='admin'?'Admin':'Read only'):'Access removed'}</small></span>${isAdmin()&&id!==session.house.owner?`<select aria-label="Access for ${esc(m.name)}" onchange="RoomioFamily.member('${id}',this.value,true)"><option value="editor" ${m.role==='editor'?'selected':''}>Member</option><option value="viewer" ${m.role==='viewer'?'selected':''}>Read only</option>${isOwner()?`<option value="admin" ${m.role==='admin'?'selected':''}>Admin</option>`:''}</select>${m.active?`<button class="btn sm grey" onclick="if(confirm('Remove this person’s access? Expense history stays.'))RoomioFamily.member('${id}','${m.role}',false)">Remove</button>`:`<button class="btn sm tint" onclick="RoomioVault.refreshAccess('${id}').catch(e=>showToast(e.message,true))">Restore</button>`}`:''}</div>`).join('');
 el.innerHTML=`<div class="family-settings-identity"><span class="klabel">Your private household</span><h2>${esc(siteName)}</h2><p class="finehint">${RoomioRecipes.diets[RoomioFamily.getDiet()].label} kitchen</p><p>${esc(session.user.name)} · ${isOwner()?'Owner':myRole==='editor'?'Member':myRole==='admin'?'Admin':'Read only'}</p></div><button class="btn tint block" style="margin-bottom:16px" onclick="OurHouseGuide.open()">Interactive user guide</button><details class="settings-group"><summary><b>Family & invitations</b></summary><div class="settings-group-body">${memberRows}${isAdmin()?`<label class="family-field">Invite with access<select id="familyInviteRole"><option value="editor">Member · edits household lists and expenses</option><option value="viewer">Read only · reviews household data</option></select></label><button class="btn primary block" onclick="RoomioFamily.newInvite()">Invite a family member</button><div id="familyInviteResult"></div><div id="familyInvitations"></div>`:''}</div></details><details class="settings-group"><summary><b>Meals & money</b></summary><div class="settings-group-body">${isAdmin()?`<label class="family-field">Kitchen mode<select id="familyDietSetting" onchange="RoomioFamily.changeDiet(this.value)">${Object.entries(RoomioRecipes.diets).map(([id,d])=>`<option value="${id}" ${id===RoomioFamily.getDiet()?'selected':''}>${d.label}</option>`).join('')}</select></label><p class="finehint">${RoomioRecipes.diets[RoomioFamily.getDiet()].description} Existing recipes are kept for editing when they don’t match.</p><div class="togglerow"><span>People to cook for</span><button class="btn grey" onclick="bumpHousehold(-1)">−</button><b id="hhSize">${settings().people}</b><button class="btn grey" onclick="bumpHousehold(1)">+</button></div><label class="family-field">Display currency<input id="currencyInput" maxlength="5" value="${esc(settings().currency)}" onchange="dbSet('settings/currency',this.value.trim()||'C$')"></label><div class="togglerow"><span>Keep grocery needs in sync with meal plans</span><label class="switch"><input type="checkbox" ${settings().autoGrocery?'checked':''} onchange="dbSet('settings/autoGrocery',this.checked)"><span class="knob"></span></label></div>`:'<p class="finehint">Your admin manages portion defaults and household settings.</p>'}<button class="btn tint block" onclick="openWaterBillSheet()">Split a water bill by residency days</button><button class="btn grey block" onclick="openSheet('bills');renderBillsSheet()">Shopping bill history</button></div></details><details class="settings-group" id="familyNotifications"><summary><b>Install & notifications</b></summary><div class="settings-group-body">${window.OurHouseApp?.panel()||''}</div></details>${window.OurHouseMaintenance?.panel()||''}<details class="settings-group"><summary><b>This device & data</b></summary><div class="settings-group-body"><label class="family-field">Appearance<select id="familyAppearance" onchange="RoomioFamily.appearance(this.value)"><option value="system" ${document.documentElement.dataset.appearance==='system'?'selected':''}>Follow phone</option><option value="light" ${document.documentElement.dataset.appearance==='light'?'selected':''}>Light</option><option value="dark" ${document.documentElement.dataset.appearance==='dark'?'selected':''}>Dark</option></select></label><p class="finehint">One OurHouse palette, with light and dark modes.</p><button class="btn grey block" onclick="RoomioFamily.review()">Review unsent changes</button><button class="btn grey block" onclick="exportData()">Export readable family backup</button><p class="finehint">OurHouse is an early access web app with private family invitations. Household AI chat and Siri are not connected. AI app care uses technical checks only. Background family updates are optional in Settings. Scheduled reminders are still in development.</p></div></details><p class="finehint"><a href="/privacy">Privacy, storage limits & account recovery</a></p><button class="btn grey block" onclick="RoomioFamily.deleteAccount()">Delete my OurHouse account</button><button class="btn red block" onclick="RoomioFamily.logout()">Sign out</button>`;
 void window.OurHouseApp?.mount();void window.OurHouseMaintenance?.mount();if(isAdmin())void RoomioFamily.renderInvitations();
};
renderHome=function(){
 if(!firstSyncDone)return;const active=Object.values(DB.members||{}).filter(m=>m.active),{key,data}=getWeek(0),dk=todayDayKey(),day=data[dk]||{},ids=dayDishIds(data,dk);
 $('todayEyebrow').textContent=new Date().toLocaleDateString(undefined,{weekday:'short',day:'numeric',month:'short'});$('homeTitle').textContent=siteName;
 renderDarshan();syncDrawerState();$('heroPeople').textContent=peopleFor(day)+' portions';$('heroEyebrow').textContent='On the menu today';$('heroTitle').textContent=ids.length?ids.map(id=>DB.dishes[id].name).join(' · '):'What’s for dinner?';$('heroSub').textContent=day.cooked?'Cooked · pantry updated':ids.length?'Your family’s plan is ready':'A small plan makes the evening easier.';
 $('heroActions').innerHTML=canEdit()?ids.length?(day.cooked?'<span class="family-cooked">✓ Cooked</span>':`<button class="btn solid" onclick="event.stopPropagation();markCooked('${key}','${dk}')">Mark cooked</button>`):`<button class="btn solid" onclick="event.stopPropagation();openPicker('${key}','${dk}','Today')">Plan tonight</button>`:'';
 $('rateSlot').innerHTML=Object.keys(DB.dishes).length?'':`<div class="family-welcome"><span class="klabel">Start with what you already do</span><h2>A home that runs together.</h2><p>Add your recipes and pantry staples. Invite ${active.length===1?'your family':'another family member'} when you’re ready.</p><div class="frow"><button class="btn primary" onclick="openDishEditor(null)">Add a recipe</button><button class="btn grey" onclick="openSheet('settings')">Invite family</button></div></div>`;
 const low=lowItems();$('alertSlot').innerHTML=low.length?`<button class="alertrow" onclick="filterLowAndGo()"><span>${icon('pantry')}</span><span><b>${low.length} staple${low.length===1?'':'s'} running low</b><small>${low.slice(0,3).map(p=>esc(p.name)).join(', ')}</small></span><span>›</span></button>`:'';
 $('forecastSlot').innerHTML='';$('festivalSlot').innerHTML='';$('googlePromptSlot').innerHTML='';$('namePromptSlot').innerHTML='';$('intelligenceSlot').innerHTML='';renderDutiesSlot();
};
exportData=()=>{if(!confirm('This exports a readable copy of your family data. Keep the file private; anyone with it can read it. Continue?'))return;const blob=new Blob([JSON.stringify({app:'OurHouse',exportedAt:new Date().toISOString(),household:siteName,data:DB},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='ourhouse-backup-'+ymd(new Date())+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
importData=()=>showToast('Bulk restore is not enabled in this family prototype. Your current records stay protected.',true);
// Vegetarian policy is always enforced; remove legacy fasting UI from generated rows.
autoFarali=()=>false;
const oldRenderWeek=renderWeek,oldRenderDishes=renderDishes;
renderWeek=()=>{oldRenderWeek();document.querySelectorAll('.vratbtn,.vrattag').forEach(e=>e.remove());};
renderDishes=()=>{oldRenderDishes();document.querySelectorAll('[onclick*="Farali"]').forEach(e=>e.remove());};

renderCopyDishesButton=()=>{ const el=$('copyDishesSlot');if(el)el.innerHTML='<p class="finehint" style="text-align:center;margin-top:16px">Private recipe library · shared only with your household</p>'; };
renderDarshan=()=>{const el=$('darshanSlot');if(!el)return;ensurePersonalPhoto();const {scope,url,busy,error,loaded}=personalPhoto;const signature=JSON.stringify([scope,url,busy,error,loaded]);if(el.dataset.personalPhoto===signature)return;el.dataset.personalPhoto=signature;el.innerHTML=url?`<div class="personal-photo-frame"><img class="family-cover" src="${esc(url)}" alt="Your personal cover photo"></div><div class="personal-photo-controls"><span class="photo-note">Private to you · on this device</span><button class="btn sm grey" onclick="adjustHomePhoto()" ${busy?'disabled':''}>Adjust</button><button class="btn sm grey" onclick="chooseHomePhoto()" ${busy?'disabled':''}>Change</button><button class="btn sm grey" onclick="removeHomePhoto()" ${busy?'disabled':''}>Remove</button></div>`:`<button class="personal-photo-empty family-photo-add" onclick="chooseHomePhoto()" ${busy?'disabled':''}>${icon('camera')}<span>${busy?'Opening your photo…':'Add your own cover photo'}</span></button>`;if(error)el.insertAdjacentHTML('beforeend',`<p class="finehint" role="alert">${esc(error)}</p>`);};

const oldSnapshot=intelligenceSnapshot;
intelligenceSnapshot=()=>{const data=oldSnapshot();delete data.sabha;return data;};
sabhaEvent=()=>({date:ymd(new Date()),title:''});sabhaResponses=()=>({});
renderIntelligenceSheet=()=>{const el=$('intelligenceBody');const x=householdIntelligence;if(!x){el.innerHTML='<p class="finehint">Reading meal and pantry signals…</p>';scheduleHouseholdIntelligence();return;}el.innerHTML=`<div class="family-welcome"><span class="klabel">Household pulse</span><h2>${esc(x.state)}</h2><p>${esc(x.brief)}</p></div><p class="finehint">Computed on this device from meals, pantry and chores. Suggestions require your action; this prototype does not auto-repair records.</p>${x.recommendations.filter(r=>r.action!=='open_sabha').map(r=>`<div class="card" style="padding:18px;margin:12px 0"><b>${esc(r.title)}</b><p class="finehint">${esc(r.detail)}</p><p class="finehint">${esc(r.evidence)}</p>${r.action!=='none'?`<button class="btn tint" onclick="intelligenceAct('${r.action}')">${esc(intelligenceActionLabel(r.action))}</button>`:''}</div>`).join('')}`;};
openIntelligenceSheet=()=>{renderIntelligenceSheet();openSheet('intelligence');};
const originalLocalCommand=runSevakLocalCommand;
runSevakLocalCommand=text=>{if(/sabha|meetup|rsvp|prayer|darshan|repair|fix duplicate|link.*library/i.test(text)){sevakLog('💬','OurHouse focuses on your household’s meals, lists, chores and expenses. Data conflicts are reviewed by your family.',false,'assistant');return true;}return originalLocalCommand(text);};

applyPlaceIdentity=()=>RoomioFamily.appearance(document.documentElement.dataset.appearance||'system',false);
// Pantry receipt OCR runs on this device; every product remains an editable review.
let familyReceiptJob=null,familyReceiptContext=null,receiptPreferenceActor='',pendingReceiptConsent=null;const familyReceiptCache=new Map();
function receiptPreference(){try{return localStorage.getItem('ourhouse.receipt-reader:'+myUid)||'';}catch{return '';}}
function restoreReceiptPreference(){if(!myUid||receiptPreferenceActor===myUid)return;receiptPreferenceActor=myUid;if($('receiptUseAI'))$('receiptUseAI').checked=receiptPreference()!=='local-v1';}
function answerReceiptConsent(allow,remember=true){
 const pending=pendingReceiptConsent;if(!pending)return;pendingReceiptConsent=null;$('receiptConsentDialog')?.close();
 const current=pending.actor===myUid&&pending.house===siteId;if(current){$('receiptUseAI').checked=!!allow;if(remember)try{localStorage.setItem('ourhouse.receipt-reader:'+myUid,allow?'allow-v1':'local-v1');}catch{}}
 pending.resolve(current&&!!allow);
}
async function chooseReceiptAI(){
 const input=$('receiptUseAI');if(!input||!myUid)return false;
 if(input.checked&&receiptPreference()!=='allow-v1'){
  if(pendingReceiptConsent)return pendingReceiptConsent.promise;
  let resolve;const promise=new Promise(done=>resolve=done);pendingReceiptConsent={actor:myUid,house:siteId,resolve,promise};$('receiptConsentDialog').showModal();return promise;
 }
 try{localStorage.setItem('ourhouse.receipt-reader:'+myUid,input.checked?'allow-v1':'local-v1');}catch{}
 return input.checked;
}
const familyScripts=new Map();
loadScript=src=>{if(familyScripts.has(src))return familyScripts.get(src);const promise=new Promise((resolve,reject)=>{const s=document.createElement('script'),timer=setTimeout(()=>{s.remove();reject(Error('The scanner download timed out. Try again.'));},15000);s.src=src;s.onload=()=>{clearTimeout(timer);resolve();};s.onerror=()=>{clearTimeout(timer);s.remove();reject(Error('The scanner could not download. Check your connection.'));};document.head.append(s);});familyScripts.set(src,promise);promise.catch(()=>familyScripts.delete(src));return promise;};
getGeminiKey=()=>'';
function closeReceiptTextView(){const view=$('receiptTextView');if(view?.open)view.close();$('receiptTextPhoto')?.removeAttribute('src');$('receiptTextOriginal')?.removeAttribute('href');$('receiptTextTranscript')?.replaceChildren();}
function clearReceiptDraft(){closeReceiptTextView();$('receiptOriginalQuick')?.removeAttribute('href');if(familyReceiptContext?.photoUrl)URL.revokeObjectURL(familyReceiptContext.photoUrl);familyReceiptContext=null;scanReview=null;for(const id of ['scanReviewList','scanReceiptDetails'])$(id)?.replaceChildren();}
function cancelFamilyReceipt(keepCache=false){answerReceiptConsent(false,false);familyReceiptJob?.controller.abort();familyReceiptJob=null;clearReceiptDraft();if(!keepCache){familyReceiptCache.clear();receiptPreferenceActor='';if($('receiptUseAI'))$('receiptUseAI').checked=false;}}
function stopReceiptReading(){cancelFamilyReceipt(true);closeAllSheets();showToast('Scan cancelled. No stock changed.');}
function rereadReceiptLocally(){const ctx=familyReceiptContext;if(!ctx||ctx.actor!==myUid||ctx.house!==siteId||!canEdit())return;const file=ctx.file;familyReceiptCache.clear();$('receiptUseAI').checked=false;return openReceiptScan({target:{files:[file],value:''}});}
async function receiptAISection(photo,job,band,readerLane,onProgress){
 const headers=await window.OurHouseAuth?.headers?.();
 if(job.actor!==myUid||job.house!==siteId||job.controller.signal.aborted)throw Error('Your account changed. Scan again.');
 const metadata={actor:job.actor,house:job.house,consent:'cloudflare-receipt-ai-v1',stream:true,productLabels:true,band,readerLane};
 const request=(body,contentType,extra={})=>ReceiptScanner.deadline(fetch('/api/secure/receipt-read',{
  method:'POST',credentials:'same-origin',headers:{...headers,...extra,'content-type':contentType},body,signal:job.controller.signal
 }),45000,job.controller.signal);
 let response=await request(photo,'image/jpeg',{'x-ourhouse-receipt':JSON.stringify(metadata)});
 if(response.status===403){
  const rejected=await response.clone().json().catch(()=>null);
  if(rejected?.error==='Open this request from OurHouse'){
   // Older edge versions require JSON during a rollout or rollback.
   const image=await ReceiptScanner.base64(photo,job.controller.signal);
   response=await request(JSON.stringify({...metadata,image}),'application/json');
  }
 }
 if(!response.ok){const data=await response.json();const error=Error(data.error||'Receipt AI is unavailable.');error.code=data.code;throw error;}
 if(!response.headers?.get('content-type')?.includes('application/x-ndjson'))return response.json();
 const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='',result=null;
 try{while(true){const {done,value}=await ReceiptScanner.deadline(reader.read(),45000,job.controller.signal,()=>void reader.cancel());if(done)break;buffer+=decoder.decode(value,{stream:true});if(buffer.length>60000)throw Error('Receipt AI response was too large.');let end;while((end=buffer.indexOf('\n'))>=0){const record=JSON.parse(buffer.slice(0,end));buffer=buffer.slice(end+1);if(record.type==='error')throw Error(record.error||'Receipt AI is unavailable.');if(record.type==='progress')onProgress?.(record.lines);if(record.type==='result')result=record;}}if(!result)throw Error('Receipt AI did not complete.');return result;}finally{await reader.cancel().catch(()=>{});}
}
openReceiptScan=async event=>{
 const file=event.target.files?.[0];event.target.value='';if(!file)return;if(window.OurHouseMaintenance?.allows('receipts')===false)return showToast('Receipt scanning is temporarily protected. Add stock manually until the health check passes.',true);if(!canEdit())return showToast('Member access is required to add stock.',true);
 const actor=myUid,house=siteId,useAI=await chooseReceiptAI();if(actor!==myUid||house!==siteId||!canEdit())return;cancelFamilyReceipt(true);const job={actor,house,ai:useAI,controller:new AbortController()};familyReceiptJob=job;let prepared,metricFailed=false;const metricStart=performance.now();
 const current=()=>familyReceiptJob===job&&!job.controller.signal.aborted&&myUid===job.actor&&siteId===job.house&&canEdit()&&$('sheet-receiptreading').getAttribute('aria-hidden')!=='true';
 openSheet('receiptreading');$('receiptReadProgress').textContent='Starting your receipt reader…';$('receiptReadPrivacy').textContent=job.ai?'Your receipt sections will be processed by Cloudflare AI. You’ll review every item before adding stock.':'Your photo stays on this device. Long receipts are read in overlapping sections. You’ll review every item before adding stock.';
 try{
  const importId=await ReceiptScanner.fingerprint(file,job.controller.signal),cacheKey=job.actor+':'+job.house+':'+importId+':'+job.ai;let document=familyReceiptCache.get(cacheKey);
  if(!current())return;
  if(document)document={...document,cached:true,elapsedMs:0};
  else {
   prepared=await OurHouseReceipts.prepare(file,job.controller.signal,{ai:job.ai});if(!current())return;
   let pages=[],fallbackWarning='';
   const readLocally=async (indices,onRead)=>{
    let libraryReady;
    const cores=navigator.hardwareConcurrency||2,memory=navigator.deviceMemory;
    const concurrency=indices.length>=4&&cores>=4&&(memory===undefined||memory>=4)?2:1;
    return OurHouseReceipts.readLocalSections(indices,{
     signal:job.controller.signal,concurrency,
     createWorker:async()=>{
      libraryReady??=ReceiptScanner.deadline(loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js'),16000,job.controller.signal);
      await libraryReady;
      if(!current())throw Error('Scan cancelled.');
      const creation=Tesseract.createWorker('eng');
      const worker=await ReceiptScanner.deadline(creation,20000,job.controller.signal).catch(error=>{
       void creation.then(lateWorker=>lateWorker.terminate()).catch(()=>{});
       throw error;
      });
      if(!current()){await worker.terminate();throw Error('Scan cancelled.');}
      try{if(worker.setParameters)await worker.setParameters({preserve_interword_spaces:'1',tessedit_pageseg_mode:'4',user_defined_dpi:'300'});}catch(error){await worker.terminate();throw error;}
      return worker;
     },
     preparePage:index=>{
      if(!current())throw Error('Scan cancelled.');
      return prepared.page(index);
     },
     readPage:async(worker,index,photo)=>{
      if(!current())throw Error('Scan cancelled.');
      const result=await ReceiptScanner.deadline(worker.recognize(photo,{}, {text:true,blocks:true}),45000,job.controller.signal,()=>void worker.terminate());
      if(!current())throw Error('Scan cancelled.');
      onRead?.(index,result.data);
      return result.data;
     },
     onProgress:(index,completed,total)=>{if(current())$('receiptReadProgress').textContent='Reading section '+(index+1)+' of '+prepared.plan.sections.length+' on this device… '+completed+' of '+total+' complete';}
    });
   };
   if(job.ai){
    let cursor=0,completed=0,limited=false;
    pages=new Array(prepared.plan.sections.length).fill(null);
    if(pages.length<=24){
     await Promise.all(Array.from({length:Math.min(4,pages.length)},async()=>{
      while(cursor<pages.length&&!limited&&current()){
       const i=cursor++;
       try{
        const photo=await prepared.page(i);
        if(limited||!current())return;
        const sectionResult=await receiptAISection(photo,job,OurHouseReceipts.sectionBand(prepared.plan.sections,i),i%2,lines=>{
         if(current())$('receiptReadProgress').textContent='Receipt AI · section '+(i+1)+' of '+pages.length+(lines?' · '+lines+' lines read…':' · reading…');
        });
        pages[i]={...sectionResult,section:prepared.plan.sections[i]};
        completed++;
        if(current())$('receiptReadProgress').textContent='Receipt AI read '+completed+' of '+pages.length+' sections…';
   }catch(error){
        if(error?.code==='AI_LIMIT'||error?.code==='RATE')limited=true;
       }
      }
     }));
    }
    if(!current())return;
    const missing=pages.map((page,i)=>page?null:i).filter(i=>i!==null);
    if(missing.length){
     fallbackWarning=missing.length+' of '+pages.length+' receipt sections needed on-device reading. Completed AI sections were kept. Compare the whole receipt before adding products.';
     const keep=(i,data)=>{
      const section=prepared.plan.sections[i],lines=OurHouseReceipts.receiptLines([{data,section}]).map(line=>line.text);
      if(lines.length)pages[i]={lines,section,native:true};
     };
     try{
      const read=await readLocally(missing,keep);if(!current())return;
      missing.forEach((i,n)=>{if(!pages[i])keep(i,read[n]);});
     }catch(error){if(!current())return;if(!pages.some(Boolean))throw error;}
     for(const i of missing)if(!pages[i])pages[i]={unread:true,section:prepared.plan.sections[i],lines:[]};
     if(pages.some(page=>page.unread))fallbackWarning='';
    }
   }
   if(!job.ai){
    const indices=prepared.plan.sections.map((_,i)=>i),read=await readLocally(indices);if(!current())return;
    pages=indices.map((i,n)=>({data:read[n],section:prepared.plan.sections[i]}));
   }
   if(!current())return;document=OurHouseReceipts.documentFrom(pages,{name:file.name||'receipt',mime:file.type||'image/jpeg',fingerprint:importId,...prepared.source},{ai:job.ai,elapsedMs:Math.round(performance.now()-metricStart)});if(fallbackWarning)document.warnings.unshift(fallbackWarning);
   if(!document.missingSections?.length){
    familyReceiptCache.set(cacheKey,document);while(familyReceiptCache.size>3)familyReceiptCache.delete(familyReceiptCache.keys().next().value);
   }
  }
  if(!current())return;const occurrences=new Map();scanReview=await Promise.all(document.items.map(async item=>{const source=JSON.stringify([normName(item.ocrName||item.receiptName||item.name),item.qty,item.unit,item.amount||'',item.itemNumber||'']),occurrence=(occurrences.get(source)||0)+1;occurrences.set(source,occurrence);const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(importId+':'+source+':'+occurrence));return {...item,receiptLineId:Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')};}));if(!current())return;familyReceiptContext={actor:job.actor,house:job.house,importId,file,document,photoUrl:URL.createObjectURL(file)};closeAllSheets();openScanReviewSheet();
 }catch(e){if(current()){metricFailed=true;closeAllSheets();void window.OurHouseMaintenance?.report('RECEIPT_SCAN');showToast(e.message||'Receipt could not be read. No stock changed.',true);}}
 finally{prepared?.release();if(familyReceiptJob===job)window.OurHouseMetrics?.measure('RECEIPT_SCAN',performance.now()-metricStart,metricFailed);if(familyReceiptJob===job)familyReceiptJob=null;}
};
function openReceiptTextView(){const ctx=familyReceiptContext;if(!ctx||ctx.actor!==myUid||ctx.house!==siteId||!ctx.photoUrl)return;const view=$('receiptTextView');$('receiptTextPhoto').src=ctx.photoUrl;$('receiptTextOriginal').href=ctx.photoUrl;$('receiptTextTranscript').textContent=ctx.document?.ocr?.text||'No text was recognized. You can still inspect the photo.';view.showModal();}
openScanReviewSheet=()=>{if(!scanReview)return;const ctx=familyReceiptContext,doc=ctx?.document;$('receiptOriginalQuick').href=ctx.photoUrl;$('scanReviewIntro').textContent=scanReview.length+' products found. Prices are separate from stock. Check the photo, correct quantities, and select what to add. Nothing changes until you confirm.'+(Object.values(DB.pantry||{}).some(p=>p._receiptOps?.[ctx?.importId])?' Some products from this photo were imported previously. Select only missing products; check any names that changed.':'');
 $('scanReceiptDetails').innerHTML=`${doc?.warnings.map(message=>`<p class="finehint" role="status">${esc(message)}</p>`).join('')||''}${!scanReview.length?'<p class="finehint" role="status">No clear products were found. Compare the recognized text with the photo and add missing products below.</p>':''}<details><summary>Photo & scan details</summary><img src="${esc(ctx?.photoUrl||'')}" alt="Receipt being reviewed" style="display:block;width:100%;max-height:420px;object-fit:contain;margin:12px 0"><p class="finehint">${doc?.engine==='cloudflare-receipt-ai'?'Read with Cloudflare receipt AI':doc?.engine==='mixed-receipt-readers'?'Read with receipt AI and on-device reading':'Read on this device'} in ${doc?.sections||1} sections. ${doc?.cached?'Previous scan reused on this device.':doc?.elapsedMs?'Finished in '+(doc.elapsedMs/1000).toFixed(1)+' seconds.':''} ${doc?.audit?.total?'Printed total: '+esc(doc.audit.total)+'. Extracted product amounts: '+esc(doc.audit.itemSum)+(Number(doc.audit.charges)?' plus deposits '+esc(doc.audit.charges):'')+(Number(doc.audit.discounts)?' minus discounts '+esc(doc.audit.discounts)+' = '+esc(doc.audit.netSum):'')+'.':''} ${doc?.audit?.productCount?(doc.audit.tillPositions!==undefined?'Printed till positions: '+doc.audit.productCount+'. Read positions: '+doc.audit.tillPositions+'.':'Printed units: '+doc.audit.productCount+'. Read units: '+doc.audit.packCount+'.'):''} OurHouse does not save the photo or raw scan text to household storage during pantry import.</p><button class="btn grey block" onclick="exportReceiptJSON()">Download photo & items as JSON</button><button class="btn grey block" style="margin-top:8px" onclick="rereadReceiptLocally()">Read again on this device</button><details><summary>All recognized text</summary><p class="finehint">Press and hold to select any words or numbers exactly as read.</p><button type="button" class="btn grey" onclick="copyReceiptScanText()">Copy all text</button><pre style="white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;user-select:text;-webkit-user-select:text">${esc(doc?.ocr.text||'')}</pre></details></details>`;
 renderScanReviewList();openSheet('scanreview');};
function addMissingReceiptItem(){if(!familyReceiptContext||!canEdit())return;if(scanReview.length>=500)return showToast('Review limit reached. Add further stock from Pantry.',true);scanReview.push({name:'',receiptName:'',section:'',qty:1,unit:'pcs',amount:'',quantityKnown:false,pick:false,raw:'Added during review',receiptLineId:crypto.randomUUID().replaceAll('-','')});renderScanReviewList();$('scanReviewList').querySelector('[aria-label="Product '+scanReview.length+'"]')?.focus();}
async function copyReceiptEvidence(value){if(!value)return showToast('No recognized text to copy.',true);try{await navigator.clipboard.writeText(value);showToast('Receipt text copied.');}catch{showToast('Press and hold the recognized text to select and copy it.',true);}}
function copyReceiptScanText(){const ctx=familyReceiptContext;if(!ctx||ctx.actor!==myUid||ctx.house!==siteId)return;void copyReceiptEvidence(ctx.document?.ocr?.text||'');}
function copySelectedReceiptText(){const ctx=familyReceiptContext;if(!ctx||ctx.actor!==myUid||ctx.house!==siteId)return;const transcript=$('receiptTextTranscript'),selection=window.getSelection();if(!selection||selection.isCollapsed||!transcript.contains(selection.anchorNode)||!transcript.contains(selection.focusNode))return showToast('Select a word or number in the recognized text first.',true);void copyReceiptEvidence(selection.toString());}
function copyReceiptLine(index){const ctx=familyReceiptContext;if(!ctx||ctx.actor!==myUid||ctx.house!==siteId||!Number.isInteger(index))return;void copyReceiptEvidence(scanReview?.[index]?.raw||'');}
async function exportReceiptJSON(){const ctx=familyReceiptContext;if(!ctx||ctx.actor!==myUid||ctx.house!==siteId)return;try{const image=await ReceiptScanner.base64(ctx.file);if(ctx!==familyReceiptContext||ctx.actor!==myUid||ctx.house!==siteId)return;const record={...ctx.document,items:scanReview.map(item=>({...item})),image:{mime:ctx.file.type||'image/jpeg',encoding:'base64',data:image}},blob=new Blob([JSON.stringify(record,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='ourhouse-receipt-scan.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch{showToast('Could not prepare the scan file. Your review is unchanged.',true);}}
function setReceiptSection(index,value){if(!scanReview?.[index]||!['','kitchen','household'].includes(value))return;scanReview[index].section=value;renderScanReviewList();$('scanReviewList').querySelector('[aria-label="Section '+(index+1)+'"]')?.focus();}
renderScanReviewList=()=>{
 const row=(it,i)=>`<div class="family-receipt-row"><label><input type="checkbox" ${it.pick?'checked':''} onchange="scanReview[${i}].pick=this.checked">Include product ${i+1}</label><div class="design-receipt-fields"><label class="family-field">Product name<input aria-label="Product ${i+1}" value="${esc(it.name)}" oninput="scanReview[${i}].name=this.value"></label><label class="family-field">Save in<select aria-label="Section ${i+1}" onchange="setReceiptSection(${i},this.value)"><option value="" ${!it.section?'selected':''}>${it.suggestedSection==='kitchen'?'Check for Pantry':'Choose section'}</option><option value="kitchen" ${it.section==='kitchen'?'selected':''}>Pantry</option><option value="household" ${it.section==='household'?'selected':''}>Household</option></select></label><label class="family-field">Stock quantity<input aria-label="Quantity ${i+1}" inputmode="decimal" value="${it.qty}" oninput="scanReview[${i}].qty=this.value"></label><label class="family-field">Measurement<select aria-label="Measurement ${i+1}" onchange="scanReview[${i}].unit=this.value">${ReceiptScanner.UNITS.map(u=>`<option ${it.unit===u?'selected':''}>${u}</option>`).join('')}</select></label><div class="design-receipt-price">Receipt amount: <b>${esc(it.amount||'Not read')}</b>Price only, not stock</div></div>${it.receiptName?`<p class="finehint">Receipt label: <b>${esc(it.receiptName)}</b>${it.nameSource==='receipt'?' · Kept as printed.':''}</p>`:''}${it.excludedFromPantry?`<p class="finehint">${it.exclusionReason==='non-stock'?'Gift cards and other non-stock purchases stay on the bill but are not added to Pantry.':'Meat or alcohol is left unassigned to the vegetarian Pantry.'}</p>`:''}${it.warning?`<p class="finehint" role="status">${esc(it.warning)}</p>`:''}<p class="finehint">${it.quantityDetail?esc(it.quantityDetail)+' · ':''}${it.quantitySource==='catalog'?'Suggested weight from the manufacturer.':it.quantityKnown?'Quantity read from the receipt or pack size — please verify.':'Quantity was not printed clearly. The 1 pcs below is a placeholder — correct it before selecting.'}</p><details><summary>Original receipt line</summary><button type="button" class="btn grey sm" onclick="copyReceiptLine(${i})">Copy line</button><p class="finehint" style="white-space:pre-wrap;user-select:text;-webkit-user-select:text">${esc(it.raw||'')}</p>${it.revisedLine?`<p class="finehint">Adjusted reading · ${esc(it.revisedLine)}</p>`:''}</details></div>`;
 $('scanReviewList').innerHTML=[['kitchen','Pantry'],['household','Household'],['','Choose a section']].map(([section,title])=>{const items=(scanReview||[]).map((it,i)=>({it,i})).filter(({it})=>(it.section||'')===section);return items.length?`<section class="receipt-review-group" aria-label="${title}"><h4>${title} <span>${items.length}</span></h4>${items.map(({it,i})=>row(it,i)).join('')}</section>`:'';}).join('');
};
addItemsToPantry=items=>{
 const ctx=familyReceiptContext;if(!ctx||ctx.actor!==myUid||ctx.house!==siteId||!canEdit())throw Error('Your account changed. Read this receipt again.');
 const valid=items.flatMap(item=>{if(!['kitchen','household'].includes(item.section))throw Error('Choose Pantry or Household for '+item.name+' before adding it.');return ReceiptScanner.normalize([item]).map(value=>({...value,section:item.section,receiptName:item.receiptName||item.name,receiptLineId:item.receiptLineId}));}),current=DB.pantry||{},next=JSON.parse(JSON.stringify(current));let added=0,topped=0,skipped=0;
 for(const item of valid){
  if(!/^[a-f0-9]{32,64}$/.test(item.receiptLineId||''))throw Error('Read this receipt again before importing.');
  const already=Object.values(current).some(p=>p._receiptOps?.[item.receiptLineId]||p._receiptOps?.[ctx.importId]&&[normName(item.name),normName(item.receiptName)].includes(normName(p.name))&&compatible(p.unit,item.unit));
  if(already){skipped++;continue;}
  let entry=Object.entries(next).find(([,p])=>normName(p.name)===normName(item.name)&&compatible(p.unit,item.unit)&&(p.section||(p.category==='Household'?'household':'kitchen'))===item.section);
  if(entry){const [,p]=entry,factor=['kg','L'].includes(p.unit)?1000:1;p.qty=Math.round(((Number(p.qty)||0)+toBase(item.qty,item.unit).q/factor)*1e6)/1e6;p._receiptOps={...p._receiptOps,[item.receiptLineId]:Date.now()};topped++;}
  else{const id=crypto.randomUUID().replaceAll('-',''),value={name:item.name,qty:item.qty,unit:item.unit,section:item.section},category=autoCat(item.name);next[id]={...value,category:item.section==='household'?'Household':category==='Household'?'Other':category,threshold:0,_receiptOps:{[item.receiptLineId]:Date.now()}};added++;}
 }
 if(!added&&!topped)return {added,topped,skipped};DB.pantry=next;try{saveLocal();}catch(e){DB.pantry=current;throw e;}return {added,topped,skipped};
};
applyScan=()=>{if(!scanReview)return;try{const selected=scanReview.filter(i=>i.pick);if(!selected.length)throw Error('Select at least one product');const {added,topped,skipped}=addItemsToPantry(selected);if(!added&&!topped)throw Error('These products were already imported. Select only missing products.');clearReceiptDraft();closeAllSheets();goTo('pantry');showToast(`${added+topped} products kept on this device · waiting for family confirmation${skipped?' · '+skipped+' already imported':''}`);}catch(e){showToast(e.message,true);}};
// A general household can use any recipe; suggestions remain pantry/portion aware.
Object.assign(DISH_TEMPLATES,{
 'tomato pasta':{emoji:'🍝',ing:[{name:'Pasta',qty:400,unit:'g'},{name:'Tomato',qty:600,unit:'g'},{name:'Onion',qty:1,unit:'pcs'},{name:'Olive oil',qty:2,unit:'tbsp'}]},
 'vegetable rice bowl':{emoji:'🥗',ing:[{name:'Rice',qty:400,unit:'g'},{name:'Mixed vegetables',qty:600,unit:'g'},{name:'Oil',qty:2,unit:'tbsp'}]},
 'chicken rice':{emoji:'🍗',ing:[{name:'Rice',qty:400,unit:'g'},{name:'Chicken',qty:600,unit:'g'},{name:'Onion',qty:1,unit:'pcs'}]},
 'oatmeal':{emoji:'🥣',ing:[{name:'Oats',qty:240,unit:'g'},{name:'Milk',qty:800,unit:'ml'},{name:'Banana',qty:2,unit:'pcs'}]}
});
// Reading the home screen never writes a rotation snapshot or needs Editor access.
allDutyParticipants=()=>[...Object.keys(DB.members||{}).filter(id=>DB.members[id].active),...Object.keys(extraPeople()).map(k=>'x:'+k)];
dutySnapshotOrder=()=>{const live=getRotationOrder(),saved=DB.duties?.weekSnapshots?.[weekKeyForDuties()];if(!saved)return live;const order=saved.filter(id=>live.includes(id));return [...order,...live.filter(id=>!order.includes(id))];};
applyDutyTrial=()=>{if(!canEdit()||!dutyTrialOrder?.length)return;const week=weekKeyForDuties(),before=dutySnapshotOrder();dbUpdate({['duties/weekSnapshots/'+week]:before,'duties/memberOrder':dutyTrialOrder});dutyTrialOrder=null;showToast('Rotation kept on this device · new order starts next week');renderDutiesSheetBody();};
updateNotifBell=()=>{const badge=$('notifBadge');if(badge)badge.style.display='none';const bell=$('notifBell');if(bell){bell.setAttribute('aria-label','Household activity');if(!bell.dataset.familyActivity){bell.innerHTML=icon('clipboard',20);bell.dataset.familyActivity='1';}}};
function renderFamilyChores(){const assignments=computeDutyAssignments(),week=weekKeyForDuties();$('familyChoresBody').innerHTML=Object.entries(assignments).map(([task,person])=>{const key=dishCreationId(task),done=DB.duties?.completions?.[week]?.[key];return `<div class="family-person"><span><b>${esc(task)}</b><small>${esc(dutyPersonName(person))} · ${done?'Completed':'This week'}</small></span>${canEdit()?`<button class="btn sm ${done?'grey':'tint'}" onclick="dbSet('duties/completions/${week}/${key}',${done?'null':`{at:Date.now(),by:myUid}`} );renderFamilyChores();renderDutiesSlot()">${done?'Undo':'Mark done'}</button>`:''}</div>`;}).join('')+`${canEdit()?'<button class="btn primary block" style="margin-top:18px" onclick="openDutiesSheet()">Manage names & rotation</button>':''}`;}
renderDutiesSlot=()=>{const el=$('dutiesSlot');if(!el)return;const assignments=computeDutyAssignments(),tasks=Object.keys(assignments),week=weekKeyForDuties(),done=tasks.filter(t=>DB.duties?.completions?.[week]?.[dishCreationId(t)]).length;el.innerHTML=`<button class="family-chore-card" onclick="RoomioFamily.chores()"><span>${icon('broom',22)}</span><span><b>Chores, shared fairly</b><small>${tasks.length?done+' of '+tasks.length+' done this week':'Set up a weekly rotation together'}</small></span><span>›</span></button>`;};
