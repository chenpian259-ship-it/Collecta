'use strict';
/* みんなの標本（共有・SNS）。app.js の $ esc opts toast dlg PREFS を使う */
const Social=(()=>{
const C=window.CONFIG||{};
let v2=false,unread=false,shared=new URLSearchParams(location.search).get('s'),db,me=null,prof=null,admin=false,ready=null,googleOn=false,failed='';
const V={mode:'new',q:'',country:'',region:'',month:'',list:[],more:false,summary:null,busy:false,seq:0};
const names=new Map(),avatars=new Map(),liked=new Set();
const av=(id,cls='')=>avatars.get(id)?`<img class="av ${cls}" src="${esc(avatars.get(id))}" alt="">`:`<span class="av ${cls}">${esc([...(names.get(id)||'?')][0])}</span>`;
const keep=p=>{names.set(p.id,p.name);avatars.set(p.id,/^data:image\/jpeg;base64,/.test(p.avatar)?p.avatar:'')};
const COUNTRIES='日本 韓国 中国 台湾 フィリピン ベトナム タイ ラオス カンボジア ミャンマー マレーシア シンガポール インドネシア インド ネパール スリランカ モンゴル ロシア トルコ イスラエル イギリス フランス ドイツ イタリア スペイン ポルトガル オランダ ベルギー スイス オーストリア ポーランド チェコ ギリシャ スウェーデン ノルウェー フィンランド デンマーク アメリカ カナダ メキシコ コスタリカ パナマ コロンビア エクアドル ペルー ブラジル ボリビア チリ アルゼンチン エジプト モロッコ ケニア タンザニア ウガンダ カメルーン コンゴ 南アフリカ マダガスカル オーストラリア ニュージーランド パプアニューギニア'.split(' ');
const icon=d=>`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const BELL=icon('M6 17V11a6 6 0 0 1 12 0v6l2 1H4zM10 21h4'),SHARE=icon('M12 15V4M8 8l4-4 4 4M6 12H5v8h14v-8h-1');
const HEART=icon('M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z'),TALK=icon('M4 5h16v11H9l-5 4z');
const hashAtStart=location.hash;

const standalone=()=>navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;
const photoUrl=p=>`${C.SUPABASE_URL}/storage/v1/object/public/collecta/${p}`;
const rand=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,10);
const when=s=>new Date(s).toLocaleDateString('ja-JP');
const where=s=>[s.country!=='日本'?s.country:'',s.region,s.place].filter(Boolean).join(' ');
const isOn=()=>tab==='social';
const redraw=()=>{if(isOn())render()};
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
async function onSession(s){
  const next=s?.user||null;
  if(next?.id===me?.id&&ready!==null)return;
  me=next;prof=null;admin=false;unread=false;liked.clear();
  if(me&&ready!==false){
    prof=(await db.from('col_profiles').select('*').eq('id',me.id).maybeSingle()).data;
    admin=!!(await db.rpc('is_admin')).data;if(prof)keep(prof);
    await checkUnread();
  }
}
/* 名前とルールへの同意。ログイン先の本名は自動で入れない */
function join(then){
  if(!me){toast('先にログインしてください');V.mode='me';tab='social';if(dlg.open)dlg.close();render();return}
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
  if(!v2||!me)return;
  try{const a=await activity();unread=a.length>0&&new Date(a[0].at)>new Date(seen()||0)}catch(e){console.error(e)}
}
async function openActivity(){
  const a=await activity(),last=new Date(seen()||0);await loadNames(a.map(x=>x.actor));
  const text={like:x=>`が「${x.title}」にいいねしました`,comment:x=>`が「${x.title}」にコメント：${x.body}`,follow:()=>'があなたをフォローしました'};
  sheet(`<h2>通知</h2>${a.map(x=>`<button class="note ${new Date(x.at)>last?'new':''}" data-s="${x.specimen?'open':'user'}" data-id="${x.specimen||x.actor}">${av(x.actor)}<span class="grow"><b>${esc(names.get(x.actor)||'')}</b>${esc(text[x.kind](x))}<span class="sub">${ago(x.at)}</span></span></button>`).join('')||'<p class="sub">まだありません。標本を公開すると、反応がここに届きます。</p>'}<button class="wide" data-s="close">閉じる</button>`);
  if(a.length)try{localStorage.setItem(seenKey(),a[0].at)}catch{}
  unread=false;redraw();
}
const ago=t=>{const m=Math.max(0,(Date.now()-new Date(t))/6e4);return m<1?'たった今':m<60?`${m|0}分前`:m<1440?`${m/60|0}時間前`:m<10080?`${m/1440|0}日前`:when(t)};

/* ---- 読みこみ ---- */
async function loadNames(ids){
  const need=[...new Set(ids)].filter(i=>!names.has(i));
  if(need.length)for(const p of check(await db.from('col_profiles').select(v2?'id,name,avatar':'id,name').in('id',need)))keep(p);
}
async function loadLiked(ids){
  if(!me||!ids.length)return;
  for(const l of check(await db.from('col_likes').select('specimen_id').eq('user_id',me.id).in('specimen_id',ids)))liked.add(l.specimen_id);
}
const clean=s=>s.replace(/[,()"'\\%*:_]/g,' ').trim().slice(0,40);
function filter(q){
  const word=clean(V.q);
  if(word){const kana=word.replace(/[ぁ-ゖ]/g,c=>String.fromCharCode(c.charCodeAt(0)+96));
    q=q.or([...new Set([word,kana])].flatMap(w=>['name','sci','family','ord'].map(k=>`${k}.ilike.*${w}*`)).join(','))}
  if(V.country)q=q.eq('country',V.country);
  if(V.region)q=q.eq('region',V.region);
  if(V.month)q=q.eq('month',+V.month);
  return q;
}
const searching=()=>!!(V.q||V.country||V.region||V.month);
async function load(more){
  if(!ready)return;
  const seq=++V.seq;V.busy=true;if(!more){V.list=[];V.summary=null}redraw();
  try{
    if(V.mode==='me'){
      const own=me&&prof?await profileData(me.id):null;
      if(seq!==V.seq)return;
      V.own=own;V.busy=false;redraw();return;
    }
    let q=db.from('col_specimens').select('*');
    if(V.mode==='top')q=q.order('like_count',{ascending:false});
    q=q.order('created_at',{ascending:false}).range(more?V.list.length:0,(more?V.list.length:0)+19);
    if(V.mode==='follow'){
      const ids=me?check(await db.from('col_follows').select('followee').eq('follower',me.id)).map(f=>f.followee):[];
      q=ids.length?q.in('owner',ids):null;
    }else if(V.mode==='search')q=filter(q);
    const rows=q?check(await q):[];
    await loadNames(rows.map(r=>r.owner));await loadLiked(rows.map(r=>r.id));
    let summary=V.summary,people=V.suggest;
    if(!more&&V.mode==='search'&&searching())summary=check(await filter(db.from('col_specimens').select('country,region,month')).order('created_at',{ascending:false}).limit(500));
    if(!more&&(V.mode==='new'||V.mode==='follow'))people=await suggest();
    if(seq!==V.seq)return;
    V.list=more?[...V.list,...rows]:rows;V.more=rows.length===20;V.summary=summary;V.suggest=people;
  }catch(e){if(seq===V.seq)fail(e)}
  V.busy=false;redraw();
}
async function profileData(id){
  const p=check(await db.from('col_profiles').select('*').eq('id',id).maybeSingle());if(!p)return null;
  keep(p);
  const count=async(t,k)=>(await db.from(t).select('*',{count:'exact',head:true}).eq(k,id)).count||0;
  const[posts,followers,following]=await Promise.all([count('col_specimens','owner'),count('col_follows','followee'),count('col_follows','follower')]);
  const list=check(await db.from('col_specimens').select('*').eq('owner',id).order('created_at',{ascending:false}).limit(60));
  return{p,posts,followers,following,list};
}

/* 最近投稿した、まだフォローしていない人 */
async function suggest(){
  const recent=check(await db.from('col_specimens').select('owner').order('created_at',{ascending:false}).limit(60)).map(r=>r.owner);
  const mine=me?check(await db.from('col_follows').select('followee').eq('follower',me.id)).map(f=>f.followee):[];
  const ids=[...new Set(recent)].filter(i=>i!==me?.id&&!mine.includes(i)).slice(0,10);await loadNames(ids);return ids;
}

/* ---- 画面 ---- */
const people=()=>V.suggest?.length?`<div class="stories">${V.suggest.map(i=>`<button data-s="user" data-id="${i}"><span class="ring">${av(i)}</span><span>${esc(names.get(i)||'')}</span></button>`).join('')}</div>`:'';
const postCard=s=>`<article class="post"><button class="who" data-s="user" data-id="${s.owner}">${av(s.owner)}<span>${esc(names.get(s.owner)||'')}<span class="sub">${esc(where(s))}</span></span></button>
  ${s.photo?`<button class="shot" data-photo="${s.id}" aria-label="${esc(s.name)}を開く（2回押すといいね）"><img src="${esc(photoUrl(s.photo))}" loading="lazy" alt=""></button>`:`<button class="shot text" data-s="open" data-id="${s.id}"><b>${esc(s.name)}</b><i>${esc(s.sci)}</i></button>`}
  <div class="acts"><button class="act ${liked.has(s.id)?'on':''}" data-s="like" data-id="${s.id}" aria-label="いいね">${HEART}${s.like_count}</button><button class="act" data-s="open" data-id="${s.id}" aria-label="コメント">${TALK}${s.comment_count}</button><button class="act" data-s="share" data-id="${s.id}" aria-label="シェア">${SHARE}</button></div>
  <button class="body" data-s="open" data-id="${s.id}"><span class="cap"><b>${esc(s.name)}</b> <i>${esc(s.sci)}</i>${s.caption?'　'+esc(s.caption):''}</span>${s.comment_count?`<span class="sub">コメント${s.comment_count}件を見る</span>`:''}<span class="sub">${ago(s.created_at)}${s.found_on?`・${esc(s.found_on.replaceAll('-','/'))} 採集`:''}</span></button></article>`;
const tiles=list=>`<div class="tiles">${list.map(s=>`<button data-s="open" data-id="${s.id}" aria-label="${esc(s.name)}">${s.photo?`<img src="${esc(photoUrl(s.photo))}" loading="lazy" alt="">`:''}<span>${esc(s.name)}</span></button>`).join('')}</div>`;
const tail=empty=>(V.busy?'<p class="sub center">読みこみ中…</p>':V.list.length?'':`<div class="empty">${empty}</div>`)+(V.more&&!V.busy?'<button class="more" data-s="more">もっと見る</button>':'');
const listHtml=empty=>V.list.map(postCard).join('')+tail(empty);
function summary(){
  const a=V.summary;if(!a?.length)return '';
  const top=new Map();for(const x of a){const k=x.country==='日本'?(x.region||'日本'):x.country;top.set(k,(top.get(k)||0)+1)}
  const months=[...Array(12)].map((_,i)=>a.filter(x=>x.month===i+1).length),max=Math.max(1,...months);
  return `<div class="sum"><b>みんなの記録 ${a.length}件${a.length===500?'以上':''}</b>
   <div class="chips pad">${[...top].sort((x,y)=>y[1]-x[1]).slice(0,8).map(([k,n])=>`<span>${esc(k)} ${n}</span>`).join('')}</div>
   <div class="months">${months.map((v,i)=>`<div><i style="height:${v/max*40}px"></i><span>${i+1}</span></div>`).join('')}</div><p class="sub">月ごとの採集件数</p></div>`;
}
function filters(){
  const used=V.country||V.region||V.month;
  return `<form id="sf"><input name="q" type="search" enterkeyhint="search" placeholder="種名・学名・科で検索" value="${esc(V.q)}">
   <details ${used?'open':''}><summary>国・地域・月でしぼる</summary>
   <label>国<select name="country">${opts(COUNTRIES.map(c=>[c,c]),V.country,'すべて')}</select></label>
   ${V.country==='日本'?`<label>都道府県<select name="region">${opts(PREFS.filter(p=>p!=='海外').map(p=>[p,p]),V.region,'すべて')}</select></label>`:''}
   <label>月<select name="month">${opts([...Array(12)].map((_,i)=>[String(i+1),`${i+1}月`]),V.month,'すべて')}</select></label>
   <button class="wide pri">検索</button></details></form>`;
}
function profileView(d,mine,buttons){
  return `<div class="phead">${av(d.p.id,'huge')}<div class="nums three"><div><b>${d.posts}</b>投稿</div><div><b>${d.followers}</b>フォロワー</div><div><b>${d.following}</b>フォロー中</div></div></div>
   <div class="pbio"><b>${esc(d.p.name)}</b><p>${esc(d.p.bio)}</p></div><div class="pbtns">${buttons}</div>
   ${d.list.length?tiles(d.list):`<div class="empty">${mine?'まだ投稿がありません。「さがす」で標本を開いて公開しましょう。':'まだ投稿がありません。'}</div>`}`;
}
const NAVS=[['search','検索',icon('M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5')],['me','プロフィール',icon('M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21a8 8 0 0 1 16 0')]];
function top(){
  const feed=['new','top','follow'].includes(V.mode);
  return `<div class="igbar">${feed?'<span class="logo">Collecta</span>':`<button class="ib" data-s="mode" data-m="new" aria-label="戻る">${icon('M15 5l-7 7 7 7')}</button><b class="ttl">${V.mode==='search'?'検索':'プロフィール'}</b>`}
   <span class="grow"></span>${NAVS.map(([m,n,i])=>`<button class="ib ${V.mode===m?'on':''}" data-s="mode" data-m="${m}" aria-label="${n}">${m==='me'&&me&&prof?av(me.id):i}</button>`).join('')}
   ${me&&v2?`<button class="ib bell ${unread?'dot':''}" data-s="activity" aria-label="通知">${BELL}</button>`:''}</div>
   ${feed?`<div class="tabs">${[['new','新着'],['top','人気'],['follow','フォロー中']].map(([k,n])=>`<button data-s="mode" data-m="${k}" class="${V.mode===k?'on':''}">${n}</button>`).join('')}</div>`:''}`;
}
function view(){
  if(ready===false)return '<div class="empty">共有機能は準備中です。<br>データベースの設定（collecta.sql）が終わると使えます。</div>';
  if(ready===null)return `<div class="empty">${failed||'接続しています…'}</div>`;
  const h=top();
  if(V.mode==='new')return h+people()+listHtml('まだ投稿がありません。「さがす」で自分の標本を開くと、公開できます。');
  if(V.mode==='top')return h+listHtml('まだ投稿がありません。');
  if(V.mode==='search')return h+filters()+(searching()?summary():'')+tiles(V.list)+tail('見つかりませんでした。');
  if(!me)return h+loginBox();
  if(V.mode==='follow')return h+people()+listHtml('フォローしている人の投稿がここに並びます。');
  if(!prof)return h+'<div class="card center"><p>名前を決めると参加できます。</p><button class="wide pri" data-s="join">参加する</button><button class="wide" data-s="logout">ログアウト</button></div>';
  if(!V.own)return h+`<p class="sub center">読みこみ中…</p>`;
  return h+profileView(V.own,true,`<button data-s="edit-profile">プロフィールを編集</button><button data-s="menu">設定</button>`);
}

/* ---- 1件の表示（画面いっぱい） ---- */
function sheet(html,title){dlg.onclick=null;dlg.className=title?'full':'';dlg.innerHTML=(title?`<div class="top"><button class="ib" data-s="close" aria-label="戻る">${icon('M15 5l-7 7 7 7')}</button><b>${esc(title)}</b></div>`:'')+html;dlg.open||dlg.showModal();dlg.scrollTop=0}
dlg.addEventListener('close',()=>dlg.className='');
async function getSpecimen(id){return V.list.find(s=>s.id===id)||check(await db.from('col_specimens').select('*').eq('id',id).maybeSingle())}
async function openSpecimen(id){
  const s=await getSpecimen(id);if(!s)return toast('この標本は削除されました');
  const com=check(await db.from('col_comments').select('*').eq('specimen_id',id).order('created_at').limit(200));
  await loadNames([s.owner,...com.map(c=>c.user_id)]);await loadLiked([id]);
  const row=(k,v)=>v?`<div class="row line"><span class="sub k">${k}</span><span class="grow">${esc(v)}</span></div>`:'';
  const mine=me?.id===s.owner;
  sheet(`<button class="who" data-s="user" data-id="${s.owner}">${av(s.owner)}<span>${esc(names.get(s.owner)||'')}<span class="sub">${esc(where(s))}</span></span></button>
   ${s.photo?`<img class="full" src="${esc(photoUrl(s.photo))}" alt="">`:''}<h2>${esc(s.name)}</h2><div class="sci">${esc(s.sci)}</div>${s.caption?`<p class="cap">${esc(s.caption)}</p>`:''}
   ${row('分類',[s.ord,s.family].filter(Boolean).join(' / '))}${row('採集日',(s.found_on||'').replaceAll('-','/'))}${row('場所',where(s))}
   ${s.lat!=null&&s.lng!=null?`<div class="row line"><span class="sub k">地図</span><a target="_blank" rel="noopener" href="https://maps.apple.com/?ll=${+s.lat},${+s.lng}&z=10">おおよその位置</a></div>`:''}
   ${row('性別',s.sex)}${row('頭数',s.num+'頭')}${row('採集者',s.collector)}${row('メモ',s.note)}
   <div class="row"><button class="act ${liked.has(id)?'on':''}" data-s="like" data-id="${id}">${HEART}${s.like_count}</button><span class="grow"></span><button class="act" data-s="share" data-id="${id}" aria-label="シェア">${SHARE}</button>
   ${mine||admin?`<button class="warn" data-s="remove" data-id="${id}">公開をやめる</button>`:''}${mine?'':`<button data-s="report" data-id="${id}">通報</button>`}</div>
   <h3>コメント</h3>
   ${com.map(c=>`<div class="com"><button class="who" data-s="user" data-id="${c.user_id}">${av(c.user_id)}${esc(names.get(c.user_id)||'')}</button><p>${esc(c.body)}</p><span class="sub">${when(c.created_at)}</span>
     ${me&&(c.user_id===me.id||mine||admin)?`<button class="link" data-s="del-com" data-id="${c.id}" data-sid="${id}">削除</button>`:''}${me&&c.user_id!==me.id?`<button class="link" data-s="report" data-id="${id}" data-c="${c.id}">通報</button>`:''}</div>`).join('')||'<p class="sub">まだコメントはありません</p>'}
   <form id="cf">${me&&prof?av(me.id):''}<textarea name="body" rows="1" maxlength="500" placeholder="コメント・同定を追加…" required></textarea><button class="send">投稿</button></form>`,'投稿');
  $('#cf').onsubmit=e=>{e.preventDefault();const body=e.target.elements.body.value.trim();if(!body)return;
    join(async()=>{try{check(await db.from('col_comments').insert({specimen_id:id,user_id:me.id,body}));const x=V.list.find(v=>v.id===id);if(x)x.comment_count++;redraw();await openSpecimen(id)}catch(err){fail(err)}})};
}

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
const myPost=async localId=>check(await db.from('col_specimens').select(v2?'id,photo,caption':'id,photo').eq('owner',me.id).eq('local_id',localId).maybeSingle());
async function publishBox(x){
  const box=$('#pub');if(!box||!ready)return;
  if(!me){box.innerHTML='<p class="sub">「みんな」でログインすると、この標本を世界に公開できます。</p>';return}
  try{
    const post=await myPost(x.id);
    if($('#pub')!==box)return;
    box.innerHTML=post?`<p class="sub">この標本は公開中です。</p><button class="wide" id="pubgo">公開中の内容を更新</button><button class="wide warn" id="pubstop">公開をやめる</button>`:'<button class="wide pri" id="pubgo">みんなに公開する</button>';
    $('#pubgo').onclick=()=>join(()=>publishForm(x,post));
    if(post)$('#pubstop').onclick=async()=>{if(!confirm('公開をやめますか？いいねとコメントも消えます。端末の標本は残ります。'))return;try{await unpublish(post);toast('公開をやめました');publishBox(x)}catch(e){fail(e)}};
  }catch(e){console.error(e)}
}
function publishForm(x,post){
  const abroad=x.pref==='海外';
  sheet(`<form id="pf"><h2>${post?'公開内容を更新':'みんなに公開'}</h2><p class="sub">ここに出ている内容が、世界中の人に見えます。保管場所と標本番号は公開されません。</p>
   ${x.photo?`<img class="big" src="${esc(x.photo)}" alt="">`:''}<b>${esc(x.name)}</b><span class="sci">${esc(x.sci)}</span><p class="sub">${esc([(x.date||'').replaceAll('-','/'),x.sex,(x.count||1)+'頭'].filter(Boolean).join('・'))}</p>
   ${v2?`<label>ひとこと（採ったときのことなど）<textarea name="caption" rows="2" maxlength="300">${esc(post?.caption||'')}</textarea></label>`:''}
   <label>国<select name="country">${opts(COUNTRIES.map(c=>[c,c]),abroad?'':'日本','選んでください')}</select></label>
   <label>都道府県・州<input name="region" maxlength="40" value="${esc(abroad?'':x.pref)}"></label>
   <label>地名（空欄にできます。自宅の場所は書かないで）<input name="place" maxlength="60" value="${esc(x.place)}"></label>
   ${x.lat?'<label class="check"><input type="checkbox" name="pos">おおよその位置（約10km）を公開</label>':''}
   ${x.collector?`<label class="check"><input type="checkbox" name="col">採集者名「${esc(x.collector)}」を公開</label>`:''}
   ${x.note?`<label class="check"><input type="checkbox" name="memo">メモを公開</label><p class="sub">${esc(x.note)}</p>`:''}
   <div class="row"><span class="grow"></span><button type="button" data-s="close">やめる</button><button class="pri">${post?'更新する':'公開する'}</button></div></form>`);
  const f=$('#pf');f.elements.country.required=true;
  f.onsubmit=async e=>{e.preventDefault();const el=f.elements,btn=f.querySelector('button.pri');btn.disabled=true;btn.textContent='送信中…';
    let path='';
    try{
      if(x.photo){path=`${me.id}/${rand()}.jpg`;check(await db.storage.from('collecta').upload(path,await small(x.photo),{contentType:'image/jpeg',cacheControl:'31536000'}))}
      check(await db.from('col_specimens').upsert({owner:me.id,local_id:x.id,name:x.name.slice(0,60),sci:(x.sci||'').slice(0,80),ord:(x.order||'').slice(0,40),family:(x.family||'').slice(0,40),
        found_on:x.date||null,country:el.country.value,region:el.region.value.trim(),place:el.place.value.trim().slice(0,60),
        lat:el.pos?.checked?+(+x.lat).toFixed(1):null,lng:el.pos?.checked?+(+x.lng).toFixed(1):null,sex:x.sex||'',num:Math.min(99999,Math.max(1,Math.round(+x.count)||1)),
        collector:el.col?.checked?x.collector.slice(0,40):'',note:el.memo?.checked?x.note.slice(0,1000):'',photo:path,...(v2?{caption:el.caption.value.trim()}:{})},{onConflict:'owner,local_id'}));
      if(post?.photo)await db.storage.from('collecta').remove([post.photo]);
      dlg.close();toast(post?'更新しました':'公開しました');if(isOn())load();
    }catch(err){if(path)await db.storage.from('collecta').remove([path]);btn.disabled=false;btn.textContent=post?'更新する':'公開する';fail(err)}};
}
/* 通信量を減らすため、公開用は小さくする（作り直すので撮影場所などの情報も残らない） */
const small=src=>new Promise((ok,ng)=>{const img=new Image();
  img.onload=()=>{const k=Math.min(1,1000/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);c.toBlob(b=>b?ok(b):ng(new Error('image')),'image/jpeg',0.76)};
  img.onerror=()=>ng(new Error('image'));img.src=src});
async function unpublish(post){
  check(await db.from('col_specimens').delete().eq('id',post.id));
  if(post.photo)await db.storage.from('collecta').remove([post.photo]);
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

/* 写真：1回で開く、2回でいいね */
let tap=null;
document.addEventListener('click',e=>{const el=e.target.closest('[data-photo]');if(!el||!db)return;const id=el.dataset.photo;
  if(tap?.id===id){clearTimeout(tap.t);tap=null;
    el.classList.add('pop');setTimeout(()=>el.classList.remove('pop'),700);
    if(!liked.has(id))setTimeout(()=>{const btn=el.parentElement.querySelector('[data-s=like]');if(btn)ACT.like(btn)},700)}
  else{clearTimeout(tap?.t);tap={id,t:setTimeout(()=>{tap=null;openSpecimen(id).catch(fail)},300)}}});

/* ---- 操作 ---- */
const ACT={
  login:el=>signIn(el.dataset.p),
  close:()=>dlg.close(),
  join:()=>join(()=>load()),
  mode:el=>{V.mode=el.dataset.m;scrollTo(0,0);checkUnread().then(redraw);load()},
  menu:()=>sheet(`<button class="wide" data-s="blocks">ブロックした人</button>${admin?'<button class="wide" data-s="reports">通報の確認（管理者）</button>':''}<button class="wide" data-s="logout">ログアウト</button><button class="wide warn" data-s="leave">公開したデータを全部消す</button>`,'設定'),
  more:()=>load(true),
  open:el=>openSpecimen(el.dataset.id),
  user:el=>openUser(el.dataset.id),
  like:el=>{const id=el.dataset.id;join(async()=>{try{
    const on=liked.has(id);
    check(on?await db.from('col_likes').delete().eq('specimen_id',id).eq('user_id',me.id):await db.from('col_likes').insert({specimen_id:id,user_id:me.id}));
    on?liked.delete(id):liked.add(id);
    const x=V.list.find(s=>s.id===id);if(x)x.like_count+=on?-1:1;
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
  'del-com':async el=>{if(!confirm('コメントを削除しますか？'))return;check(await db.from('col_comments').delete().eq('id',+el.dataset.id));const x=V.list.find(v=>v.id===el.dataset.sid);if(x)x.comment_count--;redraw();await openSpecimen(el.dataset.sid)},
  remove:async el=>{if(!confirm('この公開を取り下げますか？'))return;const s=await getSpecimen(el.dataset.id);await unpublish(s);dlg.close();toast('取り下げました');V.mode==='me'?load():redraw()},
  'edit-profile':()=>{let avatar=prof.avatar||'';
    sheet(`<form id="ef"><h2>プロフィール</h2>${v2?'<div class="center" id="avp"></div><label class="btn wide">アイコンの写真を選ぶ<input type="file" id="avf" accept="image/*" hidden></label>':''}<label>名前<input name="name" maxlength="20" required value="${esc(prof.name)}"></label><label>ひとこと（好きな虫など）<textarea name="bio" rows="3" maxlength="200">${esc(prof.bio)}</textarea></label>
      <div class="row"><span class="grow"></span><button type="button" data-s="close">やめる</button><button class="pri">保存</button></div></form>`);
    const show=()=>{if(v2)$('#avp').innerHTML=avatar?`<img class="av huge" src="${esc(avatar)}" alt="">`:''};show();
    if(v2)$('#avf').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{avatar=await square(file);show()}catch(err){toast('画像を読み込めません')}};
    $('#ef').onsubmit=async e=>{e.preventDefault();const name=e.target.elements.name.value.trim(),bio=e.target.elements.bio.value.trim();if(!name)return;
      const next={name,bio,...(v2?{avatar}:{})};
      try{check(await db.from('col_profiles').update(next).eq('id',me.id));Object.assign(prof,next);keep(prof);if(V.own)Object.assign(V.own.p,next);dlg.close();render()}catch(err){fail(err)}}},
  activity:()=>openActivity(),
  share:async el=>{const x=await getSpecimen(el.dataset.id);if(!x)return;const url=location.origin+location.pathname+'?s='+x.id;
    try{if(navigator.share)await navigator.share({title:'Collecta',text:`${x.name}の標本`,url});else{await navigator.clipboard.writeText(url);toast('リンクをコピーしました')}}catch(e){if(e.name!=='AbortError')toast('シェアできませんでした')}},
  blocks:async()=>{const ids=check(await db.from('col_blocks').select('blocked').eq('blocker',me.id)).map(b=>b.blocked);await loadNames(ids);
    sheet(`<h2>ブロックした人</h2>${ids.map(i=>`<button class="wide" data-s="user" data-id="${i}">${esc(names.get(i)||'')}</button>`).join('')||'<p class="sub">いません</p>'}<button class="wide" data-s="close">閉じる</button>`)},
  reports:async()=>{const r=check(await db.from('col_reports').select('*').order('created_at',{ascending:false}).limit(100));
    sheet(`<h2>通報</h2>${r.map(x=>`<div class="card"><p>${esc(x.reason)}</p><span class="sub">${when(x.created_at)}${x.comment_id?'・コメント':''}</span><div class="row"><button data-s="open" data-id="${x.specimen_id}">内容を見る</button><button data-s="done" data-id="${x.id}">対応済み</button></div></div>`).join('')||'<p class="sub">ありません</p>'}<button class="wide" data-s="close">閉じる</button>`)},
  done:async el=>{check(await db.from('col_reports').delete().eq('id',+el.dataset.id));await ACT.reports()},
  logout:async()=>{dlg.close();await db.auth.signOut({scope:'local'});await onSession(null);V.mode='new';load()},
  leave:async()=>{if(!confirm('公開した標本・写真・コメント・フォローを全部消します。元に戻せません。端末の標本は残ります。'))return;dlg.close();
    const paths=check(await db.from('col_specimens').select('photo').eq('owner',me.id)).map(s=>s.photo).filter(Boolean);
    if(paths.length)check(await db.storage.from('collecta').remove(paths));
    check(await db.from('col_profiles').delete().eq('id',me.id));prof=null;names.delete(me.id);liked.clear();toast('消しました');V.mode='new';load()},
};
document.addEventListener('click',e=>{const el=e.target.closest('[data-s]');if(!el||!db)return;e.preventDefault();Promise.resolve(ACT[el.dataset.s]?.(el)).catch(fail)});
document.addEventListener('submit',e=>{if(e.target.id!=='sf')return;e.preventDefault();
  const el=e.target.elements;V.q=el.q.value.trim();V.country=el.country.value;V.region=el.region?.value||'';V.month=el.month.value;document.activeElement?.blur();load()});
document.addEventListener('change',e=>{if(e.target.name==='country'&&e.target.form?.id==='sf'){V.country=e.target.value;V.region='';e.target.form.requestSubmit()}});

/* ---- はじまり ---- */
async function start(){
  if(!C.SUPABASE_URL){ready=false;return}
  if(/\bLine\//.test(navigator.userAgent)&&!/openExternalBrowser=1/.test(location.search)){location.replace(location.pathname+'?openExternalBrowser=1');return}
  fetch(`${C.SUPABASE_URL}/auth/v1/settings`,{headers:{apikey:C.SUPABASE_ANON_KEY}}).then(r=>r.json()).then(s=>{if(s.external?.google){googleOn=true;redraw()}}).catch(()=>{});
  if(shared)tab='social';
  if(/access_token=|error_description=/.test(hashAtStart)){tab='social';if(/error_description=/.test(hashAtStart))setTimeout(()=>toast('ログインできませんでした'),500)}
  const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
  s.onerror=()=>{failed='接続できません。通信できる場所で開き直してください。';redraw()};
  s.onload=async()=>{try{
    /* Study yoooo! と同じサイトなので、ログイン情報の保存名を分ける */
    db=supabase.createClient(C.SUPABASE_URL,C.SUPABASE_ANON_KEY,{auth:{storageKey:'collecta-auth'}});
    const{data}=await db.auth.getSession();
    const test=await db.from('col_specimens').select('id').limit(1);
    if(test.error&&/42P01|PGRST205/.test(test.error.code)){ready=false;redraw();return}
    check(test);
    v2=!(await db.from('col_profiles').select('avatar').limit(1)).error;
    await onSession(data.session);ready=true;redraw();load();
    if(shared&&/^[\w-]{1,40}$/.test(shared)){history.replaceState(null,'',location.pathname);openSpecimen(shared).catch(fail)}
    db.auth.onAuthStateChange((ev,sess)=>{if(ev==='SIGNED_IN'||ev==='SIGNED_OUT')setTimeout(async()=>{const before=me?.id;await onSession(sess);if(before!==me?.id)load()},0)});
  }catch(e){console.error(e);failed='接続できません。時間をおいて開き直してください。';redraw()}};
  document.head.appendChild(s);
}
start();
return{view,publishBox,onDelete};
})();
