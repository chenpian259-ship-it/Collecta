'use strict';
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* ひらがな・カタカナ、大文字・小文字を区別せずに探す */
const norm=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[ぁ-ゖ]/g,c=>String.fromCharCode(c.charCodeAt(0)+96));
const PREFS='北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県 三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県 鳥取県 島根県 岡山県 広島県 山口県 徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県 海外'.split(' ');

/* ---- 保存（写真があるので IndexedDB） ---- */
let db,all=[];
const req=r=>new Promise((ok,ng)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>ng(r.error)});
const store=mode=>db.transaction('s',mode).objectStore('s');
async function open(){const r=indexedDB.open('hyohon',1);r.onupgradeneeded=()=>r.result.createObjectStore('s',{keyPath:'id'});db=await req(r)}
const reload=async()=>{all=await req(store('readonly').getAll());all.sort((a,b)=>(b.date||'').localeCompare(a.date||''))};
const put=async x=>{await req(store('readwrite').put(x));await reload()};
const remove=async id=>{await req(store('readwrite').delete(id));await reload()};

let tab='home',shelf='list',sub='post';
const F={q:'',month:'',from:'',to:'',pref:'',place:''};
const open_={};

const place=x=>[x.pref,x.place].filter(Boolean).join(' ');
function filtered(){
  const q=norm(F.q),p=norm(F.place);
  return all.filter(x=>(!q||norm([x.name,x.sci,x.order,x.family,x.no].join(' ')).includes(q))
    &&(!F.month||(x.date||'').slice(5,7)===F.month)&&(!F.from||x.date>=F.from)&&(!F.to||(x.date&&x.date<=F.to))
    &&(!F.pref||x.pref===F.pref)&&(!p||norm(place(x)).includes(p)));
}
const STATUS={unknown:'未同定',candidate:'候補あり',done:'同定済み'};
const badge=s=>s&&s!=='done'?`<span class="tag ${s}">${STATUS[s]}</span>`:'';
const ratio=m=>m&&+m.mw>0&&+m.hw>0?(m.mw/m.hw).toFixed(3):'';
const MEASURES=[['hw','頭幅','mm'],['mw','大顎幅','mm'],['bl','体長','mm'],['hard','餌の硬度','']];
const card=x=>`<button class="card row" data-show="${x.id}">${x.photo?`<img class="thumb" src="${esc(x.photo)}" alt="">`:'<span class="thumb none">写真なし</span>'}
  <span class="grow"><b>${esc(x.name)}</b>${badge(x.status)}<span class="sci">${esc(x.sci)}</span><span class="sub">${esc((x.date||'').replaceAll('-','/'))} ${esc(place(x))}</span></span>
  <span class="sub">${x.count>1?x.count+'頭':''}</span></button>`;

function results(){
  const list=filtered(),names=[...new Set(list.map(x=>x.name))];
  return `<p class="sub">${list.length}件・${names.length}種</p>
   ${F.q&&names.length>1?`<div class="chips">${names.map(n=>`<button data-name="${esc(n)}">${esc(n)}（${list.filter(x=>x.name===n).length}）</button>`).join('')}</div>`:''}
   ${list.map(card).join('')||`<div class="card sub">${all.length?'条件に合う標本がありません':'まだ標本がありません。下の「登録」から追加してください。'}</div>`}`;
}
const opts=(list,sel,blank)=>`<option value="">${blank}</option>`+list.map(([v,n])=>`<option value="${esc(v)}" ${v===sel?'selected':''}>${esc(n)}</option>`).join('');

