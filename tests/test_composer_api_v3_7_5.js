// 2026-12-20 • Check artwork fallback and metadata writes with synthetic identifiers.
/*
 * Composer API Browser v3.7.5 isolated integration tests.
 * Purpose: regression-test existing live-API behavior and Jellyfin 12.2
 *          Material UI Music/Artists navigation + removal/reinsertion.
 * Requirements: Node.js 18+; no npm packages and no Jellyfin connection.
 * Safety: read-only VM and fake DOM, no network or filesystem writes.
 * Run: node tests/test_composer_api_v3_7_5.js
 */
'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
class Node {
  constructor(tag) {
    this.tagName = tag.toUpperCase(); this.children = []; this.dataset = {};
    this.style = {}; this.attributes = {}; this.listeners = {};
    this.className = ''; this.id = ''; this.textContent = '';
    this.parentElement = null; this.hidden = false; this.scrollTop = 0;
    this.classList = {
      add: x => { this.className += ' ' + x; },
      remove: x => { this.className = this.className.split(' ').filter(y => y !== x).join(' '); },
      contains: x => this.className.split(' ').includes(x)
    };
  }
  get isConnected() { return this.tagName === 'BODY' || this.tagName === 'HEAD' || !!(this.parentElement && this.parentElement.isConnected); }
  appendChild(n) { if(n.parentElement) n.remove(); this.children.push(n); n.parentElement = this; return n; }
  replaceChildren(...nodes) { for (const n of this.children) n.parentElement = null; this.children = []; nodes.forEach(x => this.appendChild(x)); }
  setAttribute(k,v) { this.attributes[k]=String(v); }
  getAttribute(k) { return this.attributes[k] || ''; }
  addEventListener(k,f) { this.listeners[k] = f; }
  getClientRects() { return this.hidden ? [] : [1]; }
  insertAdjacentElement(pos,node) {
    assert.equal(pos,'afterend');
    assert.ok(this.parentElement,'cannot insert beside orphan');
    if (node.parentElement) node.remove();
    const ix = this.parentElement.children.indexOf(this);
    this.parentElement.children.splice(ix+1,0,node);
    node.parentElement = this.parentElement;
  }
  remove() { if(this.parentElement) this.parentElement.children.splice(this.parentElement.children.indexOf(this),1); this.parentElement=null; }
  closest(selector) {
    let node = this;
    if(selector[0] !== '#') return null;
    while(node) { if(node.id === selector.slice(1)) return node; node=node.parentElement; }
    return null;
  }
  focus() {}
  setSelectionRange() {}
  querySelector(selector) {
    if(selector.startsWith('.')) return find(this, n => n.classList.contains(selector.slice(1)));
    return null;
  }
}
function all(node,pred,list=[]) {
  if(pred(node)) list.push(node);
  for(const child of node.children) all(child,pred,list);
  return list;
}
function find(node,pred) { return all(node,pred)[0] || null; }
const head = new Node('head');
const body = new Node('body');
const document = {
  head, body, readyState:'complete',
  createElement: x => new Node(x),
  getElementById: x => find(body,n => n.id === x) || find(head,n => n.id === x),
  querySelectorAll: sel => {
    if(sel === 'a[href]') return all(body,n => n.tagName==='A' && !!n.getAttribute('href'));
    if(sel === 'button') return all(body,n => n.tagName==='BUTTON');
    throw new Error('Unexpected DOM selector: ' + sel);
  },
  addEventListener: () => {}
};
function make(parent,tag,label,klass='',href='') {
  const n=new Node(tag); n.textContent=label; n.className=klass;
  if(href) n.setAttribute('href',href);
  parent.appendChild(n); return n;
}
const menu = make(body,'div','');
// Synthetic library, album and person IDs use repeated hex pairs.
const musicHref='#/music?topParentId=f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1&collectionType=music';
const musicVideosHref='#/musicvideos?topParentId=f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2&collectionType=musicvideos';
const legacyMusic=make(menu,'a','Music','lnkMediaFolder navMenuOption emby-button',musicHref);
legacyMusic.hidden=true;
const videos=make(menu,'a','Music Videos','MuiButtonBase-root MuiButton-root',musicVideosHref);
const modernMusic=make(menu,'a','Music','MuiButtonBase-root MuiButton-root MuiButton-textPrimary MuiButton-sizeMedium css-example',musicHref);
const tabs=make(body,'div','');
const artists=make(tabs,'button','Artists','MuiButtonBase-root MuiButton-root MuiButton-textInherit MuiButton-sizeLarge css-real-tab');
const cameronId = 'a1'.repeat(16);
const cameronArtistId = 'b1'.repeat(16);
const studioAlbumId = 'f3f3f3f3f3f3f3f3f3f3f3f3f3f3f3f3';
const secondAlbumId = 'f4f4f4f4f4f4f4f4f4f4f4f4f4f4f4f4';
const composerId = 'f5f5f5f5f5f5f5f5f5f5f5f5f5f5f5f5';
const people = Array.from({length:550},(_,n)=>({
  Id:n===0?composerId:n===4?cameronId:(n+1).toString(16).padStart(32,'0'),
  Name:n===0?'3 Sample Voices':n===1?'Casey Sample;Kim Example':n===2?'Kim Example':n===3?';Riley Demo':n===4?'Cameron Studio':'Orphan Composer '+n,
  Overview:n===0?'An example artist':n===2?'Kim biography':'', ImageTags:n===0||n===2?{Primary:'x'}:n===4?{Primary:'cameron-person-pic'}:{}
}));
const requests=[];
const writes=[];
let remoteBiography='An example artist';
let virtualBackup={};
const pluginRecords={};
let injectedSaveFailure=null;
const audio=[
  {Id:'1'.repeat(32),Name:'Demo Single',Album:'Demo Single',AlbumId:'a'.repeat(32),AlbumPrimaryImageTag:'album-cover-a',IndexNumber:1,People:[{Name:'3 Sample Voices',Id:composerId,Type:'Composer'}]},
  {Id:'2'.repeat(32),Name:'First Song',Album:'Sample Album',AlbumId:'b'.repeat(32),AlbumArtists:[{Name:'3 Sample Voices',Id:'x'}],IndexNumber:3,People:[{Name:'3 Sample Voices',Id:composerId,Type:'Composer'}]},
  {Id:'3'.repeat(32),Name:'Another Song',Album:'Sample Album',AlbumId:'b'.repeat(32),AlbumArtists:[{Name:'3 Sample Voices',Id:'x'}],IndexNumber:8,People:[{Name:'3 Sample Voices',Id:composerId,Type:'Composer'}]},
  {Id:'4'.repeat(32),Name:'Casey and Kim',Album:'Collaborations',AlbumId:'c'.repeat(32),People:[{Name:'Casey Sample;Kim Example',Id:people[1].Id,Type:'Composer'}]},
  {Id:'5'.repeat(32),Name:'One Credit',Album:'Collaborations',AlbumId:'c'.repeat(32),People:[{Name:'Casey Sample;Kim Example',Id:people[1].Id,Type:'Composer'}]},
  {Id:'6'.repeat(32),Name:'Kim Solo',Album:'Solo Album',AlbumId:'d'.repeat(32),ImageTags:{Primary:'embedded-track-cover-d'},People:[{Name:'Kim Example',Id:people[2].Id,Type:'Composer'}]},
  {Id:'7'.repeat(32),Name:'Riley Song',Album:'Another Album',AlbumId:'e'.repeat(32),People:[{Name:';Riley Demo',Id:people[3].Id,Type:'Composer'}]},
  {Id:'a2'.repeat(16),Name:'Test Track One',Album:'First Album',AlbumId:studioAlbumId,AlbumArtists:[{Name:'Cameron Studio',Id:cameronArtistId}],People:[{Name:'Cameron Studio',Id:cameronId,Type:'Composer'}]},
  {Id:'a3'.repeat(16),Name:'Test Track Two',Album:'Second Album',AlbumId:secondAlbumId,AlbumArtists:[{Name:'Cameron Studio'}],People:[{Name:'Cameron Studio',Id:cameronId,Type:'Composer'}]}
];
const apiClient={
  getUrl:p=>'http://jellyfin.test/'+p,
  getCurrentUserId:()=> 'logged-in-user',
  getScaledImageUrl:(id,opts)=>'http://jellyfin.test/image/'+id+'?tag='+(opts.tag||''),
  serverId:()=> 'mockserver',
  ajax: async options => {
    writes.push(options);
    const requestUrl = new URL(options.url);
    const pathname=requestUrl.pathname;
    if (pathname === '/ComposerSharedMetadata/record') {
      assert.equal(options.type, 'PUT');
      if (injectedSaveFailure) { const e=injectedSaveFailure; injectedSaveFailure=null; throw e; }
      const key=requestUrl.searchParams.get('key');
      const body=JSON.parse(options.data);
      assert.equal(body.ExpectedRevision, pluginRecords[key]?.revision || 0);
      pluginRecords[key]={key,overview:body.Overview,name:body.Name,revision:body.ExpectedRevision+1,imageFile:body.ImageDataUrl ? 'saved.png' : ''};
      return null;
    }
    if (pathname.endsWith('/Images/Primary')) {
      assert.equal(pathname,'/Items/'+composerId+'/Images/Primary');
      assert.equal(options.contentType,'image/png');
      assert.equal(options.data,'FAKEBASE64');
      return null;
    }
    assert.fail('Never write to native Jellyfin item API: '+pathname);
    assert.equal(options.contentType,'application/json');
    const dto=JSON.parse(options.data);
    assert.equal(dto.Id,composerId);
    assert.equal(dto.Type,'Person');
    assert.ok(Array.isArray(dto.People),'full DTO must retain People');
    remoteBiography=dto.Overview;
    return null;
  },
  getJSON: async u=>{
    requests.push(u);
    const url=new URL(u);
    const i=Number(url.searchParams.get('StartIndex')||0), l=Number(url.searchParams.get('Limit')||200);
    if(url.pathname === '/ComposerSharedMetadata/records') return {schemaVersion:1,records:pluginRecords};
    if(url.pathname === '/ComposerSharedMetadata/image-data') return {imageDataUrl:'data:image/png;base64,FAKEBASE64'};
    if(url.pathname === '/Users/Me') return {Policy:{IsAdministrator:true}};
    if(url.pathname === '/Items/'+composerId) return {Id:composerId,Name:'3 Sample Voices',Type:'Person',Overview:remoteBiography,People:[],ImageTags:{Primary:'x'}};
    if(url.pathname === '/Items/'+ 'b'.repeat(32)) return {Id:'b'.repeat(32),Name:'Sample Album',Type:'MusicAlbum',ImageTags:{Primary:'album-cover-b-from-item'}};
    if(url.pathname === '/Items/'+ 'd'.repeat(32)) return {Id:'d'.repeat(32),Name:'Solo Album',Type:'MusicAlbum',ImageTags:{}};
    if(url.pathname === '/Items/'+ 'e'.repeat(32)) return {Id:'e'.repeat(32),Name:'Another Album',Type:'MusicAlbum',ImageTags:{}};
    if (url.pathname === '/Items/'+studioAlbumId || url.pathname === '/Items/'+secondAlbumId) return {Id:url.pathname.split('/').pop(),Type:'MusicAlbum',ImageTags:{},AlbumArtists:[{Name:'Cameron Studio',Id:url.pathname.endsWith(studioAlbumId)?cameronArtistId:''}]};
    if (url.pathname === '/Items/'+cameronArtistId) return {Id:cameronArtistId,Name:'Cameron Studio',Type:'MusicArtist',ImageTags:{Primary:'studio-artist-pic'}};
    if(url.pathname === '/Persons') {
      assert.equal(url.searchParams.get('PersonTypes'),'Composer');
      assert.equal(url.searchParams.get('UserId'),'logged-in-user');
      return {TotalRecordCount:550,Items:people.slice(i,i+l)};
    }
    if(url.pathname === '/Items') {
      if (url.searchParams.has('AlbumIds') || url.searchParams.has('ParentId')) {
        // A Jellyfin MusicAlbum may borrow artwork from an uncredited track.
        const albumId=url.searchParams.get('AlbumIds')||url.searchParams.get('ParentId');
        assert.equal(url.searchParams.get('IncludeItemTypes'),'Audio');
        assert.equal(url.searchParams.get('Recursive'),'true');
        assert.equal(url.searchParams.get('UserId'),'logged-in-user');
        if (albumId === 'e'.repeat(32) && url.searchParams.has('AlbumIds')) return {Items:[]};
        if (albumId === 'e'.repeat(32)) return {Items:[
          {Id:'7'.repeat(32),AlbumId:albumId,Name:'Riley Song',ImageTags:{}},
          {Id:'9'.repeat(32),AlbumId:albumId,Name:'Uncredited song with embedded art',ImageTags:{Primary:'embedded-other-track-e'}},
          {Id:'0'.repeat(32),AlbumId:'f'.repeat(32),Name:'Unrelated song',ImageTags:{Primary:'wrong-art'}}
        ]};
        if (albumId === 'd'.repeat(32) || albumId === studioAlbumId || albumId === secondAlbumId) return {Items:audio.filter(a=>a.AlbumId===albumId)};
        return {Items:[]};
      }
      if(url.searchParams.get('IncludeItemTypes') === 'Audio') {
        assert.equal(url.searchParams.get('PersonIds'),null);
        assert.equal(url.searchParams.get('Fields'),'People');
        return {TotalRecordCount:audio.length,Items:audio.slice(i,i+l)};
      }
      if(url.searchParams.get('IncludeItemTypes') === 'MusicArtist') return {Items:url.searchParams.get('SearchTerm')==='Cameron Studio'?[{Id:cameronArtistId,Name:'Cameron Studio',ImageTags:{Primary:'studio-artist-pic'}}]:[]};
    }
    throw new Error('Unexpected request '+u);
  }
};
const window={
  localStorage:{getItem:()=>Object.keys(virtualBackup).length ? JSON.stringify(virtualBackup):null,setItem:(_k,v)=>{virtualBackup=JSON.parse(v);}},confirm:()=>true,
  alert:()=>{}, ApiClient:apiClient, setInterval:()=>1, clearInterval:()=>{},
  addEventListener:()=>{}, location:{hash:'#/home',pathname:'/web/index.html'}
};
class MockReader {
  readAsDataURL(file) { this.result='data:'+file.type+';base64,'+file.base64; this.onload(); }
}
const ctx=vm.createContext({window,document, console, URL, Date, Promise,setTimeout,FileReader:MockReader});
const source=fs.readFileSync(path.join(__dirname,'..','web','jellyfin_composers_api_browser_v3_7_5.js'),'utf8');
vm.runInContext(source,ctx);
assert.ok(!/items\.forEach\s*\(\s*function/.test(source),
  'do not declare a callback inside the Composer pagination while loop');
assert.ok(!/var work\s*=\s*\(async function/.test(source),
  'do not use an anonymous async pagination IIFE (old line 137)');
assert.ok(/async function fetchPeoplePages\(\)/.test(source) &&
  /var work = fetchPeopleAndAudio\(\);/.test(source),
  'readPeople should call the named pagination helper');
const ui=window.__jfComposerApiV31;
// Regression: the body/header must no longer be artificially capped at 1200px.
const stylesheet=document.getElementById('jfca-v31-style');
assert.ok(stylesheet && /\.jfca-body\{width:100%;max-width:none;/.test(stylesheet.textContent),
  'Composer container should span the viewport');
assert.ok(/\.jfca-grid\{[^}]*repeat\(auto-fill,minmax\(min\(100%,180px\),1fr\)\)/.test(stylesheet.textContent),
  'composer cards should flow into responsive columns');
assert.ok(!stylesheet.textContent.includes('1200px'),
  'fixed-width 1200px panel/header should be removed');
// Regression: Jellyfin 12 AlbumArtists entries may be objects with Name/Id.
const fallbackGrouped=ui.groupAlbums([
  {Id:'7'.repeat(32),Album:'Without Album ID',AlbumArtists:[{Name:'Example Orchestra',Id:'a'}]},
  {Id:'8'.repeat(32),Album:'Without Album ID',AlbumArtists:[{Name:'Example Orchestra',Id:'a'}]}
]);
assert.equal(fallbackGrouped.length,1,'same name/artist without AlbumId should group');
assert.equal(fallbackGrouped[0].tracks.length,2);
assert.equal(fallbackGrouped[0].artist,'Example Orchestra');
assert.ok(!fallbackGrouped[0].artist.includes('[object Object]'));

function click(node) {
  assert.ok(node && node.listeners.click,'click handler missing');
  let prevented=false,stopped=false;
  node.listeners.click({preventDefault(){prevented=true;},stopPropagation(){stopped=true;},stopImmediatePropagation(){}});
  assert.equal(prevented,true); assert.equal(stopped,true);
}
async function run() {
  assert.equal(ui.version,'3.7.5');
  assert.equal(ui.status().shortcut,false);
  assert.equal(ui.status().musicTab,false,'no Music tab on Home');
  assert.equal(ui.status().navLink,true,'visible Modern Music link should be matched globally');
  assert.equal(document.getElementById('jfca-v31-nav').parentElement, menu);
  assert.equal(document.getElementById('jfca-v31-nav').getAttribute('href'),musicHref);
  assert.ok(menu.children.indexOf(document.getElementById('jfca-v31-nav'))===menu.children.indexOf(modernMusic)+1);
  assert.ok(menu.children.indexOf(document.getElementById('jfca-v31-nav'))!==menu.children.indexOf(videos)+1);
  window.location.hash=musicHref;
  ui.rescan();
  assert.equal(ui.status().onMusicPage,true);
  assert.equal(ui.status().musicTab,true);
  assert.equal(ui.status().musicTabVisible,true);
  assert.equal(ui.status().placement,'beside Artists');
  const musicTab=document.getElementById('jfca-v31-music-tab');
  assert.equal(tabs.children.indexOf(musicTab),tabs.children.indexOf(artists)+1);
  assert.ok(musicTab.className.includes('MuiButton-sizeLarge'),'MUI class must match nearby tab');
  assert.equal(musicTab.textContent,'Composers');
  assert.equal(ui.status().musicTabInsertions,1);
  ui.rescan(); ui.rescan();
  assert.equal(ui.status().musicTabInsertions,1,'idempotent scan');
  click(musicTab);
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(ui.status().opened,true);
  assert.equal(ui.status().peopleLoaded,5, 'only credited logical composers appear');
  assert.equal(ui.status().audioScanned,9);
  assert.equal(ui.status().creditedAudio,9);
  assert.equal(ui.status().hiddenUncreditedPeople,545);
  assert.equal(ui.status().combinedPeople,1);
  const audit=ui.audit();
  assert.equal(audit.combinedPeople[0].Name,'Casey Sample;Kim Example');
  assert.ok(audit.hiddenUncreditedPeople.some(x=>x.Name==='Orphan Composer 10'));
  const logical=await ui.people();
  assert.ok(logical.some(x=>x.Name==='Casey Sample'));
  assert.ok(logical.some(x=>x.Name==='Kim Example' && x.Overview==='Kim biography'));
  assert.ok(logical.some(x=>x.Name==='Riley Demo'));
  assert.ok(!logical.some(x=>x.Name.includes(';') || x.Name.includes('Orphan Composer')));
  assert.equal((await ui.albums(logical.find(x=>x.Name==='Casey Sample').Id))[0].tracks.length,2);
  assert.equal((await ui.albums(logical.find(x=>x.Name==='Kim Example').Id)).length,2);
  assert.equal(ui.status().jellyfinTotal,550);
  assert.equal(requests.filter(x=>x.includes('/Persons')).length,3);
  const albums=await ui.albums(composerId);
  assert.equal(albums.length,2);
  assert.equal(albums.find(x=>x.name==='Sample Album').tracks.length,2);
  assert.equal(albums.find(x=>x.name==='Demo Single').imageTag,'album-cover-a',
    'retain track AlbumPrimaryImageTag for album thumbnail');
  const panel=document.getElementById('jfca-v31-panel');
  panel.listeners.click({target:{closest:()=>({dataset:{personId:composerId}})}});
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(ui.status().lastAlbumCount,2);
  assert.equal(ui.status().mode,'detail');
  // Image tags from the track should be used immediately, without fetching each
  // album DTO or delaying initial card display.
  function coverFor(name) {
    const title=find(panel,n=>n.className==='jfca-album-name' && n.textContent===name);
    assert.ok(title, 'missing album tile '+name);
    const artwork=find(title.parentElement,n=>n.tagName==='IMG' && n.className==='jfca-img');
    assert.ok(artwork,'missing album image '+name);
    return artwork;
  }
  const tagged=coverFor('Demo Single');
  assert.ok(tagged.src.includes('tag=album-cover-a'),tagged.src);
  assert.equal(requests.filter(x=>x.includes('/Items/'+ 'a'.repeat(32))).length,0,
    'tagged images should not trigger album metadata lookup');
  // Untagged album image URL may fail while album page has a cover. Fetch the
  // actual album item lazily on error and use its Primary tag.
  const recovered=coverFor('Sample Album');
  assert.ok(recovered.src.includes('tag='),recovered.src);
  assert.ok(recovered.listeners.error,'image errors need a fallback handler');
  recovered.listeners.error();
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.ok(recovered.src.includes('tag=album-cover-b-from-item'),recovered.src);
  assert.equal(requests.filter(x=>x.includes('/Items/'+ 'b'.repeat(32))).length,1,
    'album metadata lookup must be lazy and cached');
  // An album without its own artwork can still show a track's embedded cover.
  panel.listeners.click({target:{closest:()=>({dataset:{personId:people[2].Id}})}});
  await new Promise(resolve=>setTimeout(resolve,0));
  const trackArt=coverFor('Solo Album');
  trackArt.listeners.error();
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.ok(trackArt.src.includes('/image/'+ '6'.repeat(32)),trackArt.src);
  assert.ok(trackArt.src.includes('tag=embedded-track-cover-d'),trackArt.src);
  assert.equal(requests.filter(x=>x.includes('/Items/'+ 'd'.repeat(32))).length,1);
  // Exhausting a credited track can cause one lazy full-album lookup.
  // The album remains clickable regardless of whether that lookup succeeds.
  trackArt.listeners.error();
  await new Promise(resolve=>setTimeout(resolve,0));
  const soloLabel=find(panel,n=>n.className==='jfca-album-name' && n.textContent==='Solo Album');
  assert.ok(soloLabel && soloLabel.parentElement.dataset.albumId==='d'.repeat(32),
    'failed artwork must not remove the album navigation button');
  assert.ok(find(soloLabel.parentElement,n=>n.className==='jfca-initial'),
    'retain placeholder after all artwork sources fail');
  // Regression from Cameron Studio's First Album / Second Album:
  // a MusicAlbum with no folder cover can borrow embedded art from ANY song,
  // not just composer-credited songs. No change to credit attribution.
  panel.listeners.click({target:{closest:()=>({dataset:{personId:logical.find(x=>x.Name==='Riley Demo').Id}})}});
  await new Promise(resolve=>setTimeout(resolve,0));
  const sibling=coverFor('Another Album');
  assert.ok(sibling.src.includes('/image/'+ 'e'.repeat(32)));
  assert.equal(requests.filter(x=>x.includes('AlbumIds='+ 'e'.repeat(32))).length,0,
    'never request full album artwork in the initial Composer view');
  sibling.listeners.error(); // missing album Primary -> album DTO and all-album tags
  await new Promise(resolve=>setTimeout(resolve,15));
  assert.ok(sibling.src.includes('/image/'+ '9'.repeat(32)),sibling.src);
  assert.ok(sibling.src.includes('tag=embedded-other-track-e'),sibling.src);
  assert.equal(requests.filter(x=>x.includes('AlbumIds='+ 'e'.repeat(32))).length,1,
    'query all album songs lazily, not once per composer');
  assert.equal(requests.filter(x=>x.includes('ParentId='+ 'e'.repeat(32))).length,1,
    'fall back to ParentId when AlbumIds lookup returns no songs');
  assert.equal((await ui.albums(logical.find(x=>x.Name==='Riley Demo').Id))[0].tracks.length,1,
    'sibling song artwork must not count as a composer credit');
  // Re-render same album; the album-wide lookup is cached across tile renders.
  panel.listeners.click({target:{closest:()=>({dataset:{personId:logical.find(x=>x.Name==='Riley Demo').Id}})}});
  await new Promise(resolve=>setTimeout(resolve,0));
  const siblingAgain=coverFor('Another Album');
  siblingAgain.listeners.error(); await new Promise(resolve=>setTimeout(resolve,15));
  assert.equal(requests.filter(x=>x.includes('AlbumIds='+ 'e'.repeat(32))).length,1,
    'cache full album lookup by album ID');
  // Regression: Cameron Studio, artist/album artist/composer, has two
  // albums with no AlbumPrimaryImageTag and zero track Primary tags.
  // After the album and track sources fail, show the exact album artist's
  // MusicArtist picture (not a random composer's image).
  panel.listeners.click({target:{closest:()=>({dataset:{personId:cameronId}})}});
  await new Promise(resolve=>setTimeout(resolve,0));
  for (const title of ['First Album','Second Album']) {
    const photo=coverFor(title);
    assert.ok(photo.src.includes('/image/'+(title==='First Album'?studioAlbumId:secondAlbumId)),photo.src);
    photo.listeners.error();
    await new Promise(resolve=>setTimeout(resolve,25));
    assert.ok(photo.src.includes('/image/'+cameronArtistId), 'MusicArtist picture missing for '+title+': '+photo.src);
    assert.ok(photo.src.includes('tag=studio-artist-pic'),photo.src);
    assert.equal(photo.parentElement.dataset.artworkSource,'album-artist');
    assert.match(photo.alt,/Album artist portrait/);
  }
  assert.equal(requests.filter(x=>x.includes('/Items/'+cameronArtistId)).length,1,
    'a directly identified album artist is looked up once and cached');
  assert.equal(requests.filter(x=>x.includes('SearchTerm=Cameron%20Studio')).length,1,
    'an album with a missing AlbumArtist ID uses a safe exact-name MusicArtist lookup');
  assert.equal(requests.filter(x=>x.includes('AlbumIds='+studioAlbumId)).length,1);
  assert.equal(requests.filter(x=>x.includes('AlbumIds='+secondAlbumId)).length,1);
  assert.equal((await ui.albums(cameronId)).length,2,'artist portrait fallback never changes album credits');
  console.log('PASS: Cameron Studio album-artist picture fallback for albums with no tagged art');
  panel.listeners.click({target:{closest:()=>({dataset:{personId:composerId}})}});
  await new Promise(resolve=>setTimeout(resolve,0));
  // UI Back must return detail -> list -> the underlying Music page.
  panel.listeners.click({target:{closest:()=>({dataset:{action:'back'}})}});
  assert.equal(ui.status().mode,'list');
  assert.equal(ui.status().opened,true);
  assert.equal(document.getElementById('jfca-v31-back').textContent,'← Music');
  panel.listeners.click({target:{closest:()=>({dataset:{action:'back'}})}});
  assert.equal(ui.status().opened,false,'second Back must close Composers to show Music');
  assert.equal(window.location.hash,musicHref,'do not navigate away from Music or alter browser hash');
  await ui.show();
  panel.listeners.click({target:{closest:()=>({dataset:{personId:composerId}})}});
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(ui.status().mode,'detail');
  const descriptions=all(panel,n => n.className === 'jfca-sub').map(n => n.textContent);
  assert.ok(descriptions.includes('2 credited songs'),
    'album subtitle should contain the number of credited songs');
  assert.ok(descriptions.includes('1 credited song'),
    'singular credited-song subtitle should be correct');
  assert.ok(descriptions.every(t => !t.includes('[object Object]') && !t.includes('3 Sample Voices')),
    'album subtitle must omit DTO object stringification and artist names');
  ui.close();
  const old=musicTab; old.remove();
  ui.rescan();
  assert.equal(ui.status().musicTab,true,'recover after React re-render removes injected node');
  assert.equal(ui.status().musicTabInsertions,2);
  window.location.hash='#/home'; ui.rescan();
  assert.equal(ui.status().musicTab,false,'tab must disappear off Music route');
  assert.equal(ui.status().navLink,true,'menu shortcut persists');
  window.location.hash=musicVideosHref; ui.rescan();
  assert.equal(ui.status().musicTab,false,'Music Videos must not match Music');
  window.location.hash=musicHref;
  artists.remove(); ui.rescan();
  assert.equal(ui.status().musicTab,false,'do not attach a fake tab to unrelated content');
  assert.equal(ui.status().shortcut,false,'no floating shortcut in this version');
  assert.ok(requests.filter(x=>x.includes('/Persons?')||x.includes('/Items?')).every(x=>x.includes('UserId=logged-in-user')));
  assert.ok(requests.every(x=>x.includes('Persons?')||x.includes('Items?')||x.includes('Users/Me')||x.includes('ComposerSharedMetadata')||/\/Items\/[a-f0-9]{32}/.test(x)));
  assert.equal(requests.filter(x=>x.includes('IncludeItemTypes=Audio') &&
    !x.includes('AlbumIds=') && !x.includes('ParentId=')).length,1,
    'only one global Audio index; separate album scoped lookups are lazy');
  // Administrator metadata edit is opt-in: no writes until direct Save.
  window.location.hash=musicHref;
  artists.parentElement && ui.rescan();
  await ui.show();
  panel.listeners.click({target:{closest:()=>({dataset:{personId:composerId}})}});
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(ui.status().mode,'detail');
  panel.listeners.click({target:{closest:()=>({dataset:{action:'edit'}})}});
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(ui.status().mode,'edit');
  assert.equal(writes.length,0,'opening editor must not write');
  const bioField=document.getElementById('jfca-edit-overview');
  assert.ok(bioField,'biography editor exists');
  bioField.value='A corrected biography from the administrator.';
  panel.listeners.click({target:{closest:()=>({dataset:{action:'save-edit'}})}});
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(writes.length,1,'only explicit save may PUT plugin data');
  assert.equal(new URL(writes[0].url).pathname,'/ComposerSharedMetadata/record');
  assert.equal(remoteBiography,'An example artist','native Jellyfin Person must not be changed');
  assert.equal(pluginRecords['person:'+composerId].overview,'A corrected biography from the administrator.');
  assert.equal(ui.status().mode,'detail');
  // Virtual composer edits must never call a Jellyfin metadata endpoint.
  const virtual=logical.find(x=>x.Name==='Casey Sample');
  panel.listeners.click({target:{closest:()=>({dataset:{personId:virtual.Id}})}});
  await new Promise(resolve=>setTimeout(resolve,0));
  panel.listeners.click({target:{closest:()=>({dataset:{action:'edit'}})}});
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(ui.status().mode,'edit');
  document.getElementById('jfca-edit-overview').value='Casey virtual biography';
  panel.listeners.click({target:{closest:()=>({dataset:{action:'save-edit'}})}});
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(writes.length,2,'virtual Save writes only the plugin, not Jellyfin metadata');
  assert.equal(writes[1].type,'PUT');
  assert.equal(new URL(writes[1].url).pathname,'/ComposerSharedMetadata/record');
  assert.equal(pluginRecords[virtual._jfcaKey].overview,'Casey virtual biography');
  assert.equal(Object.keys(virtualBackup).length,0,'new saves must not modify browser local storage');
  assert.equal(ui.status().mode,'detail');
  // Primary picture upload uses base64 body + exact image MIME (never raw binary).
  panel.listeners.click({target:{closest:()=>({dataset:{personId:composerId}})}});
  await new Promise(resolve=>setTimeout(resolve,0));
  panel.listeners.click({target:{closest:()=>({dataset:{action:'edit'}})}});
  await new Promise(resolve=>setTimeout(resolve,0));
  const upload=document.getElementById('jfca-image-upload');
  panel.listeners.change({target:{id:'jfca-image-upload',files:[{name:'portrait.png',type:'image/png',size:10,base64:'FAKEBASE64'}]}});
  panel.listeners.click({target:{closest:()=>({dataset:{action:'save-edit'}})}});
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(writes.length,3,'picture-only save should issue one plugin PUT');
  assert.equal(new URL(writes[2].url).pathname,'/ComposerSharedMetadata/record');
  assert.equal(JSON.parse(writes[2].data).ImageDataUrl,'data:image/png;base64,FAKEBASE64');
  assert.equal(ui.status().mode,'detail');
  const portraitBeforeRefresh = (await ui.people()).find(p=>p.Id===composerId);
  assert.equal(portraitBeforeRefresh._jfcaImageDataUrl,'data:image/png;base64,FAKEBASE64');
  assert.equal(portraitBeforeRefresh._jfcaSharedImageLoaded,true);
  ui.close();
  await ui.show();  // Refreshes shared metadata with an unchanged SQLite revision.
  const portraitAfterRefresh = (await ui.people()).find(p=>p.Id===composerId);
  assert.equal(portraitAfterRefresh._jfcaSharedImageLoaded,true,
    'unchanged SQLite revision must keep portrait load state');
  assert.equal(portraitAfterRefresh._jfcaImageDataUrl,'data:image/png;base64,FAKEBASE64',
    'refresh must not clear a loaded portrait while leaving it marked loaded');
  console.log('PASS: shared SQLite portrait remains displayed across close/reopen and records reload');
  // Regression: ApiClient.ajax may reject an HTTP Response object instead of an Error.
  // v3.7 displayed "[object Response]" and hid the HTTP code/server validation reason.
  function rejectedResponse(status, message) {
    return {
      status,
      clone: () => ({ json: async () => ({
        error: message,
        record: { overview: 'PRIVATE BIO MUST NOT BE DISPLAYED' }
      }) })
    };
  }
  async function failedPortraitUpload(status, message) {
    panel.listeners.click({target:{closest:()=>({dataset:{personId:composerId}})}});
    await new Promise(resolve=>setTimeout(resolve,0));
    panel.listeners.click({target:{closest:()=>({dataset:{action:'edit'}})}});
    await new Promise(resolve=>setTimeout(resolve,0));
    assert.equal(ui.status().mode,'edit');
    const priorRecord=JSON.stringify(pluginRecords['person:'+composerId]);
    const previousWrites=writes.length;
    const jpegFile={name:'blindwilliejohnson.jpg',type:'image/jpeg',size:72200,base64:'FAKEJPEG'};
    panel.listeners.change({target:{id:'jfca-image-upload',files:[jpegFile]}});
    injectedSaveFailure=rejectedResponse(status,message);
    panel.listeners.click({target:{closest:()=>({dataset:{action:'save-edit'}})}});
    await new Promise(resolve=>setTimeout(resolve,25));
    const notice=document.getElementById('jfca-editor-message');
    assert.ok(notice,'save error should be shown in the editor');
    assert.ok(notice.textContent.includes('HTTP '+status), notice.textContent);
    assert.ok(notice.textContent.includes(message), notice.textContent);
    assert.ok(!notice.textContent.includes('[object Response]'), notice.textContent);
    assert.ok(!notice.textContent.includes('PRIVATE BIO MUST NOT BE DISPLAYED'), '409 record body must remain private');
    assert.equal(ui.status().mode,'edit', 'keep editor open when upload rejected');
    assert.equal(writes.length,previousWrites+1, 'failed upload should not retry automatically');
    assert.equal(JSON.stringify(pluginRecords['person:'+composerId]),priorRecord,'failed upload must not mutate saved record');
    // Return to details and reopen for next simulated failure, discarding staged image.
    panel.listeners.click({target:{closest:()=>({dataset:{action:'cancel-edit'}})}});
  }
  await failedPortraitUpload(400,'Image signature does not match declared MIME type.');
  await failedPortraitUpload(409,'Record changed on another browser; refresh before saving.');
  console.log('PASS: HTTP 400/409 JPG failures show safe server detail, retain editor, avoid retries and metadata leaks');
  // Migration: v3.3 local edit must be copied to shared plugin storage, with source preserved.
  const otherVirtual=logical.find(x=>x.Name==='Riley Demo');
  virtualBackup[otherVirtual._jfcaKey]={Name:otherVirtual.Name,Overview:'Imported on first computer',ImageDataUrl:''};
  await ui.show();
  panel.listeners.click({target:{closest:()=>({dataset:{action:'migrate-local'}})}});
  await new Promise(resolve=>setTimeout(resolve,30));
  assert.equal(pluginRecords[otherVirtual._jfcaKey].overview,'Imported on first computer');
  assert.equal(virtualBackup[otherVirtual._jfcaKey].Overview,'Imported on first computer','source local edit must remain');
  assert.equal(ui.status().sharedPluginReady,true);
  assert.equal(ui.status().sharedRecords,3);
  // Simulate another browser with an empty local store. The plugin still provides data.
  virtualBackup={};
  await ui.refresh();
  const afterRefresh=await ui.people();
  assert.equal(afterRefresh.find(x=>x.Name==='Riley Demo').Overview,'Imported on first computer');
  assert.equal(afterRefresh.find(x=>x.Name==='Casey Sample').Overview,'Casey virtual biography');
  assert.equal(afterRefresh.find(x=>x.Name==='3 Sample Voices').Overview,'A corrected biography from the administrator.');
  assert.equal(remoteBiography,'An example artist','Jellyfin People remain unchanged across the simulated session');
  console.log('PASS: v3.3 migration skips existing records, preserves local backup, and shared edits survive empty localStorage');
  console.log('PASS: v3.7.5 admin editor writes real and virtual composer overlays ONLY to shared plugin, with no Jellyfin People/DB writes');
  console.log('PASS: album image tag + album DTO + composer track + lazy uncredited album-track artwork fallback; no extra catalog scan or writes');
  console.log('PASS: Jellyfin 12 MUI Artists tab, direct Music menu, no Music Videos match, React tab recovery, Home cleanup; 550 People / 5 credited composers / split names / orphan suppression / album grouping / read-only API');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
