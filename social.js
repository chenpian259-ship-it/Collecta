'use strict';
/* みんなの標本（共有・SNS）。app.js の $ esc opts toast dlg PREFS を使う */
const Social=(()=>{
const C=window.CONFIG||{};
let unread=false,shared=new URLSearchParams(location.search).get('s'),db,me=null,prof=null,admin=false,ready=null,googleOn=false,failed='';
const V={mode:'new',list:[],more:false,busy:false,seq:0};
const Z={q:'',region:'',family:'',year:'',user:'',list:null,busy:false,seq:0};
let projects=null,project=null;
const saved=new Set();
const names=new Map(),avatars=new Map(),liked=new Set();
const av=(id,cls='')=>avatars.get(id)?`<img class="av ${cls}" src="${esc(avatars.get(id))}" alt="">`:`<span class="av ${cls}">${esc([...(names.get(id)||'?')][0])}</span>`;
const keep=p=>{names.set(p.id,p.name);avatars.set(p.id,/^data:image\/jpeg;base64,/.test(p.avatar)?p.avatar:'')};
const COUNTRIES='日本 韓国 中国 台湾 フィリピン ベトナム タイ ラオス カンボジア ミャンマー マレーシア シンガポール インドネシア インド ネパール スリランカ モンゴル ロシア トルコ イスラエル イギリス フランス ドイツ イタリア スペイン ポルトガル オランダ ベルギー スイス オーストリア ポーランド チェコ ギリシャ スウェーデン ノルウェー フィンランド デンマーク アメリカ カナダ メキシコ コスタリカ パナマ コロンビア エクアドル ペルー ブラジル ボリビア チリ アルゼンチン エジプト モロッコ ケニア タンザニア ウガンダ カメルーン コンゴ 南アフリカ マダガスカル オーストラリア ニュージーランド パプアニューギニア'.split(' ');
const icon=d=>`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const SAVE=icon('M6 4h12v16l-6-4-6 4z'),BELL=icon('M6 17V11a6 6 0 0 1 12 0v6l2 1H4zM10 21h4'),SHARE=icon('M12 15V4M8 8l4-4 4 4M6 12H5v8h14v-8h-1');
const HEART=icon('M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z'),TALK=icon('M4 5h16v11H9l-5 4z');
const hashAtStart=location.hash;

const standalone=()=>navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;
const photoUrl=p=>`${C.SUPABASE_URL}/storage/v1/object/public/collecta/${p}`;
const rand=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,10);
const when=s=>new Date(s).toLocaleDateString('ja-JP');
const where=s=>[s.country!=='日本'?s.country:'',s.region,s.place].filter(Boolean).join(' ');
const isOn=()=>['home','social','me'].includes(tab);
const H={list:null,top:[]};
const redraw=()=>{if(isOn())render()};
const tagOf=s=>`<span class="tag ${s.status}">${s.status==='done'?'同定済み':STATUS[s.status]}</span>`;
const picsOf=s=>[[s.photo,'表'],[s.photo_back,'裏'],[s.photo_detail,'細部']].filter(p=>p[0]);
function check({data,error}){if(error)throw error;return data}
function fail(e){console.error(e);toast(/col_limit/.test(e?.message)?'上限に達しました。時間をおくか、公開中の標本を減らしてください':'うまくいきませんでした。通信を確認してください')}

/* ---- ログイン ---- */
async function signIn(provider){
  const options={redirectTo:location.origin+location.pathname};
  if(provider==='custom:line'&&standalone())options.queryParams={disable_auto_login:'true'};
  const{error}=await db.auth.signInWithOAuth({provider,options});
  if(error)fail(error);
}
const loginBox=()=>`<div class="card center"><b>ログインすると参加できます</b><p class="sub">見るだけならログインは不要です。公開・いいね・コメント・フォローにはログインしてください。</p>
  <button class="wide line-btn" data-s="login" data-p="custom:line">LINEでログイン</button>
  ${googleOn?'<button class="wide" data-s="login" data-p="google">Googleでログイン</button>':''}</div>`;
/* 最終利用日を記録（collecta4.sql を実行する前は何もしない） */
const ping=()=>db.rpc('col_ping').then(()=>{});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&me&&db)ping()});
let stats=null;
const statsCard=()=>!admin?'':`<h3>利用者（管理者だけに表示）</h3><div class="card">${stats?`<div class="nums three"><div><b>${stats.total}</b>ログインした人</div><div><b>${stats.today}</b>今日使った</div><div><b>${stats.week}</b>7日以内</div></div>
   <p class="sub">30日以内に使った人：${stats.month}人　／　この7日の新規：${stats.new7}人<br>公開されている標本：${stats.posts}件<br>ログインした人だけを数えています。</p>`:'<p class="sub">collecta4.sql を実行すると表示されます。</p>'}</div>`;
async function onSession(s){
  const next=s?.user||null;
  if(next?.id===me?.id&&ready!==null)return;
  me=next;prof=null;admin=false;unread=false;liked.clear();saved.clear();projects=null;project=null;
  if(me&&ready!==false){
    ping();
    prof=(await db.from('col_profiles').select('*').eq('id',me.id).maybeSingle()).data;
    admin=!!(await db.rpc('is_admin')).data;if(prof)keep(prof);
    await checkUnread();
  }
}
/* 名前とルールへの同意。ログイン先の本名は自動で入れない */
function join(then){
  if(!me){toast('先にログインしてください');tab='me';if(dlg.open)dlg.close();render();return}
  if(prof)return then();
  dlg.onclick=null;
  dlg.innerHTML=`<form id="joinf"><h2>はじめに</h2><p class="sub">名前は世界中の人に見えます。本名でなくてOKです。</p>
   <label>表示する名前<input name="name" maxlength="20" required></label>
   <div class="card sub"><b>みんなのルール</b><ul><li>自分で撮った写真、自分の標本だけを公開する</li><li>顔・住所・学校名などの個人情報を載せない</li><li>採集が禁止されている場所や種類のルールを守る</li><li>めずらしい種は、くわしい場所を書かない（乱獲を防ぐため）</li><li>人を傷つけるコメントをしない</li></ul></div>
   <label class="check"><input type="checkbox" required>ルールを守ります</label>
   <div class="row"><span class="grow"></span><button type="button" data-s="close">やめる</button><button class="pri">参加する</button></div></form>`;
  dlg.open||dlg.showModal();
  $('#joinf').onsubmit=async e=>{e.preventDefault();const name=e.target.elements.name.value.trim();if(!name)return;
    try{check(await db.from('col_profiles').insert({id:me.id,name}));prof={id:me.id,name,bio:''};names.set(me.id,name);dlg.close();then()}catch(err){fail(err)}};
}

/* ---- 通知 ---- */
const seenKey=()=>'collecta-seen-'+me.id;
const seen=()=>{try{return localStorage.getItem(seenKey())||''}catch{return ''}};
async function activity(){const{data,error}=await db.rpc('col_activity');if(error)throw error;return data||[]}
async function checkUnread(){
  if(!ready||!me)return;
  try{const a=await activity();unread=a.length>0&&new Date(a[0].at)>new Date(seen()||0)}catch(e){console.error(e)}
}
async function openActivity(){
  const a=await activity(),last=new Date(seen()||0);await loadNames(a.map(x=>x.actor));
  const text={like:x=>`が「${x.title}」にいいねしました`,comment:x=>`が「${x.title}」にコメント：${x.body}`,follow:()=>'があなたをフォローしました',id:x=>`が「${x.title}」を「${x.body}」と同定しました`};
  sheet(`<h2>通知</h2>${a.map(x=>`<button class="note ${new Date(x.at)>last?'new':''}" data-s="${x.specimen?'open':'user'}" data-id="${x.specimen||x.actor}">${av(x.actor)}<span class="grow"><b>${esc(names.get(x.actor)||'')}</b>${esc(text[x.kind](x))}<span class="sub">${ago(x.at)}</span></span></button>`).join('')||'<p class="sub">まだありません。標本を公開すると、反応がここに届きます。</p>'}<button class="wide" data-s="close">閉じる</button>`);
  if(a.length)try{localStorage.setItem(seenKey(),a[0].at)}catch{}
  unread=false;redraw();
}
const ago=t=>{const m=Math.max(0,(Date.now()-new Date(t))/6e4);return m<1?'たった今':m<60?`${m|0}分前`:m<1440?`${m/60|0}時間前`:m<10080?`${m/1440|0}日前`:when(t)};

/* ---- 読みこみ ---- */
async function loadNames(ids){
  const need=[...new Set(ids)].filter(i=>!names.has(i));
  if(need.length)for(const p of check(await db.from('col_profiles').select('id,name,avatar').in('id',need)))keep(p);
}
async function loadLiked(ids){
  if(!me||!ids.length)return;
  for(const l of check(await db.from('col_likes').select('specimen_id').eq('user_id',me.id).in('specimen_id',ids)))liked.add(l.specimen_id);
  for(const l of check(await db.from('col_saves').select('specimen_id').eq('user_id',me.id).in('specimen_id',ids)))saved.add(l.specimen_id);
}
const clean=s=>s.replace(/[,()"'\\%*:_]/g,' ').trim().slice(0,40);
async function load(more){
  if(!ready)return;
  const seq=++V.seq;V.busy=true;if(!more)V.list=[];redraw();
  try{
    const from=more?V.list.length:0;
    let q=db.from('col_specimens').select('*').order('created_at',{ascending:false}).range(from,from+19);
    if(V.mode==='ask')q=q.in('status',['unknown','candidate']);
    if(V.mode==='follow'||V.mode==='saved'){
      const ids=!me?[]:V.mode==='follow'?check(await db.from('col_follows').select('followee').eq('follower',me.id)).map(f=>f.followee)
        :check(await db.from('col_saves').select('specimen_id').eq('user_id',me.id)).map(f=>f.specimen_id).slice(-200);
      q=ids.length?q.in(V.mode==='follow'?'owner':'id',ids):null;
    }
    const rows=q?check(await q):[];
    await loadNames(rows.map(r=>r.owner));await loadLiked(rows.map(r=>r.id));
    if(seq!==V.seq)return;
    V.list=more?[...V.list,...rows]:rows;V.more=rows.length===20;
  }catch(e){if(seq===V.seq)fail(e)}
  V.busy=false;redraw();
}

/* ---- 図鑑・検索 ---- */
async function search(){
  if(!ready)return;
  const seq=++Z.seq;Z.busy=true;redraw();
  try{
    let q=db.from('col_specimens').select('*');
    const word=clean(Z.q),kana=word.replace(/[ぁ-ゖ]/g,c=>String.fromCharCode(c.charCodeAt(0)+96));
    if(word)q=q.or([...new Set([word,kana])].flatMap(w=>['name','sci','family','ord'].map(k=>`${k}.ilike.*${w}*`)).join(','));
    if(Z.region)q=q.eq('region',Z.region);
    if(clean(Z.family))q=q.ilike('family',`*${clean(Z.family)}*`);
    if(/^\d{4}$/.test(Z.year))q=q.gte('found_on',Z.year+'-01-01');
    if(clean(Z.user)){const ids=check(await db.from('col_profiles').select('id').ilike('name',`*${clean(Z.user)}*`).limit(50)).map(p=>p.id);q=ids.length?q.in('owner',ids):null}
    const rows=q?check(await q.order('created_at',{ascending:false}).limit(300)):[];
    await loadNames(rows.map(r=>r.owner));await loadLiked(rows.map(r=>r.id));
    if(seq!==Z.seq)return;
    Z.list=rows;
  }catch(e){if(seq===Z.seq)fail(e)}
  Z.busy=false;redraw();
}
const speciesOf=list=>{const m=new Map();for(const s of list.filter(s=>s.status==='done'))m.set(s.name,[...(m.get(s.name)||[]),s]);return [...m].sort((a,b)=>b[1].length-a[1].length)};
function zukan(){
  const wait=notReady();if(wait)return wait;
  const used=Z.region||Z.family||Z.year||Z.user;
  const form=`<form id="sf"><input name="q" type="search" enterkeyhint="search" placeholder="全ユーザーの公開標本を検索" value="${esc(Z.q)}">
   <details class="card" ${used?'open':''}><summary>条件でしぼる</summary>
   <label>都道府県<select name="region">${opts(PREFS.filter(p=>p!=='海外').map(p=>[p,p]),Z.region,'すべて')}</select></label>
   <label>科<input name="family" placeholder="例：カミキリムシ科" value="${esc(Z.family)}"></label>
   <label>採集年（この年以降）<input name="year" type="number" inputmode="numeric" placeholder="例：2020" value="${esc(Z.year)}"></label>
   <label>投稿者の名前<input name="user" value="${esc(Z.user)}"></label></details><button class="wide pri">検索</button></form>`;
  if(Z.busy||!Z.list)return form+'<p class="sub center">読みこみ中…</p>';
  const sp=speciesOf(Z.list);
  return form+(sp.length?`<h3>種のページ</h3>${sp.slice(0,30).map(([n,a])=>{const p=a.find(s=>s.photo);return `<button class="card row" data-s="species" data-id="${esc(n)}">${p?`<img class="thumb" src="${esc(photoUrl(p.photo))}" loading="lazy" alt="">`:'<span class="thumb none">写真なし</span>'}<span class="grow"><b>${esc(n)}</b><span class="sci">${esc(a[0].sci)}</span></span><span class="sub">${a.length}件</span></button>`}).join('')}`:'')
   +`<h3>標本（${Z.list.length}${Z.list.length===300?'以上':''}件）</h3>${tiles(Z.list.slice(0,90))||''}${Z.list.length?'':'<div class="card sub">見つかりませんでした。</div>'}`;
}
async function openSpecies(name){
  const a=check(await db.from('col_specimens').select('*').eq('name',name).eq('status','done').limit(500));
  const ids=a.length?check(await db.from('col_ids').select('*').in('specimen_id',a.slice(0,150).map(s=>s.id)).order('created_at',{ascending:false}).limit(30)):[];
  await loadNames(ids.map(i=>i.user_id));
  const count=f=>{const m=new Map();for(const s of a){const k=f(s);if(k)m.set(k,(m.get(k)||0)+1)}return [...m].sort((x,y)=>y[1]-x[1])};
  const chips=list=>list.length?`<div class="chips pad">${list.slice(0,12).map(([k,n])=>`<span>${esc(k)} ${n}</span>`).join('')}</div>`:'<p class="sub">記録がありません</p>';
  const months=[...Array(12)].map((_,i)=>a.filter(s=>s.month===i+1).length),max=Math.max(1,...months);
  const shape=MEASURES.map(([k,n,u])=>{const v=a.map(s=>s.measures?.[k]).filter(v=>typeof v==='number');return v.length?`<div class="row line"><span class="sub k">${n}</span><span class="grow">平均 ${+(v.reduce((x,y)=>x+y,0)/v.length).toFixed(2)}${u}（${Math.min(...v)}〜${Math.max(...v)}、${v.length}個体）</span></div>`:''}).join('');
  sheet(`<h2>${esc(name)}</h2><div class="sci">${esc(a[0]?.sci)}</div><div class="two"><div class="card"><b>${a.length}</b>登録標本数</div><div class="card"><b>${new Set(a.map(s=>s.owner)).size}</b>投稿ユーザー数</div></div>
   <h3>標本画像</h3>${tiles(a.filter(s=>s.photo).slice(0,12))}<h3>採集地域</h3>${chips(count(s=>s.country==='日本'?s.region:s.country))}
   <h3>採集時期</h3><div class="months">${months.map((v,i)=>`<div><i style="height:${v/max*40}px"></i><span>${i+1}</span></div>`).join('')}</div>
   <h3>形態的特徴</h3>${shape||'<p class="sub">測定データがまだありません</p>'}
   <h3>同定履歴</h3>${ids.map(i=>`<div class="com">${esc(when(i.created_at))}　${esc(names.get(i.user_id)||'')} → <b>${esc(i.name)}</b>${i.accepted_at?'<span class="tag done">採用</span>':''}</div>`).join('')||'<p class="sub">まだありません</p>'}`,'種のページ');
}

/* ---- 共同研究 ---- */
async function loadProjects(){
  if(!ready||!me||!prof)return;
  try{projects=check(await db.from('col_projects').select('*').order('created_at',{ascending:false}));redraw()}catch(e){fail(e)}
}
function projectsView(){
  const wait=notReady();if(wait)return wait;
  if(!me)return loginBox();
  if(!prof)return '<div class="card center"><p>名前を決めると参加できます。</p><button class="wide pri" data-s="join">参加する</button></div>';
  return `<p class="sub">研究テーマごとに仲間を招待して、測定データを持ち寄れます。データは参加者だけに見えます。</p>
   <button class="wide pri" data-s="p-new">＋ プロジェクトを作る</button><button class="wide" data-s="p-join">招待コードで参加</button>
   ${projects===null?'<p class="sub center">読みこみ中…</p>':projects.map(p=>`<button class="card" data-s="project" data-id="${p.id}"><b>${esc(p.title)}</b><span class="sci">${esc(p.about)}</span></button>`).join('')}`;
}
async function openProject(id){
  const p=check(await db.from('col_projects').select('*').eq('id',id).maybeSingle());if(!p)return toast('このプロジェクトは削除されました');
  const members=check(await db.from('col_members').select('user_id').eq('project_id',id)).map(m=>m.user_id);
  const rows=check(await db.from('col_data').select('*').eq('project_id',id).limit(2000));
  await loadNames(members);project={p,members,rows};drawProject();
}
function drawProject(){
  const{p,members,rows}=project,own=p.owner===me.id,y=dlg.scrollTop;
  sheet(`<h2>${esc(p.title)}</h2><p>${esc(p.about)}</p><div class="card">招待コード <b class="code">${esc(p.code)}</b><p class="sub">一緒に研究する人にだけ教えてください。</p></div>
   <button class="wide pri" data-s="p-send" data-id="${p.id}">自分の測定データを提供・更新</button><p class="sub">参加者 ${members.length}人：${esc(members.map(m=>names.get(m)||'').join('、'))}　／　データ ${rows.length}個体</p>
   ${rows.length?Research.analysis(rows):'<div class="card sub">まだデータがありません。</div>'}
   <button class="wide warn" data-s="${own?'p-delete':'p-leave'}" data-id="${p.id}">${own?'プロジェクトを削除':'プロジェクトを抜ける'}</button>`,'共同研究');
  dlg.scrollTop=y;
}

async function profileData(id){
  const p=check(await db.from('col_profiles').select('*').eq('id',id).maybeSingle());if(!p)return null;
  keep(p);
  const count=async(t,k)=>(await db.from(t).select('*',{count:'exact',head:true}).eq(k,id)).count||0;
  const[posts,followers,following]=await Promise.all([count('col_specimens','owner'),count('col_follows','followee'),count('col_follows','follower')]);
  const list=check(await db.from('col_specimens').select('*').eq('owner',id).order('created_at',{ascending:false}).limit(60));
  return{p,posts,followers,following,list};
}

/* ---- 画面 ---- */
/* 投稿は「標本ラベル」の形で見せる */
const labelOf=s=>`<dl class="label"><div><dt>産地</dt><dd>${esc(where(s)||'非公開')}</dd></div><div><dt>採集日</dt><dd>${esc((s.found_on||'不明').replaceAll('-','.'))}</dd></div>${s.env?`<div><dt>環境</dt><dd>${esc(s.env)}</dd></div>`:''}${s.identifier?`<div><dt>同定</dt><dd>${esc(s.identifier)}</dd></div>`:''}</dl>`;
const postCard=s=>`<article class="card post"><div class="row"><button class="who grow" data-s="user" data-id="${s.owner}">${av(s.owner)}<span>${esc(names.get(s.owner)||'')}<span class="sub">${ago(s.created_at)}</span></span></button>${tagOf(s)}</div>
  <button class="open" data-s="open" data-id="${s.id}">${s.photo?`<img class="shot" src="${esc(photoUrl(s.photo))}" loading="lazy" alt="">`:''}<b>${esc(s.name)}</b> <span class="sci inline">${esc(s.sci)}</span>${s.question?`<span class="ask">${esc(s.question)}</span>`:''}${s.caption?`<span class="cap">${esc(s.caption)}</span>`:''}${labelOf(s)}</button>
  <div class="acts"><button class="act ${liked.has(s.id)?'on':''}" data-s="like" data-id="${s.id}" aria-label="いいね">${HEART}${s.like_count}</button><button class="act" data-s="open" data-id="${s.id}" aria-label="コメント">${TALK}${s.comment_count}</button><button class="act ${saved.has(s.id)?'kept':''}" data-s="save" data-id="${s.id}">${SAVE}${saved.has(s.id)?'保存済み':'保存'}</button><span class="grow"></span><button class="act" data-s="share" data-id="${s.id}" aria-label="シェア">${SHARE}</button></div></article>`;
/* プロフィールや図鑑では、標本箱のように並べる */
const tiles=list=>list.length?`<div class="drawer">${list.map(s=>`<button data-s="open" data-id="${s.id}">${s.photo?`<img src="${esc(photoUrl(s.photo))}" loading="lazy" alt="">`:'<i></i>'}<span>${esc(s.name)}</span></button>`).join('')}</div>`:'';
const tail=empty=>(V.busy?'<p class="sub center">読みこみ中…</p>':V.list.length?'':`<div class="card sub">${empty}</div>`)+(V.more&&!V.busy?'<button class="wide" data-s="more">もっと見る</button>':'');
const listHtml=empty=>V.list.map(postCard).join('')+tail(empty);
const notReady=()=>ready===false?'<div class="card">共有機能は準備中です。<p class="sub">データベースの設定（collecta3.sql）が終わると使えます。</p></div>':ready===null?`<div class="card sub">${failed||'接続しています…'}</div>`:'';
const bell=()=>me&&ready?`<button class="bell ${unread?'dot':''}" data-s="activity" aria-label="通知">${BELL}</button>`:'';
function profileView(d,mine,buttons){
  return `<div class="phead">${av(d.p.id,'huge')}<div class="nums three"><div><b>${d.posts}</b>投稿</div><div><b>${d.followers}</b>フォロワー</div><div><b>${d.following}</b>フォロー中</div></div></div>
   <div class="pbio"><b>${esc(d.p.name)}</b><p>${esc(d.p.bio)}</p></div><div class="pbtns">${buttons}</div>
   ${d.list.length?tiles(d.list):`<div class="empty">${mine?'まだ投稿がありません。「標本庫」で標本を開いて公開しましょう。':'まだ投稿がありません。'}</div>`}`;
}
function view(){
  const wait=notReady();if(wait)return wait;
  if(sub==='ask')return '<p class="sub">種類が分からない標本の相談です。根拠をつけて回答してみましょう。相談するには、標本の状態を「未同定」か「候補あり」にして公開します。</p>'+listHtml('今は相談がありません。');
  const h=`<div class="chips pad">${[['new','新着'],['follow','フォロー中'],['saved','保存した投稿']].map(([k,n])=>`<button data-s="mode" data-m="${k}" class="${V.mode===k?'pri':''}">${n}</button>`).join('')}</div>`;
  if(V.mode==='new')return h+listHtml('まだ投稿がありません。「標本庫」で自分の標本を開くと、公開できます。');
  if(!me)return h+loginBox();
  return h+listHtml(V.mode==='follow'?'フォローしている人の投稿がここに並びます。':'「保存」した投稿がここに並びます。');
}

/* ---- 1件の表示（画面いっぱい） ---- */
function sheet(html,title){dlg.onclick=null;dlg.className=title?'full':'';dlg.innerHTML=(title?`<div class="top"><button class="ib" data-s="close" aria-label="戻る">${icon('M15 5l-7 7 7 7')}</button><b>${esc(title)}</b></div>`:'')+html;dlg.open||dlg.showModal();dlg.scrollTop=0}
dlg.addEventListener('close',()=>dlg.className='');
async function getSpecimen(id){return V.list.find(s=>s.id===id)||Z.list?.find(s=>s.id===id)||check(await db.from('col_specimens').select('*').eq('id',id).maybeSingle())}
async function openSpecimen(id){
  const s=check(await db.from('col_specimens').select('*').eq('id',id).maybeSingle());if(!s)return toast('この標本は削除されました');
  const com=check(await db.from('col_comments').select('*').eq('specimen_id',id).order('created_at').limit(200));
  const ans=check(await db.from('col_ids').select('*').eq('specimen_id',id).order('created_at').limit(100));
  await loadNames([s.owner,...com.map(c=>c.user_id),...ans.map(a=>a.user_id)]);await loadLiked([id]);
  const row=(k,v)=>v?`<div class="row line"><span class="sub k">${k}</span><span class="grow">${esc(v)}</span></div>`:'';
  const mine=me?.id===s.owner,m=s.measures||{};
  sheet(`<button class="who" data-s="user" data-id="${s.owner}">${av(s.owner)}<span>${esc(names.get(s.owner)||'')}</span></button>
   ${picsOf(s).length?`<div class="photos">${picsOf(s).map(([p,n])=>`<figure><img src="${esc(photoUrl(p))}" alt=""><figcaption>${n}</figcaption></figure>`).join('')}</div>`:''}
   <h2>${esc(s.name)} ${tagOf(s)}</h2><div class="sci">${esc(s.sci)}</div>${s.question?`<p class="ask">${esc(s.question)}</p>`:''}${s.caption?`<p class="cap">${esc(s.caption)}</p>`:''}
   ${row('分類',[s.ord,s.family].filter(Boolean).join(' / '))}${row('採集日',(s.found_on||'').replaceAll('-','/'))}${row('場所',where(s))}${row('採集環境',s.env)}
   ${s.lat!=null&&s.lng!=null?`<div class="row line"><span class="sub k">地図</span><a target="_blank" rel="noopener" href="https://maps.apple.com/?ll=${+s.lat},${+s.lng}&z=10">おおよその位置</a></div>`:''}
   ${row('性別',s.sex)}${row('頭数',s.num+'頭')}${row('採集者',s.collector)}${row('同定者',s.identifier)}${MEASURES.map(([k,n,u])=>row(n,typeof m[k]==='number'?m[k]+u:'')).join('')}${row('メモ',s.note)}
   <div class="row"><button class="act ${liked.has(id)?'on':''}" data-s="like" data-id="${id}">${HEART}${s.like_count}</button><button class="act ${saved.has(id)?'kept':''}" data-s="save" data-id="${id}">${SAVE}${saved.has(id)?'保存済み':'保存'}</button><span class="grow"></span><button class="act" data-s="share" data-id="${id}" aria-label="シェア">${SHARE}</button>
   ${mine||admin?`<button class="warn" data-s="remove" data-id="${id}">公開をやめる</button>`:''}${mine?'':`<button data-s="report" data-id="${id}">通報</button>`}</div>
   ${s.status!=='done'||ans.length?`<h3>同定の回答・履歴</h3>${ans.map(a=>`<div class="card"><b>${esc(a.name)}</b> <span class="sci inline">${esc(a.sci)}</span>${a.accepted_at?'<span class="tag done">採用</span>':''}<p>根拠：${esc(a.reason)}</p><span class="sub">${esc(names.get(a.user_id)||'')}・${when(a.created_at)}</span>
     ${mine&&!a.accepted_at?`<button class="wide pri" data-s="accept" data-id="${a.id}" data-sid="${id}">この同定を採用する</button>`:''}${me&&a.user_id===me.id&&!a.accepted_at?`<button class="link" data-s="del-id" data-id="${a.id}" data-sid="${id}">削除</button>`:''}</div>`).join('')||'<p class="sub">まだ回答はありません</p>'}
     ${mine?'':`<form id="af" class="card"><b>同定を回答する</b><label>和名<input name="name" maxlength="60" required></label><label>学名<input name="sci" maxlength="80" autocapitalize="off"></label><label>根拠（どこを見て判断したか）<textarea name="reason" rows="3" maxlength="500" required></textarea></label><button class="wide pri">回答する</button></form>`}`:''}
   <h3>コメント</h3>
   ${com.map(c=>`<div class="com"><button class="who" data-s="user" data-id="${c.user_id}">${av(c.user_id)}${esc(names.get(c.user_id)||'')}</button><p>${esc(c.body)}</p><span class="sub">${when(c.created_at)}</span>
     ${me&&(c.user_id===me.id||mine||admin)?`<button class="link" data-s="del-com" data-id="${c.id}" data-sid="${id}">削除</button>`:''}${me&&c.user_id!==me.id?`<button class="link" data-s="report" data-id="${id}" data-c="${c.id}">通報</button>`:''}</div>`).join('')||'<p class="sub">まだコメントはありません</p>'}
   <form id="cf">${me&&prof?av(me.id):''}<textarea name="body" rows="1" maxlength="500" placeholder="コメントを追加…" required></textarea><button class="send">送る</button></form>`,'標本');
  $('#cf').onsubmit=e=>{e.preventDefault();const body=e.target.elements.body.value.trim();if(!body)return;
    join(async()=>{try{check(await db.from('col_comments').insert({specimen_id:id,user_id:me.id,body}));bump(id,'comment_count',1);redraw();await openSpecimen(id)}catch(err){fail(err)}})};
  const af=$('#af');if(af)af.onsubmit=e=>{e.preventDefault();const v=Object.fromEntries(new FormData(af));
    join(async()=>{try{check(await db.from('col_ids').insert({specimen_id:id,user_id:me.id,name:v.name.trim(),sci:v.sci.trim(),reason:v.reason.trim()}));toast('回答しました');await openSpecimen(id)}catch(err){fail(err)}})};
}
const bump=(id,k,d)=>{for(const x of new Set([...V.list,...(Z.list||[])]))if(x.id===id)x[k]+=d};

/* ---- ユーザー ---- */
async function openUser(id){
  const d=await profileData(id);if(!d)return toast('この人は退会しました');
  let follows=false,blocked=false;
  if(me&&me.id!==id){
    follows=!!check(await db.from('col_follows').select('followee').eq('follower',me.id).eq('followee',id)).length;
    blocked=!!check(await db.from('col_blocks').select('blocked').eq('blocker',me.id).eq('blocked',id)).length;
  }
  sheet(profileView(d,me?.id===id,me?.id===id?'':`<button class="${follows?'':'pri'}" data-s="follow" data-id="${id}" data-on="${follows?1:''}">${follows?'フォロー中':'フォローする'}</button><button data-s="block" data-id="${id}" data-on="${blocked?1:''}">${blocked?'ブロック解除':'ブロック'}</button>`),d.p.name);
}

/* ---- 自分の標本を公開する ---- */
const myPost=async localId=>check(await db.from('col_specimens').select('*').eq('owner',me.id).eq('local_id',localId).maybeSingle());
async function publishBox(x){
  const box=$('#pub');if(!box||!ready)return;
  if(!me){box.innerHTML='<p class="sub">「マイページ」でログインすると、この標本を公開できます。</p>';return}
  try{
    const post=await myPost(x.id);
    if($('#pub')!==box)return;
    box.innerHTML=post?`<p class="sub">この標本は公開中です。</p><button class="wide" id="pubgo">公開中の内容を更新</button><button class="wide warn" id="pubstop">公開をやめる</button>`:'<button class="wide pri" id="pubgo">みんなに公開する</button>';
    /* 同定相談で採用した結果を、手元の標本にも反映できる */
    if(post&&post.status==='done'&&post.identifier&&post.name!==x.name){
      box.insertAdjacentHTML('afterbegin',`<button class="wide pri" id="pubsync">同定結果「${esc(post.name)}」を手元の標本に反映</button>`);
      $('#pubsync').onclick=async()=>{await put({...x,name:post.name,sci:post.sci,identifier:post.identifier,status:'done'});toast('反映しました');dlg.close();render()};
    }
    $('#pubgo').onclick=()=>join(()=>publishForm(x,post));
    if(post)$('#pubstop').onclick=async()=>{if(!confirm('公開をやめますか？いいねとコメントも消えます。端末の標本は残ります。'))return;try{await unpublish(post);toast('公開をやめました');publishBox(x)}catch(e){fail(e)}};
  }catch(e){console.error(e)}
}
function publishForm(x,post){
  const abroad=x.pref==='海外',consult=(x.status||'done')!=='done',hasM=x.measures&&Object.keys(x.measures).length;
  const pics=[[x.photo,'photo'],[x.photoBack,'photo_back'],[x.photoDetail,'photo_detail']];
  sheet(`<form id="pf"><h2>${post?'公開内容を更新':consult?'同定相談として公開':'みんなに公開'}</h2><p class="sub">ここに出ている内容が、世界中の人に見えます。保管場所と標本番号は公開されません。</p>
   <div class="photos">${pics.filter(p=>p[0]).map(p=>`<figure><img src="${esc(p[0])}" alt=""></figure>`).join('')}</div><b>${esc(x.name)}</b> ${badge(x.status)}<span class="sci">${esc(x.sci)}</span><p class="sub">${esc([(x.date||'').replaceAll('-','/'),x.sex,(x.count||1)+'頭',x.identifier&&'同定：'+x.identifier].filter(Boolean).join('・'))}</p>
   ${consult?`<label>質問（見てほしい所など）<textarea name="question" rows="2" maxlength="300" placeholder="例：この個体は何という種類でしょうか？">${esc(post?.question||'')}</textarea></label>`:''}
   <label>ひとこと<textarea name="caption" rows="2" maxlength="300">${esc(post?.caption||'')}</textarea></label>
   <label>国<select name="country" required>${opts(COUNTRIES.map(c=>[c,c]),abroad?'':post?.country||'日本','選んでください')}</select></label>
   <label>都道府県・州<input name="region" maxlength="40" value="${esc(abroad?'':x.pref)}"></label>
   <label>地名（空欄にできます。自宅の場所は書かないで）<input name="place" maxlength="60" value="${esc(x.place)}"></label>
   <label>採集環境<input name="env" maxlength="100" value="${esc(x.env)}"></label>
   ${x.lat?'<label class="check"><input type="checkbox" name="pos">おおよその位置（約10km）を公開</label>':''}
   ${hasM?'<label class="check"><input type="checkbox" name="meas" checked>測定データを公開</label>':''}
   ${x.collector?`<label class="check"><input type="checkbox" name="col">採集者名「${esc(x.collector)}」を公開</label>`:''}
   ${x.note?`<label class="check"><input type="checkbox" name="memo">メモを公開</label><p class="sub">${esc(x.note)}</p>`:''}
   <div class="row"><span class="grow"></span><button type="button" data-s="close">やめる</button><button class="pri">${post?'更新する':'公開する'}</button></div></form>`);
  const f=$('#pf');
  f.onsubmit=async e=>{e.preventDefault();const el=f.elements,btn=f.querySelector('button.pri');btn.disabled=true;btn.textContent='送信中…';
    const paths={photo:'',photo_back:'',photo_detail:''},sent=[];
    try{
      for(const[src,col]of pics){if(!src)continue;const path=`${me.id}/${rand()}.jpg`;
        check(await db.storage.from('collecta').upload(path,await small(src),{contentType:'image/jpeg',cacheControl:'31536000'}));sent.push(path);paths[col]=path}
      check(await db.from('col_specimens').upsert({owner:me.id,local_id:x.id,name:x.name.slice(0,60),sci:(x.sci||'').slice(0,80),ord:(x.order||'').slice(0,40),family:(x.family||'').slice(0,40),
        found_on:x.date||null,country:el.country.value,region:el.region.value.trim(),place:el.place.value.trim().slice(0,60),env:el.env.value.trim(),
        lat:el.pos?.checked?+(+x.lat).toFixed(1):null,lng:el.pos?.checked?+(+x.lng).toFixed(1):null,sex:x.sex||'',num:Math.min(99999,Math.max(1,Math.round(+x.count)||1)),
        collector:el.col?.checked?x.collector.slice(0,40):'',note:el.memo?.checked?x.note.slice(0,1000):'',caption:el.caption.value.trim(),question:el.question?.value.trim()||'',
        status:x.status||'done',identifier:(x.identifier||'').slice(0,40),measures:el.meas?.checked?x.measures:{},...paths},{onConflict:'owner,local_id'}));
      const old=post?picsOf(post).map(p=>p[0]):[];if(old.length)await db.storage.from('collecta').remove(old);
      dlg.close();toast(post?'更新しました':'公開しました');open();
    }catch(err){if(sent.length)await db.storage.from('collecta').remove(sent);btn.disabled=false;btn.textContent=post?'更新する':'公開する';fail(err)}};
}
/* 通信量を減らすため、公開用は小さくする（作り直すので撮影場所などの情報も残らない） */
const small=src=>new Promise((ok,ng)=>{const img=new Image();
  img.onload=()=>{const k=Math.min(1,1000/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);c.toBlob(b=>b?ok(b):ng(new Error('image')),'image/jpeg',0.76)};
  img.onerror=()=>ng(new Error('image'));img.src=src});
async function unpublish(post){
  check(await db.from('col_specimens').delete().eq('id',post.id));
  const paths=picsOf(post).map(p=>p[0]);if(paths.length)await db.storage.from('collecta').remove(paths);
  if(Z.list)Z.list=Z.list.filter(s=>s.id!==post.id);
  V.list=V.list.filter(s=>s.id!==post.id);
}
/* 端末の標本を消すとき、公開中なら一緒に下げるか聞く */
async function onDelete(localId){
  if(!ready||!me)return;
  try{const post=await myPost(localId);if(post&&confirm('この標本は公開中です。公開もやめますか？'))await unpublish(post)}
  catch(e){console.error(e);toast('公開の状態を確認できませんでした。「みんな」→「自分」で確認してください')}
}

/* アイコンは正方形に切り抜いて小さくする */
const square=file=>new Promise((ok,ng)=>{const img=new Image(),src=URL.createObjectURL(file);
  img.onload=()=>{const n=Math.min(img.width,img.height),c=document.createElement('canvas');c.width=c.height=128;
    c.getContext('2d').drawImage(img,(img.width-n)/2,(img.height-n)/2,n,n,0,0,128,128);URL.revokeObjectURL(src);ok(c.toDataURL('image/jpeg',0.8))};
  img.onerror=()=>ng(new Error('image'));img.src=src});

/* ---- 操作 ---- */
const ACT={
  login:el=>signIn(el.dataset.p),
  close:()=>dlg.close(),
  join:()=>join(()=>{render();open()}),
  mode:el=>{V.mode=el.dataset.m;checkUnread().then(redraw);load()},
  save:el=>{const id=el.dataset.id;join(async()=>{try{const on=saved.has(id);
    check(on?await db.from('col_saves').delete().eq('specimen_id',id).eq('user_id',me.id):await db.from('col_saves').insert({specimen_id:id,user_id:me.id}));
    on?saved.delete(id):saved.add(id);redraw();if(el.isConnected){el.classList.toggle('kept',!on);el.innerHTML=SAVE+(on?'保存':'保存済み')}}catch(e){fail(e)}})},
  species:el=>openSpecies(el.dataset.id),
  accept:async el=>{if(!confirm('この同定を採用しますか？標本の種名が書きかわります。'))return;check(await db.rpc('col_accept',{answer:+el.dataset.id}));toast('採用しました');await openSpecimen(el.dataset.sid);open()},
  'del-id':async el=>{if(!confirm('回答を削除しますか？'))return;check(await db.from('col_ids').delete().eq('id',+el.dataset.id));await openSpecimen(el.dataset.sid)},
  project:el=>openProject(el.dataset.id),
  'p-new':()=>{sheet(`<form id="nf"><h2>プロジェクトを作る</h2><label>テーマ<input name="title" maxlength="60" required placeholder="例：関東地方のゴミムシダマシ科の形態比較"></label><label>説明<textarea name="about" rows="3" maxlength="300"></textarea></label><div class="row"><span class="grow"></span><button type="button" data-s="close">やめる</button><button class="pri">作る</button></div></form>`);
    $('#nf').onsubmit=async e=>{e.preventDefault();const el=e.target.elements;try{const id=check(await db.rpc('col_new_project',{ptitle:el.title.value.trim(),pabout:el.about.value.trim()}));await loadProjects();await openProject(id)}catch(err){fail(err)}}},
  'p-join':async()=>{const code=prompt('招待コードを入力してください');if(!code?.trim())return;const r=await db.rpc('col_join',{invite:code.trim()});
    if(r.error)return toast('このコードでは参加できません');await loadProjects();await openProject(r.data)},
  'p-send':async el=>{const pid=el.dataset.id,rows=Research.mine();if(!rows.length)return toast('測定データが入った標本がありません');
    const names_=[...new Set(rows.map(r=>r.name))];
    sheet(`<form id="sd"><h2>データを提供</h2><p class="sub">提供するのは、種名・都道府県・性別・測定値だけです。写真や地名は送りません。前に提供した分は置きかわります。</p>
      ${names_.map(n=>`<label class="check"><input type="checkbox" name="n" value="${esc(n)}">${esc(n)}（${rows.filter(r=>r.name===n).length}個体）</label>`).join('')}
      <div class="row"><span class="grow"></span><button type="button" data-s="project" data-id="${esc(pid)}">戻る</button><button class="pri">提供する</button></div></form>`);
    $('#sd').onsubmit=async e=>{e.preventDefault();const pick=new FormData(e.target).getAll('n');
      try{check(await db.from('col_data').delete().eq('project_id',pid).eq('user_id',me.id));
        const send=rows.filter(r=>pick.includes(r.name)).slice(0,500).map(r=>({project_id:pid,user_id:me.id,local_id:r.id,name:r.name.slice(0,60),region:r.pref||'',sex:r.sex||'',measures:r.measures}));
        if(send.length)check(await db.from('col_data').insert(send));toast(`${send.length}個体を提供しました`);await openProject(pid)}catch(err){fail(err)}}},
  'p-delete':async el=>{if(!confirm('プロジェクトと提供されたデータを削除しますか？'))return;check(await db.from('col_projects').delete().eq('id',el.dataset.id));dlg.close();await loadProjects()},
  'p-leave':async el=>{if(!confirm('プロジェクトを抜けますか？提供したデータも消えます。'))return;check(await db.from('col_members').delete().eq('project_id',el.dataset.id).eq('user_id',me.id));dlg.close();await loadProjects()},
  menu:()=>sheet(`<button class="wide" data-s="blocks">ブロックした人</button>${admin?'<button class="wide" data-s="reports">通報の確認（管理者）</button>':''}<button class="wide" data-s="logout">ログアウト</button><button class="wide warn" data-s="leave">公開したデータを全部消す</button>`,'設定'),
  more:()=>load(true),
  open:el=>openSpecimen(el.dataset.id),
  user:el=>openUser(el.dataset.id),
  like:el=>{const id=el.dataset.id;join(async()=>{try{
    const on=liked.has(id);
    check(on?await db.from('col_likes').delete().eq('specimen_id',id).eq('user_id',me.id):await db.from('col_likes').insert({specimen_id:id,user_id:me.id}));
    on?liked.delete(id):liked.add(id);
    bump(id,'like_count',on?-1:1);
    const n=Math.max(0,+el.textContent+(on?-1:1));
    redraw();if(el.isConnected){el.classList.toggle('on',!on);el.innerHTML=HEART+n}
  }catch(e){fail(e)}})},
  follow:el=>join(async()=>{try{const id=el.dataset.id;
    check(el.dataset.on?await db.from('col_follows').delete().eq('follower',me.id).eq('followee',id):await db.from('col_follows').insert({follower:me.id,followee:id}));
    await openUser(id);if(V.mode==='follow')load()}catch(e){fail(e)}}),
  block:el=>join(async()=>{try{const id=el.dataset.id;
    if(el.dataset.on)check(await db.from('col_blocks').delete().eq('blocker',me.id).eq('blocked',id));
    else{if(!confirm('ブロックしますか？この人の投稿が見えなくなり、あなたの投稿にコメントできなくなります。'))return;
      check(await db.from('col_blocks').insert({blocker:me.id,blocked:id}));await db.from('col_follows').delete().eq('follower',me.id).eq('followee',id)}
    await openUser(id);load()}catch(e){fail(e)}}),
  report:el=>join(async()=>{const reason=prompt('通報する理由を書いてください');if(!reason?.trim())return;
    try{check(await db.from('col_reports').insert({specimen_id:el.dataset.id,comment_id:el.dataset.c?+el.dataset.c:null,reason:reason.trim().slice(0,300)}));toast('通報しました')}catch(e){fail(e)}}),
  'del-com':async el=>{if(!confirm('コメントを削除しますか？'))return;check(await db.from('col_comments').delete().eq('id',+el.dataset.id));bump(el.dataset.sid,'comment_count',-1);redraw();await openSpecimen(el.dataset.sid)},
  remove:async el=>{if(!confirm('この公開を取り下げますか？'))return;const s=await getSpecimen(el.dataset.id);await unpublish(s);dlg.close();toast('取り下げました');redraw();open()},
  'edit-profile':()=>{let avatar=prof.avatar||'';
    sheet(`<form id="ef"><h2>プロフィール</h2><div class="center" id="avp"></div><label class="btn wide">アイコンの写真を選ぶ<input type="file" id="avf" accept="image/*" hidden></label><label>名前<input name="name" maxlength="20" required value="${esc(prof.name)}"></label><label>ひとこと（好きな虫など）<textarea name="bio" rows="3" maxlength="200">${esc(prof.bio)}</textarea></label>
      <div class="row"><span class="grow"></span><button type="button" data-s="close">やめる</button><button class="pri">保存</button></div></form>`);
    const show=()=>{$('#avp').innerHTML=avatar?`<img class="av huge" src="${esc(avatar)}" alt="">`:''};show();
    $('#avf').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{avatar=await square(file);show()}catch(err){toast('画像を読み込めません')}};
    $('#ef').onsubmit=async e=>{e.preventDefault();const name=e.target.elements.name.value.trim(),bio=e.target.elements.bio.value.trim();if(!name)return;
      const next={name,bio,avatar};
      try{check(await db.from('col_profiles').update(next).eq('id',me.id));Object.assign(prof,next);keep(prof);if(V.own)Object.assign(V.own.p,next);dlg.close();render()}catch(err){fail(err)}}},
  activity:()=>openActivity(),
  share:async el=>{const x=await getSpecimen(el.dataset.id);if(!x)return;const url=location.origin+location.pathname+'?s='+x.id;
    try{if(navigator.share)await navigator.share({title:'Collecta',text:`${x.name}の標本`,url});else{await navigator.clipboard.writeText(url);toast('リンクをコピーしました')}}catch(e){if(e.name!=='AbortError')toast('シェアできませんでした')}},
  blocks:async()=>{const ids=check(await db.from('col_blocks').select('blocked').eq('blocker',me.id)).map(b=>b.blocked);await loadNames(ids);
    sheet(`<h2>ブロックした人</h2>${ids.map(i=>`<button class="wide" data-s="user" data-id="${i}">${esc(names.get(i)||'')}</button>`).join('')||'<p class="sub">いません</p>'}<button class="wide" data-s="close">閉じる</button>`)},
  reports:async()=>{const r=check(await db.from('col_reports').select('*').order('created_at',{ascending:false}).limit(100));
    sheet(`<h2>通報</h2>${r.map(x=>`<div class="card"><p>${esc(x.reason)}</p><span class="sub">${when(x.created_at)}${x.comment_id?'・コメント':''}</span><div class="row"><button data-s="open" data-id="${x.specimen_id}">内容を見る</button><button data-s="done" data-id="${x.id}">対応済み</button></div></div>`).join('')||'<p class="sub">ありません</p>'}<button class="wide" data-s="close">閉じる</button>`)},
  done:async el=>{check(await db.from('col_reports').delete().eq('id',+el.dataset.id));await ACT.reports()},
  logout:async()=>{dlg.close();await db.auth.signOut({scope:'local'});await onSession(null);V.own=null;V.mode='new';redraw();open()},
  leave:async()=>{if(!confirm('公開した標本・写真・コメント・フォローを全部消します。元に戻せません。端末の標本は残ります。'))return;dlg.close();
    const paths=check(await db.from('col_specimens').select('photo,photo_back,photo_detail').eq('owner',me.id)).flatMap(s=>picsOf(s).map(p=>p[0]));
    if(paths.length)check(await db.storage.from('collecta').remove(paths));
    check(await db.from('col_profiles').delete().eq('id',me.id));prof=null;names.delete(me.id);liked.clear();toast('消しました');V.own=null;V.mode='new';redraw();open()},
};
document.addEventListener('click',e=>{const el=e.target.closest('[data-s]');if(!el||(!db&&el.dataset.s!=='close'))return;e.preventDefault();Promise.resolve(ACT[el.dataset.s]?.(el)).catch(fail)});
document.addEventListener('submit',e=>{if(e.target.id!=='sf')return;e.preventDefault();
  const el=e.target.elements;for(const k of['q','region','family','year','user'])Z[k]=el[k].value.trim();document.activeElement?.blur();search()});
/* いま開いている画面の内容を読みこむ */
function open(){
  if(!ready)return;
  if(tab==='home')loadHome();
  else if(tab==='me')loadMe();
  else if(tab!=='social')return;
  else if(sub==='zukan')search();
  else if(sub==='lab')loadProjects();
  else{if(sub==='ask')V.mode='ask';else if(V.mode==='ask')V.mode='new';load()}
}
async function loadHome(){
  try{
    const get=async col=>check(await db.from('col_specimens').select('*').order(col,{ascending:false}).limit(col==='like_count'?6:3));
    const[list,top]=await Promise.all([get('created_at'),get('like_count')]);
    const rows=[...list,...top];await loadNames(rows.map(r=>r.owner));await loadLiked(rows.map(r=>r.id));
    H.list=list;H.top=top;V.list=list;redraw();
  }catch(e){console.error(e)}
}
async function loadMe(){
  if(!me||!prof)return;
  try{if(admin)stats=(await db.rpc('col_admin_stats')).data||null;V.own=await profileData(me.id);redraw()}catch(e){fail(e)}
}
function home(){
  if(!ready||!H.list?.length)return '';
  return `<h3>新着の投稿</h3>${H.list.map(postCard).join('')}<h3>おすすめの標本</h3>${tiles(H.top)}`;
}
function mypage(){
  const wait=notReady();if(wait)return wait;
  if(!me)return loginBox();
  if(!prof)return '<div class="card center"><p>名前を決めると参加できます。</p><button class="wide pri" data-s="join">参加する</button><button class="wide" data-s="logout">ログアウト</button></div>';
  if(!V.own)return '<p class="sub center">読みこみ中…</p>';
  return profileView(V.own,true,`<button data-s="edit-profile">プロフィールを編集</button><button data-s="menu">設定</button>`)+statsCard();
}

/* ---- 初めて開いた人への案内：1. ホーム画面に追加 → 2. LINEでログイン ---- */
let installer=null;
addEventListener('beforeinstallprompt',e=>{e.preventDefault();installer=e;const b=$('#w-install');if(b)b.hidden=false});
const flag=(k,v)=>{try{if(v)localStorage.setItem(k,'1');return !!localStorage.getItem(k)}catch{return true}};
const hasSession=()=>{try{return !!localStorage.getItem('collecta-auth')}catch{return true}};
const isIOS=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const howTo=()=>`<ol>${(isIOS()?['画面の共有ボタン（四角から上向きの矢印）を押す','「ホーム画面に追加」を押す','右上の「追加」を押す']:['ブラウザ右上のメニュー（︙）を押す','「ホーム画面に追加」または「アプリをインストール」を押す','「インストール」を押す']).map(t=>`<li>${t}</li>`).join('')}</ol>`;
/* ブラウザ（サイト）で開いている間は、下にアプリ版をすすめる。×で閉じると、そのタブでは出さない */
const closed=v=>{try{if(v)sessionStorage.setItem('collecta-banner','1');return !!sessionStorage.getItem('collecta-banner')}catch{return false}};
function banner(){
  if(standalone()||closed())return;
  const b=document.createElement('div');b.id='getapp';
  b.innerHTML='<img src="icon-192.png" alt=""><span class="grow"><b>アプリ版がおすすめ</b><span class="sub">ホーム画面に追加して使えます</span></span><button class="pri" id="getapp-go">入手する</button><button class="x" id="getapp-x" aria-label="閉じる">×</button>';
  document.body.appendChild(b);document.body.classList.add('has-getapp');
}
const hideBanner=()=>{$('#getapp')?.remove();document.body.classList.remove('has-getapp')};
addEventListener('appinstalled',()=>{closed(true);hideBanner()});
addEventListener('DOMContentLoaded',banner);
document.addEventListener('click',async e=>{
  const id=e.target.closest('#getapp button')?.id;if(!id)return;
  if(id==='getapp-x'){closed(true);hideBanner();return}
  if(installer){const ask=installer;installer=null;ask.prompt();await ask.userChoice;return}
  sheet(`<h2>アプリの入れ方</h2>${howTo()}<p class="sub">追加できたら、ホーム画面のCollectaアイコンから開いてください。追加済みの人も、そちらから開けます。</p><button class="wide" data-s="close">閉じる</button>`);
});
let wel=null,step='';
function closeWelcome(){wel?.close();wel?.remove();wel=null;step=''}
function welcome(){
  if(!wel){
    wel=document.createElement('dialog');wel.id='welcome';document.body.appendChild(wel);
    wel.addEventListener('cancel',e=>{e.preventDefault();next(true)});
  }
  if(!standalone()&&!flag('collecta-asked-install')){
    step='install';
    wel.innerHTML=`<img src="icon-192.png" alt=""><h2>Collectaをインストールしますか？</h2><p class="sub">ホーム画面に追加すると、アプリのように使えます。</p>
      <button class="wide pri" id="w-install" ${installer?'':'hidden'}>インストールする</button>
      ${howTo()}<p class="sub">追加できたら、ホーム画面のCollectaアイコンから開いてください。</p>
      <button class="wide" id="w-next">追加した・あとで</button>`;
  }else if(!hasSession()&&!flag('collecta-asked-login')&&ready!==false){
    step='login';
    wel.innerHTML=`<img src="icon-192.png" alt=""><h2>LINEでログインしてください</h2><p class="sub">ログインすると、標本の公開、いいね、コメント、同定相談、共同研究が使えます。</p>
      <button class="wide line-btn" id="w-line" ${db?'':'disabled'}>${db?'LINEでログイン':'接続しています…'}</button>
      ${googleOn?'<button class="wide" id="w-google">Googleでログイン</button>':''}
      <button class="link" id="w-skip">ログインせずに使う</button>`;
  }else return closeWelcome();
  wel.open||wel.showModal();
}
function next(){flag(step==='install'?'collecta-asked-install':'collecta-asked-login',true);welcome()}
document.addEventListener('click',async e=>{
  const id=e.target.closest('#welcome button')?.id;if(!id)return;
  if(id==='w-next'||id==='w-skip')next();
  else if(id==='w-install'&&installer){const ask=installer;installer=null;ask.prompt();const r=await ask.userChoice;if(r.outcome==='accepted')next();else $('#w-install').hidden=true}
  else if((id==='w-line'||id==='w-google')&&db){flag('collecta-asked-login',true);signIn(id==='w-line'?'custom:line':'google')}
});

/* ---- はじまり ---- */
async function start(){
  if(!C.SUPABASE_URL){ready=false;return}
  if(/\bLine\//.test(navigator.userAgent)&&!/openExternalBrowser=1/.test(location.search)){const q=new URLSearchParams(location.search);q.set('openExternalBrowser','1');location.replace(location.pathname+'?'+q);return}
  fetch(`${C.SUPABASE_URL}/auth/v1/settings`,{headers:{apikey:C.SUPABASE_ANON_KEY}}).then(r=>r.json()).then(s=>{if(s.external?.google){googleOn=true;redraw()}}).catch(()=>{});
  if(shared)tab='social';
  if(!/access_token=|error_description=/.test(hashAtStart))addEventListener('DOMContentLoaded',welcome);
  if(/access_token=|error_description=/.test(hashAtStart)){tab='me';if(/error_description=/.test(hashAtStart))setTimeout(()=>toast('ログインできませんでした'),500)}
  const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
  s.onerror=()=>{if(step==='login')closeWelcome();failed='接続できません。通信できる場所で開き直してください。';redraw()};
  s.onload=async()=>{try{
    /* Study yoooo! と同じサイトなので、ログイン情報の保存名を分ける */
    db=supabase.createClient(C.SUPABASE_URL,C.SUPABASE_ANON_KEY,{auth:{storageKey:'collecta-auth'}});
    const{data}=await db.auth.getSession();
    const test=await db.from('col_specimens').select('id,status').limit(1);
    const test3=await db.from('col_ids').select('id').limit(1);
    if([test,test3].some(t=>t.error&&/42P01|42703|PGRST205/.test(t.error.code))){ready=false;redraw();if(step==='login')closeWelcome();return}
    check(test);
    
    await onSession(data.session);ready=true;redraw();open();
    if(step==='login'){if(me)closeWelcome();else welcome()}
    if(shared&&/^[\w-]{1,40}$/.test(shared)){history.replaceState(null,'',location.pathname);openSpecimen(shared).catch(fail)}
    db.auth.onAuthStateChange((ev,sess)=>{if(ev==='SIGNED_IN'||ev==='SIGNED_OUT')setTimeout(async()=>{const before=me?.id;await onSession(sess);if(before!==me?.id){redraw();open()}},0)});
  }catch(e){console.error(e);failed='接続できません。時間をおいて開き直してください。';redraw()}};
  document.head.appendChild(s);
}
start();
return{view,zukan,bell,open,home,mypage,projects:projectsView,loadProjects,redrawProject:drawProject,publishBox,onDelete};
})();
