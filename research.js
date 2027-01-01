'use strict';
/* 研究・比較分析。自分の標本の測定値と、共同プロジェクトのデータを比べる */
const Research=(()=>{
const S={mode:'mine',name:'',x:'hw',y:'mw'};
const AXES=[...MEASURES.map(m=>[m[0],m[1]]),['ratio','大顎幅÷頭幅']];
const label=k=>AXES.find(a=>a[0]===k)[1];
const val=(r,k)=>k==='ratio'?+ratio(r.measures)||null:Number.isFinite(+r.measures?.[k])&&r.measures?.[k]!==''?+r.measures[k]:null;
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const fmt=v=>+v.toFixed(3);
/* 相関係数と回帰直線 */
function fit(p){
  if(p.length<3)return null;
  const mx=mean(p.map(q=>q[0])),my=mean(p.map(q=>q[1]));let xy=0,xx=0,yy=0;
  for(const[x,y]of p){xy+=(x-mx)*(y-my);xx+=(x-mx)**2;yy+=(y-my)**2}
  return xx&&yy?{r:xy/Math.sqrt(xx*yy),a:xy/xx,b:my-xy/xx*mx}:null;
}
function scatter(p,f){
  if(!p.length)return '<p class="sub">両方の測定値が入った標本がまだありません。</p>';
  const W=320,H=220,L=40,B=30,range=a=>{let lo=Math.min(...a),hi=Math.max(...a);const d=(hi-lo)*.08||Math.abs(hi)*.1||1;return[lo-d,hi+d]};
  const[x0,x1]=range(p.map(q=>q[0])),[y0,y1]=range(p.map(q=>q[1]));
  const X=v=>L+(v-x0)/(x1-x0)*(W-L-8),Y=v=>H-B-(v-y0)/(y1-y0)*(H-B-8);
  const grid=[0,.5,1].map(t=>{const y=y0+(y1-y0)*t,x=x0+(x1-x0)*t;return `<line x1="${L}" x2="${W-8}" y1="${Y(y)}" y2="${Y(y)}" class="gl"/><text x="${L-4}" y="${Y(y)+3}" text-anchor="end">${+y.toFixed(2)}</text><text x="${X(x)}" y="${H-B+13}" text-anchor="${t===0?'start':t===1?'end':'middle'}">${+x.toFixed(2)}</text>`}).join('');
  let line='';
  if(f){const a=Math.min(...p.map(q=>q[0])),b=Math.max(...p.map(q=>q[0]));line=`<line x1="${X(a)}" y1="${Y(f.a*a+f.b)}" x2="${X(b)}" y2="${Y(f.a*b+f.b)}" class="fit"/>`}
  return `<svg viewBox="0 0 ${W} ${H}" class="plot" role="img" aria-label="散布図">${grid}${line}${p.map(([x,y])=>`<circle cx="${X(x)}" cy="${Y(y)}" r="4"><title>${x}, ${y}</title></circle>`).join('')}<text x="${(W+L)/2}" y="${H-2}" text-anchor="middle">${label(S.x)}</text></svg>`;
}
const table=(head,rows)=>rows.length?`<table><tr>${head.map(h=>`<th>${h}</th>`).join('')}</tr>${rows.map(r=>`<tr>${r.map(c=>`<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`:'<p class="sub">データがありません</p>';
function groups(rows,key,k){
  const m=new Map();for(const r of rows){const v=val(r,k);if(v===null)continue;const g=r[key]||'不明';m.set(g,[...(m.get(g)||[]),v])}
  return [...m].sort((a,b)=>b[1].length-a[1].length).map(([g,a])=>[g,a.length,fmt(mean(a)),fmt(Math.min(...a)),fmt(Math.max(...a))]);
}
function histogram(a){
  if(a.length<2)return '<p class="sub">体長が2個体以上になると分布が出ます。</p>';
  const lo=Math.min(...a),w=(Math.max(...a)-lo)/8||1,c=Array(8).fill(0);for(const v of a)c[Math.min(7,(v-lo)/w|0)]++;
  const max=Math.max(...c);
  return `<div class="hist">${c.map((n,i)=>`<div><b>${n||''}</b><i style="height:${n/max*80}px"></i><span>${+(lo+w*i).toFixed(1)}</span></div>`).join('')}</div><p class="sub">横軸は体長（mm）</p>`;
}
/* 自分の分析と、プロジェクトの分析で同じ画面を使う。rows: {name,region,sex,measures} */
function analysis(rows){
  const names=[...new Set(rows.map(r=>r.name))].sort((a,b)=>a.localeCompare(b,'ja'));
  if(!names.includes(S.name))S.name='';
  const use=S.name?rows.filter(r=>r.name===S.name):rows;
  const pts=use.map(r=>[val(r,S.x),val(r,S.y)]).filter(p=>p[0]!==null&&p[1]!==null),f=fit(pts);
  return `<div class="card"><label>対象の種<select data-an="name">${opts(names.map(n=>[n,n]),S.name,'すべて')}</select></label>
   <div class="row"><label class="grow">横軸<select data-an="x">${AXES.map(([k,n])=>`<option value="${k}" ${k===S.x?'selected':''}>${n}</option>`).join('')}</select></label><label class="grow">縦軸<select data-an="y">${AXES.map(([k,n])=>`<option value="${k}" ${k===S.y?'selected':''}>${n}</option>`).join('')}</select></label></div></div>
  <div class="card"><b>${label(S.y)}と${label(S.x)}の関係</b>${scatter(pts,f)}
   <p>${pts.length}個体${f?`　相関係数 r = ${f.r.toFixed(3)}<br><span class="sub">回帰直線 y = ${fmt(f.a)}x ${f.b<0?'−':'+'} ${fmt(Math.abs(f.b))}${pts.length<10?'（個体数が少ないので参考値）':''}</span>`:''}</p></div>
  <div class="card"><b>体長の分布</b>${histogram(use.map(r=>val(r,'bl')).filter(v=>v!==null))}</div>
  <div class="card"><b>地域による違い（${label(S.y)}）</b>${table(['地域','数','平均','最小','最大'],groups(use,'region',S.y))}</div>
  <div class="card"><b>性別による違い（${label(S.y)}）</b>${table(['性別','数','平均','最小','最大'],groups(use,'sex',S.y))}</div>`;
}
const mine=()=>all.filter(x=>x.measures&&Object.keys(x.measures).length).map(x=>({...x,region:x.pref}));
function view(){
  const seg=`<div class="seg">${[['mine','自分の分析'],['team','共同プロジェクト']].map(([k,n])=>`<button data-lab="${k}" class="${S.mode===k?'on':''}">${n}</button>`).join('')}</div>`;
  if(S.mode==='team')return seg+Social.projects();
  const rows=mine();
  return seg+(rows.length?analysis(rows):'<div class="card sub">標本の登録・編集画面の「測定データ」に頭幅や体長を入れると、ここで自動的にグラフになります。</div>');
}
document.addEventListener('click',e=>{const el=e.target.closest('[data-lab]');if(!el)return;S.mode=el.dataset.lab;render();if(S.mode==='team')Social.loadProjects()});
document.addEventListener('change',e=>{const k=e.target.dataset?.an;if(!k)return;S[k]=e.target.value;if(e.target.closest('dialog'))Social.redrawProject();else render()});
return{view,analysis,mine};
})();
