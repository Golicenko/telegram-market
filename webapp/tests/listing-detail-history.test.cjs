const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../js/app.js'),'utf8');
function harness(){
 let now=1000,modal=false;const requests=[],restores=[];
 const state={currentView:'listing-detail',previousView:'market',selectedListing:{id:'A'},navigationVersion:1,navigationStack:[{view:'market',scrollY:40}]};
 const window={scrollY:120,setTimeout(){},scrollTo(value){window.scrollY=value.top;},AutoFlowDealConfirmation:{dismiss:()=>false}};
 const c={state,window,Date:{now:()=>now},primaryViews:new Set(['market','profile']),referralsPage:null,morePages:null,gameServices:null,
  document:{querySelector:()=>null},elements:{purchaseModal:{open:false}},accountSales:{dismiss:()=>false},vipPinning:{dismiss:()=>false},
  listingDetail:{dismiss:()=>modal,snapshot:()=>({photoIndex:1,otherScrollLeft:90}),restore:value=>restores.push(value)},
  renderListingPage(){},recordListingView(){},track(){},notify(){},requestAnimationFrame:fn=>fn(),
  api:{async request(url){requests.push(url);return {id:url.split('/').at(-1)};}},
  async navigate(view,options={}){if(['market','profile'].includes(view)&&!options.back)state.navigationStack=[];state.currentView=view;state.navigationVersion++;window.scrollY=0;},
 };
 vm.runInNewContext(source.slice(source.indexOf('function listingNavigationEntry'),source.indexOf('function renderListingPage')),c);
 vm.runInNewContext(source.slice(source.indexOf('async function goBack'),source.indexOf('function syncBackNavigation')),c);
 return {c,state,requests,restores,tick:()=>now+=500,modal:value=>modal=value};
}
test('A → B → C → Back → B → Back → A → catalogue, preserving each prior ID and scroll',async()=>{
 const h=harness();await h.c.openListingDetails('B');h.c.window.scrollY=230;await h.c.openListingDetails('C');
 assert.deepEqual(h.state.navigationStack.map(e=>e.view==='listing-detail'?e.listingId:e.view),['market','A','B']);
 await h.c.goBack();assert.equal(h.state.selectedListing.id,'B');assert.equal(h.c.window.scrollY,230);h.tick();
 await h.c.goBack();assert.equal(h.state.selectedListing.id,'A');assert.equal(h.c.window.scrollY,120);h.tick();
 await h.c.goBack();assert.equal(h.state.currentView,'market');assert.equal(h.state.navigationStack.length,0);
 assert.equal(h.restores[0].photoIndex,1);assert.equal(h.restores[1].otherScrollLeft,90);
});
test('a failed Back read retains the target in history and never changes the selected listing',async()=>{
 const h=harness();await h.c.openListingDetails('B');h.c.api.request=async()=>{throw Error('offline');};
 await h.c.goBack();assert.equal(h.state.selectedListing.id,'B');assert.equal(h.state.navigationStack.at(-1).listingId,'A');
});
test('a late response cannot reopen a listing after navigating to another tab',async()=>{
 const h=harness();let resolve;h.c.api.request=()=>new Promise(r=>resolve=r);
 const opening=h.c.openListingDetails('B');await h.c.navigate('profile');resolve({id:'B'});
 assert.equal(await opening,false);assert.equal(h.state.currentView,'profile');assert.equal(h.state.selectedListing.id,'A');
});
test('the latest requested listing wins even when responses arrive out of order',async()=>{
 const h=harness();let resolve;h.c.api.request=url=>url.endsWith('/B')?new Promise(r=>resolve=r):Promise.resolve({id:'C'});
 const old=h.c.openListingDetails('B');await h.c.openListingDetails('C');resolve({id:'B'});await old;
 assert.equal(h.state.selectedListing.id,'C');assert.equal(h.state.navigationStack.at(-1).listingId,'A');
});
test('Telegram Back closes fullscreen first without consuming listing history',async()=>{
 const h=harness();h.modal(true);await h.c.goBack();assert.equal(h.state.navigationStack.length,1);assert.equal(h.state.currentView,'listing-detail');
});
test('abandoned Back cannot put stale listing history back into a newly selected primary tab',async()=>{
 const h=harness();await h.c.openListingDetails('B');let resolve;h.c.api.request=()=>new Promise(r=>resolve=r);
 const back=h.c.goBack();await h.c.navigate('profile');resolve({id:'A'});await back;
 assert.equal(h.state.currentView,'profile');assert.equal(h.state.navigationStack.length,0);
});
for(const order of ['like-first','view-first'])test(`related car outside the cached catalog keeps server-confirmed like and monotonic views (${order})`,async()=>{
 const item={id:'only-in-detail',seller_id:'seller',likes_count:2,liked_by_me:false,views_count:0};let viewResponse,likeResponse;
 const state={currentView:'listing-detail',selectedListing:item,regular:[],unique:[],me:{user:{id:'buyer'}},serverAvailable:true,listingViewRequests:new Set(),listingLikeRequests:new Set()};
 const c={state,document:{querySelectorAll:()=>[]},CSS:{escape:String},renderListingPage(){},listingLikeButtons:()=>[],notify(){},reportClientError(_tag,error){throw error;},
  api:{request(url){return new Promise(resolve=>{if(url.endsWith('/view'))viewResponse=resolve;else likeResponse=resolve;});}}};
 vm.runInNewContext(source.slice(source.indexOf('function findListing'),source.indexOf('function listingNavigationEntry')),c);
 vm.runInNewContext(source.slice(source.indexOf('async function recordListingView'),source.indexOf('function listingLikeButtons')),c);
 vm.runInNewContext(source.slice(source.indexOf('function applyListingEngagement'),source.indexOf('function renderTraining')),c);
 const viewed=c.recordListingView(item.id),liked=c.toggleListingLike(item.id);
 assert.equal(item.liked_by_me,false,'Never an optimistic success before the server response');
 const view=()=>viewResponse({views_count:6,likes_count:2,liked_by_me:false});
 const like=()=>likeResponse({views_count:5,likes_count:3,liked_by_me:true});
 if(order==='like-first'){like();await liked;view();await viewed;}else{view();await viewed;like();await liked;}
 assert.equal(item.liked_by_me,true);assert.equal(item.likes_count,3);assert.equal(item.views_count,6);
});