const parts={
list(){
  const used=F.month||F.from||F.to||F.pref||F.place;
  return `<input id="q" type="search" placeholder="種名で検索（例：コガネ）" value="${esc(F.q)}">
  <details class="card" ${used?'open':''}><summary>時期・場所でしぼる</summary>
   <label>採集した月（全部の年）<select data-f="month">${opts([...Array(12)].map((_,i)=>[String(i+1).padStart(2,'0'),`${i+1}月`]),F.month,'すべて')}</select></label>
   <div class="row"><label class="grow">いつから<input type="date" data-f="from" value="${F.from}"></label><label class="grow">いつまで<input type="date" data-f="to" value="${F.to}"></label></div>
   <label>都道府県<select data-f="pref">${opts(PREFS.map(p=>[p,p]),F.pref,'すべて')}</select></label>
   <label>地名<input data-f="place" placeholder="例：高尾山" value="${esc(F.place)}"></label>
   <button class="wide" id="clear">しぼり込みを解除</button></details>
  <div id="results">${results()}</div>`;
},
tree(){
  if(!all.length)return '<div class="card sub">標本を登録すると、目 → 科 → 種の順に並びます。</div>';
  const group=(list,key)=>{const m=new Map();for(const x of list){const k=x[key]||'未分類';m.set(k,[...(m.get(k)||[]),x])}return [...m].sort((a,b)=>a[0].localeCompare(b[0],'ja'))};
  const node=(path,label,list,body,cls)=>`<details class="${cls}" data-path="${esc(path)}" ${open_[path]?'open':''}><summary>${esc(label)}<span class="sub">${new Set(list.map(x=>x.name)).size}種・${list.length}件</span></summary>${body()}</details>`;
  return group(all,'order').map(([o,a])=>node(o,o,a,()=>group(a,'family').map(([f,b])=>node(o+'/'+f,f,b,()=>group(b,'name').map(([n,c])=>node(o+'/'+f+'/'+n,n,c,()=>c.map(card).join(''),'lv3')).join(''),'lv2')).join(''),'card')).join('');
},
manage(){
  const n=k=>new Set(all.map(x=>x[k]).filter(Boolean)).size;
  const months=[...Array(12)].map((_,i)=>all.filter(x=>+(x.date||'').slice(5,7)===i+1).length),max=Math.max(1,...months);
  return `<div class="card nums"><div><b>${all.length}</b>件</div><div><b>${all.reduce((a,x)=>a+(x.count||1),0)}</b>頭</div><div><b>${n('name')}</b>種</div><div><b>${n('family')}</b>科</div></div>
  <div class="card"><b>月ごとの採集件数</b>${months.map((v,i)=>`<div class="row"><span class="m">${i+1}月</span><div class="bar grow"><i style="width:${v/max*100}%"></i></div><span class="sub">${v}</span></div>`).join('')}</div>
  <div class="card"><b>バックアップ</b><p class="sub">データはこの端末の中だけに保存されます。機種変更や消えたときのために、ときどき保存してください。</p>
   <button class="wide pri" id="backup">全部を保存（写真込み）</button><label class="btn wide">保存したファイルから戻す<input type="file" id="restore" accept=".json,application/json" hidden></label>
   <button class="wide" id="csv">表（CSV）で書き出す</button></div>`;
}
};
const ICONS={home:'M4 11l8-7 8 7v9h-5v-6H9v6H4z',shelf:'M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3zM5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3',
  add:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM12 7v10M7 12h10',social:'M9 4a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM2.5 20a6.5 6.5 0 0 1 13 0M16 5a3 3 0 0 1 0 6M17.5 14a6 6 0 0 1 4 6',me:'M12 3a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM4 21a8 8 0 0 1 16 0'};
const recentRow=x=>`<button class="recent" data-show="${x.id}">${x.photo?`<img class="thumb" src="${esc(x.photo)}" alt="">`:'<span class="thumb none">写真なし</span>'}
  <span class="grow"><b>${esc(x.name)}</b>${badge(x.status)}<span class="sub">${esc([(x.date||'').replaceAll('-','/'),x.order].filter(Boolean).join(' · '))}</span></span><span class="chev">›</span></button>`;
const VIEWS={
home(){
  const species=new Set(all.filter(x=>x.status!=='unknown').map(x=>x.name)).size;
  const recent=[...all].sort((a,b)=>b.id.localeCompare(a.id)).slice(0,3);
  return `<div class="hero"><div class="row"><div class="grow"><b class="brand">Collecta</b><small>YOUR DIGITAL COLLECTION</small></div><button class="heroshare" id="shareapp" aria-label="アプリをシェア"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M8 8l4-4 4 4M6 12H5v8h14v-8h-1"/></svg></button>${Social.bell()}</div>
   <p>標本の世界を広げよう。</p><img class="case" src="hero.svg" alt="昆虫の標本箱のイラスト"></div>
  <h3>マイコレクション</h3><div class="two"><div class="card"><b>${all.length}</b>登録標本</div><div class="card"><b>${species}</b>登録種数</div></div>
  <h3>最近登録した標本</h3>${recent.map(recentRow).join('')||'<div class="card sub">まだ標本がありません。下の「登録」から追加してください。</div>'}
  ${Social.home()}`;
},
shelf(){
  return `<div class="seg">${[['list','一覧・検索'],['tree','分類']].map(([k,n])=>`<button data-shelf="${k}" class="${shelf===k?'on':''}">${n}</button>`).join('')}</div>${parts[shelf]()}`;
},
social(){
  return `<div class="row"><div class="seg grow">${[['post','投稿'],['ask','同定相談'],['zukan','図鑑'],['lab','研究']].map(([k,n])=>`<button data-sub="${k}" class="${sub===k?'on':''}">${n}</button>`).join('')}</div>${Social.bell()}</div>
  ${sub==='zukan'?Social.zukan():sub==='lab'?Research.view():Social.view()}`;
},
me(){return `${Social.mypage()}<h3 id="share">アプリをシェア</h3>${shareCard()}<h3>統計・データ</h3>${parts.manage()}`}};

/* ---- アプリを友達に教える ---- */
const APP_URL='https://chenpian259-ship-it.github.io/Collecta/',APP_TEXT='昆虫の標本を記録して、みんなで共有できるアプリ「Collecta」';
const shareCard=()=>`<div class="card center"><img class="qr" src="qr.png" alt="CollectaのQRコード"><p class="sub">目の前の友達には、このQRコードをカメラで読んでもらいます。</p>
  <button class="wide pri" id="shareapp">アプリをシェア</button><a class="btn wide line-btn" target="_blank" rel="noopener" href="https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(APP_URL)}">LINEで送る</a><button class="wide" id="copyapp">リンクをコピー</button></div>`;
async function copyApp(){try{await navigator.clipboard.writeText(APP_URL);toast('リンクをコピーしました')}catch{prompt('このリンクをコピーしてください',APP_URL)}}
async function shareApp(){
  if(!navigator.share)return copyApp();
  try{await navigator.share({title:'Collecta',text:APP_TEXT,url:APP_URL})}catch(e){if(e.name!=='AbortError')copyApp()}
}

const TABS=[['home','ホーム'],['shelf','標本庫'],['add','登録'],['social','交流'],['me','マイページ']];
function render(){
  $('#tabs').innerHTML=TABS.map(([k,n])=>`<button data-tab="${k}" class="${tab===k?'on':''}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[k]}"/></svg>${n}</button>`).join('');
  $('#title').textContent={home:'ホーム',shelf:'マイ標本庫',social:'交流',me:'マイページ'}[tab];
  document.body.classList.toggle('home',tab==='home');
  $('#view').innerHTML=VIEWS[tab]();
}

/* ---- 詳しい表示 ---- */
const dlg=$('#dlg');
function show(id){
  const x=all.find(v=>v.id===id);if(!x)return;
  const row=(k,v)=>v?`<div class="row line"><span class="sub k">${k}</span><span class="grow">${esc(v)}</span></div>`:'';
  dlg.className='';
  dlg.innerHTML=`${[x.photo,x.photoBack,x.photoDetail].some(Boolean)?`<div class="photos">${[[x.photo,'表'],[x.photoBack,'裏'],[x.photoDetail,'細部']].filter(p=>p[0]).map(([p,n])=>`<figure><img src="${esc(p)}" alt=""><figcaption>${n}</figcaption></figure>`).join('')}</div>`:''}<h2>${esc(x.name)} ${badge(x.status)}</h2><div class="sci">${esc(x.sci)}</div>
  ${row('標本番号',x.no)}${row('分類',[x.order,x.family].filter(Boolean).join(' / '))}${row('採集日',(x.date||'').replaceAll('-','/'))}${row('場所',place(x))}
  ${x.lat?`<div class="row line"><span class="sub k">地図</span><a target="_blank" rel="noopener" href="https://maps.apple.com/?q=${encodeURIComponent(x.lat+','+x.lng)}">${esc(x.lat)}, ${esc(x.lng)}</a></div>`:''}
  ${row('性別',x.sex)}${row('頭数',x.count+'頭')}${row('採集者',x.collector)}${row('同定者',x.identifier)}${row('採集環境',x.env)}
  ${MEASURES.map(([k,n,u])=>row(n,x.measures?.[k]?x.measures[k]+u:'')).join('')}${row('大顎幅÷頭幅',ratio(x.measures))}${row('保管場所',x.box)}${row('メモ',x.note)}
 <div id="pub"></div>
  <div class="row"><button data-a="del" class="warn">削除</button><button data-a="copy">複製</button><span class="grow"></span><button data-a="close">閉じる</button><button data-a="edit" class="pri">編集</button></div>`;
  dlg.onclick=async e=>{const a=e.target.closest('[data-a]')?.dataset.a;if(!a)return;
    if(a==='close')dlg.close();
    if(a==='edit')form(x);
    if(a==='copy')form({...x,id:null,no:''});
    if(a==='del'&&confirm('この標本のデータを削除しますか？')){await Social.onDelete(x.id);await remove(x.id);dlg.close();render()}};
  dlg.open||dlg.showModal();
  Social.publishBox(x);
}

/* ---- 入力 ---- */
const shrink=file=>new Promise((ok,ng)=>{const img=new Image(),src=URL.createObjectURL(file);
  img.onload=()=>{const k=Math.min(1,1200/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(src);ok(c.toDataURL('image/jpeg',0.82))};
  img.onerror=()=>ng(new Error('画像を読み込めません'));img.src=src});
function form(old){
  const last=all[0]||{};
  const x=old||{name:'',sci:'',order:'',family:'',date:new Date().toLocaleDateString('sv'),pref:last.pref||'',place:'',count:1,sex:'',collector:last.collector||'',box:'',no:'',note:''};
  const pics={photo:x.photo||'',photoBack:x.photoBack||'',photoDetail:x.photoDetail||''};
  let lat=x.lat||'',lng=x.lng||'';
  const uniq=(i,k)=>[...new Set([...SPECIES.map(s=>s[i]),...all.map(v=>v[k])].filter(Boolean))].map(v=>`<option value="${esc(v)}">`).join('');
  const input=(k,label,extra='')=>`<label>${label}<input name="${k}" value="${esc(x[k])}" ${extra}></label>`;
  dlg.onclick=null;dlg.className='';
  dlg.innerHTML=`<form><h2>${old?.id?'標本を編集':'標本を追加'}</h2>
  ${input('name','和名（種名）※分からなければ「ゴミムシダマシ科の一種」など','required list="names" autocomplete="off"')}<datalist id="names">${uniq(0,'name')}</datalist>
  ${input('sci','学名','autocapitalize="off"')}
  ${input('order','目','list="orders" placeholder="例：コウチュウ目"')}<datalist id="orders">${uniq(2,'order')}</datalist>
  ${input('family','科','list="families" placeholder="例：コガネムシ科"')}<datalist id="families">${uniq(3,'family')}</datalist>
  <label>同定の状態<select name="status">${Object.entries(STATUS).map(([v,n])=>`<option value="${v}" ${v===(x.status||'done')?'selected':''}>${n}</option>`).join('')}</select></label>${input('identifier','同定者')}
  ${input('date','採集日','type="date"')}
  <label>都道府県<select name="pref">${opts(PREFS.map(p=>[p,p]),x.pref,'選んでください')}</select></label>
  ${input('place','採集地（地名）','placeholder="例：八王子市 高尾山"')}
  <button type="button" class="wide" id="gps">${lat?'位置を記録済み（押すと更新）':'今いる位置を記録'}</button>
  <div class="row"><label class="grow">性別<select name="sex">${opts(['オス','メス','不明'].map(v=>[v,v]),x.sex,'-')}</select></label><label class="grow">頭数<input name="count" type="number" min="1" value="${x.count||1}"></label></div>
  ${input('env','採集環境','placeholder="例：広葉樹林"')}${input('collector','採集者')}${input('no','標本番号')}${input('box','保管場所（箱など）')}
  <label>メモ（環境・採り方など）<textarea name="note" rows="3">${esc(x.note)}</textarea></label>
  <div class="picks">${[['photo','表'],['photoBack','裏'],['photoDetail','細部']].map(([k,n])=>`<label class="btn pick">${pics[k]?`<img src="${esc(pics[k])}" alt="">`:''}<span>${n}の写真</span><input type="file" data-pic="${k}" accept="image/*" hidden></label>`).join('')}</div>
  <details class="card" ${Object.keys(x.measures||{}).length?'open':''}><summary>測定データ（研究用）</summary><div class="two">${MEASURES.map(([k,n,u])=>`<label>${n}${u?`（${u}）`:''}<input name="m_${k}" type="number" step="any" min="0" inputmode="decimal" value="${esc(x.measures?.[k])}"></label>`).join('')}</div></details>
  <div class="row"><span class="grow"></span><button type="button" id="cancel">閉じる</button><button class="pri">保存</button></div></form>`;
  const f=dlg.querySelector('form');
  /* 一覧にある種名なら、学名と分類を自動で入れる */
  f.elements.name.onchange=()=>{const s=SPECIES.find(s=>norm(s[0])===norm(f.elements.name.value)),m=s||all.map(v=>[v.name,v.sci,v.order,v.family]).find(v=>norm(v[0])===norm(f.elements.name.value));
    if(m){f.elements.sci.value=m[1];f.elements.order.value=m[2];f.elements.family.value=m[3]}};
  f.querySelectorAll('[data-pic]').forEach(el=>el.onchange=async()=>{const file=el.files[0];if(!file)return;try{const k=el.dataset.pic;pics[k]=await shrink(file);
    const l=el.parentElement;l.querySelector('img')?.remove();l.insertAdjacentHTML('afterbegin',`<img src="${esc(pics[k])}" alt="">`)}catch(err){toast(err.message)}});
  $('#gps').onclick=()=>{$('#gps').textContent='取得中…';navigator.geolocation.getCurrentPosition(
    p=>{lat=p.coords.latitude.toFixed(5);lng=p.coords.longitude.toFixed(5);$('#gps').textContent=`記録しました（${lat}, ${lng}）`},
    ()=>{$('#gps').textContent='今いる位置を記録';toast('位置を取得できませんでした')},{enableHighAccuracy:true,timeout:15000})};
  $('#cancel').onclick=()=>dlg.close();
  f.onsubmit=async e=>{e.preventDefault();const v=Object.fromEntries(new FormData(f));
    for(const k in v)v[k]=String(v[k]).trim();
    if(!v.name)return;
    const measures={};for(const[k]of MEASURES){if(v['m_'+k]!==''&&Number.isFinite(+v['m_'+k]))measures[k]=+v['m_'+k];delete v['m_'+k]}
    /* 標本IDは空なら自動で番号をつける */
    if(!v.no)v.no='C-'+String(Math.max(0,...all.map(s=>+(/^C-(\d+)$/.exec(s.no)?.[1]||0)))+1).padStart(4,'0');
    try{await put({...v,count:+v.count||1,...pics,measures,lat,lng,id:old?.id||Date.now().toString(36)+Math.random().toString(36).slice(2,7)});dlg.close();render();toast('保存しました');navigator.storage?.persist?.()}
    catch(err){console.error(err);toast('保存できませんでした')}};
  dlg.open||dlg.showModal();
}

/* ---- バックアップ ---- */
function download(name,text,type){
  const file=new File([text],name,{type});
  if(navigator.canShare?.({files:[file]}))return navigator.share({files:[file]}).catch(()=>{});
  const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
const day=()=>new Date().toLocaleDateString('sv');
function csv(){
  const cols=[['no','標本番号'],['name','和名'],['sci','学名'],['order','目'],['family','科'],['date','採集日'],['pref','都道府県'],['place','採集地'],['lat','緯度'],['lng','経度'],['sex','性別'],['count','頭数'],['collector','採集者'],['identifier','同定者'],['status','同定の状態'],['env','採集環境'],['hw','頭幅mm'],['mw','大顎幅mm'],['bl','体長mm'],['hard','餌の硬度'],['box','保管場所'],['note','メモ']];
  /* =などで始まる文字は、表計算ソフトで式にならないようにする */
  const cell=v=>{let s=String(v??'');if(/^[=+@\t\r]/.test(s)||/^-(?!\d)/.test(s))s="'"+s;return `"${s.replaceAll('"','""')}"`};
  download(`標本-${day()}.csv`,'\ufeff'+[cols.map(c=>cell(c[1])),...all.map(x=>cols.map(c=>cell(c[0]==='status'?STATUS[x.status||'done']:x[c[0]]??x.measures?.[c[0]])))].map(r=>r.join(',')).join('\r\n'),'text/csv');
}
async function restore(file){
  try{
    const list=JSON.parse(await file.text()).specimens.filter(x=>x&&typeof x.id==='string'&&typeof x.name==='string');
    if(!list.length||!confirm(`${list.length}件を読み込みます。同じ標本は上書きされます。`))return;
    for(const x of list){for(const k of['photo','photoBack','photoDetail'])if(x[k]&&!String(x[k]).startsWith('data:image/'))x[k]='';if(!STATUS[x.status])x.status='done';x.count=+x.count||1;await req(store('readwrite').put(x))}
    await reload();render();toast('読み込みました');
  }catch(e){console.error(e);toast('このファイルは読み込めません')}
}

function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove('show'),2200)}

document.addEventListener('click',e=>{
  const el=e.target.closest('[data-tab],[data-sub],[data-shelf],[data-show],[data-name],#clear,#backup,#csv,#shareapp,#copyapp');if(!el)return;
  if(el.dataset.tab){if(el.dataset.tab==='add')return form();tab=el.dataset.tab;render();scrollTo(0,0);Social.open()}
  else if(el.dataset.sub){sub=el.dataset.sub;render();Social.open()}
  else if(el.dataset.shelf){shelf=el.dataset.shelf;render()}
  else if(el.dataset.show)show(el.dataset.show);
  else if(el.dataset.name){F.q=el.dataset.name;render()}
  else if(el.id==='clear'){Object.assign(F,{month:'',from:'',to:'',pref:'',place:''});render()}
  else if(el.id==='backup')download(`Collectaバックアップ-${day()}.json`,JSON.stringify({specimens:all}),'application/json');
  else if(el.id==='csv')csv();
  else if(el.id==='shareapp')shareApp();
  else if(el.id==='copyapp')copyApp();
});
/* 検索欄は作り直さず、結果だけ更新する（日本語入力が切れないように） */
document.addEventListener('input',e=>{
  if(e.target.id==='q')F.q=e.target.value;else if(e.target.dataset.f)F[e.target.dataset.f]=e.target.value;else return;
  $('#results').innerHTML=results();
});
document.addEventListener('change',e=>{if(e.target.id==='restore'){const f=e.target.files[0];e.target.value='';if(f)restore(f)}});
document.addEventListener('toggle',e=>{const p=e.target.dataset?.path;if(p)open_[p]=e.target.open},true);

if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
/* ほかのスクリプトを読み終わってから表示する */
addEventListener('DOMContentLoaded',()=>{open().then(reload).then(render).catch(e=>{console.error(e);$('#view').innerHTML='<div class="card">データを開けませんでした。プライベートブラウズを解除してください。</div>'})});
