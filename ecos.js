/* ECOS : saisie de station, carnet par personne, lien Google Sheet. Données locales, aucun prénom ni lien dans le code. */
(function(){
'use strict';
var root=document.getElementById('screen-ecos'); if(!root) return;
function get(k,d){try{return JSON.parse(localStorage.getItem(k))||d}catch(e){return d}}
function set(k,v){localStorage.setItem(k,JSON.stringify(v))}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function toast(m){if(window.showToast)showToast(m)}
function cfg(){return Object.assign({url:'',key:'',sheet:'',me:'',group:[]},get('ecoscfg',{}))}
var tab='book', chatSend=null, pop=null, draft={items:[],sdd:'',essai:'',who:'',ps:'',psf:'',note:'',score:'',text:'',dom:''};

/* ---------- les 11 types de station ---------- */
var DOMS=['Entretien / interrogatoire','Examen clinique','Urgence vitale','Synthèse d’examens paracliniques','Stratégie de prise en charge','Stratégie diagnostique','Procédure','Iconographie','Éducation / prévention','Annonce / information au patient','Communication interprofessionnelle'];
/* ---------- lecture d'une grille collée ---------- */
function parse(text){
  var items=[],soft=false,cur=null,stop=false,total=null;
  text.split(/\r?\n/).forEach(function(l){
    l=l.trim(); if(!l) return;
    var t=l.match(/([\d]+(?:[.,]\d+)?)\s*\/\s*(\d+)\s*total/i); if(t) total=[parseFloat(t[1].replace(',','.')),+t[2]];
    if(stop) return;
    if(/correction d[ée]taill[ée]e|correction par crit/i.test(l)){stop=items.length>0;return}
    if(/^savoir[ -][êe]tre/i.test(l)){soft=true;cur=null;return}
    if(/^savoir[ -]faire/i.test(l)){soft=false;items=[];cur=null;return}
    var rule=l.match(/^\*?point si\s*(≥|>=)?\s*(\d+)/i);
    if(rule&&cur){cur.rule='≥ '+rule[2];return}
    var table=l.match(/^\|\s*(\d{1,2})\s*\|\s*([^|]+)\|([^|]*)\|([^|]*)\|/);
    var m=table||l.match(/^([✓✔✅✗✘❌➖—–-]\s*)?(\d{1,2})\s*[.)\t ]\s*(.+)$/);
    if(!m||+(table?m[1]:m[2])!==items.length+1){
      if(cur&&!table&&!/^(crit[èe]res|observé)/i.test(l)) cur.sub.push(l.replace(/^[•\-*]\s+/,''));
      return;
    }
    var n=+(table?m[1]:m[2]), rest=table?m[2]:m[3], mark=table?m[4]:(m[1]||'');
    var fs=rest.match(/\(\s*fait\s+si\s*(?:≥|>=)?\s*(\d+)\s*\/\s*(\d+)\s*\)/i), need='';
    if(fs){need=(fs[1]===fs[2]?'':'≥ ')+fs[1]+'/'+fs[2];rest=rest.replace(fs[0],'').replace(/\s+:/,' :').trim()}
    var v='';
    if(/aucune phrase/i.test(rest))v='no';
    else if(/en partie|partiellement/i.test(rest))v='mid';
    else if(/crit[èe]re valid[ée]/i.test(rest))v='ok';
    if(/[✓✔✅]/.test(mark))v='ok'; else if(/[✗✘❌]/.test(mark))v='no'; else if(/[➖—–]/.test(mark))v='mid';
    cur={n:n,label:rest.replace(/\s*\((Le crit|Crit|aucune|L['’]|La |Les ).*$/i,'').trim(),
         v:v,soft:soft||/^(aptitude|communication)/i.test(rest),rule:need||(table&&/≥/.test(m[3])?m[3].replace(/\*/g,'').trim():''),sub:[]};
    items.push(cur);
  });
  items.forEach(function(i){if(!i.soft&&i.v==='mid')i.v='no'});
  return {items:items,total:total};
}
function score(){
  if(!draft.items.length||draft.items.some(function(i){return !i.v})) return '';
  var p=draft.items.reduce(function(s,i){return s+(i.v==='ok'?1:(i.v==='mid'?0.5:0))},0);
  return Math.round(p/draft.items.length*200)/10;
}

/* ---------- carnet et envoi ---------- */
function book(){return get('ecos_carnet',[])}
function saveEntry(id,fn){var b=book();b.forEach(function(e){if(e.id===id)fn(e)});set('ecos_carnet',b)}
function addEntry(e){var b=book();if(b.some(function(x){return x.id===e.id}))return false;b.unshift(e);set('ecos_carnet',b);return true}
function me(){return cfg().me||(localStorage.getItem('annale_user_peer_name')||'').trim()}
function norm(a){return String(a||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase()}
function same(a,b){return norm(a)===norm(b)}
function say(m){ // message visible aussi au-dessus du chat
  var t=document.createElement('div');t.textContent=m;t.style.cssText='position:fixed;left:50%;transform:translateX(-50%);bottom:90px;z-index:30000;background:var(--text);color:var(--bg);padding:9px 16px;border-radius:20px;font-size:.8rem;font-weight:600;max-width:90%;text-align:center';
  document.body.appendChild(t);setTimeout(function(){t.remove()},2500);
}
/* mise à jour du Google Sheet (facultative) */
var flushing=false;
function flush(){
  var c=cfg(), q=get('ecos_queue',[]); if(flushing||!c.url||!q.length) return;
  flushing=true;
  fetch(c.url,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({key:c.key,entry:q[0].entry})})
    .then(function(r){return r.json()}).then(function(d){
      if(!d.ok)throw new Error(d.error||'refus');
      var id=q[0].entry.id; set('ecos_queue',get('ecos_queue',[]).filter(function(x){return x.entry.id!==id}));
      flushing=false; say('✅ Sheet mis à jour'); flush();
    }).catch(function(e){flushing=false;say('⚠️ Sheet : envoi en attente ('+e.message+')')});
}
function blank(){return {items:[],sdd:'',essai:'',who:'',ps:'',psf:'',note:'',score:'',text:'',dom:''}}
function finish(notesOnly){
  var moi=me(), sdd=parseInt(draft.sdd,10), who=draft.who.trim();
  if(!moi) return say('Indique qui tu es (ECOS > Réglages)');
  if(!(sdd>=1&&sdd<=356)) return say('Numéro de SDD (1 à 356)');
  if(!who) return say('Qui est évalué ?');
  if(notesOnly&&!draft.note.trim()) return say('Écris une note');
  if(!notesOnly){
    if(!draft.items.length) return say('Colle puis analyse la grille');
    if(draft.items.some(function(i){return !i.v})) return say('Coche chaque critère');
    if(!draft.dom) return say('Choisis le type de station');
  }
  if(!chatSend&&!same(who,moi)&&!cfg().url) return say('Pour un autre : ouvre le chat 👥 puis 🩺');
  var e={id:Date.now().toString(36)+Math.random().toString(36).slice(2,6),
    date:new Date().toLocaleDateString('fr-CA'),sdd:sdd,essai:parseInt(draft.essai,10)||'',who:who,from:moi,ps:draft.ps,dom:draft.dom,
    note:draft.note.trim().slice(0,800),
    score:notesOnly?'':(draft.score!==''?+String(draft.score).replace(',','.'):score()),
    miss:notesOnly?[]:draft.items.filter(function(i){return i.v!=='ok'}).map(function(i){return (i.v==='mid'?'➖ ':'❌ ')+i.label.slice(0,140)+(i.rule?' ('+i.rule+')':'')})};
  var t='ECOS1:'+JSON.stringify(e);
  if(t.length>3900) return say('Compte rendu trop long : raccourcis la note');
  if(chatSend) chatSend(t);
  if(same(who,moi)) addEntry(e);
  if(!notesOnly&&cfg().url){var q=get('ecos_queue',[]);q.push({entry:e});set('ecos_queue',q);flush()}
  draft=blank(); say(chatSend?'Envoyé dans le chat':(same(who,moi)?'Ajouté à ton carnet':'Envoyé vers le Sheet'));
  if(pop){pop.remove();pop=null;chatSend=null} render();
}

/* ---------- affichage ---------- */
var SHEET_ICON='<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="2" width="18" height="20" rx="3" fill="#1a9e6a"/><path d="M7 9h10v9H7zM7 12h10M7 15h10M11 9v9" stroke="#fff" stroke-width="1.4" fill="none"/></svg>';
var FIELD='width:100%;min-width:0;background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:10px;color:var(--text);font-family:var(--sans);font-size:16px;margin-bottom:8px;';
var CARD='background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:10px 12px;margin-top:8px;font-size:.8rem;';
function btn(act,label,on,extra,attr){return '<button type="button" data-a="'+act+'" '+(attr||'')+' style="border:1px solid var(--border);border-radius:10px;padding:9px 12px;font-family:var(--sans);font-weight:600;font-size:.82rem;cursor:pointer;background:'+(on?'var(--blue)':'var(--surface)')+';color:'+(on?'#fff':'var(--text)')+';'+(extra||'')+'">'+label+'</button>'}
function square(act,icon,label){return btn(act,icon,false,'width:42px;height:38px;padding:0;display:inline-flex;align-items:center;justify-content:center;font-size:1.15rem','aria-label="'+label+'"')}
function options(sel,list,first){return '<option value="">'+first+'</option>'+list.map(function(n){return '<option'+(n===sel?' selected':'')+'>'+esc(n)+'</option>'}).join('')}
function field(f,ph,val,extra){return '<input data-f="'+f+'" placeholder="'+ph+'" value="'+esc(val)+'" style="'+FIELD+(extra||'')+'">'}
function area(f,ph,val,rows){return '<textarea data-f="'+f+'" rows="'+rows+'" placeholder="'+ph+'" style="'+FIELD+'">'+esc(val)+'</textarea>'}
/* intitulés des SDD : sdd.js, chargé à part */
function sddTitle(n){return (window.SDD_TITRES||[])[parseInt(n,10)-1]||''}
var sj=document.createElement('script');sj.src='sdd.js';sj.onload=function(){[].forEach.call(document.querySelectorAll('[data-titre]'),function(d){d.textContent=sddTitle(draft.sdd)||'Intitulé'})};document.head.appendChild(sj);
/* noms proposés : membres de la discussion ouverte, sinon moi puis les contacts */
var chatNames=[];
function uniq(l){var v={};return l.map(function(n){return String(n||'').trim()}).filter(function(n){var k=n.toLowerCase();if(!n||v[k])return false;return v[k]=true})}
function discussion(){
  var t=[].map.call(document.querySelectorAll('b'),function(b){return b.textContent}).filter(function(x){return /^(👥|💬) /.test(x)})[0];
  if(!t) return [];
  var name=t.slice(t.indexOf(' ')+1);
  if(t.indexOf('💬')===0) return uniq([me(),name]);
  var all=get('annale_user_gm',{}), g=get('annale_user_groups',[]).filter(function(x){return x.n===name})[0];
  var m=g&&all[g.id+'|'+g.n]; return m?uniq([me()].concat(Object.keys(m).map(function(k){return m[k]}))):[];
}
function person(f,label,c){
  var moi=me(), names=chatSend?(c.group.length?c.group:chatNames)
    :uniq(c.group.concat(get('annale_user_friends',[]).map(function(x){return x.n}),get('annale_user_peers',[]).map(function(x){return x.n}))).filter(function(n){return !moi||!same(n,moi)});
  if(!names.length&&!moi) return field(f,label,draft[f]);
  var mine=!chatSend&&moi?'<option value="'+esc(moi)+'"'+(draft[f]===moi?' selected':'')+'>Moi</option>':'';
  return '<select data-f="'+f+'" style="'+FIELD+'">'+options(draft[f],names,label).replace('</option>','</option>'+mine)+'</select>';
}
function vStation(c){
  var h='<div style="display:flex;gap:8px;align-items:center">'+field('sdd','N° SDD',draft.sdd,'width:84px;flex:none')+'<div data-titre style="flex:1;font-size:.8rem;color:var(--soft);margin-bottom:8px">'+esc(sddTitle(draft.sdd)||'Intitulé')+'</div></div>'
    +field('essai','N° d’entraînement Hypocampus (facultatif)',draft.essai)
    +person('who','Évalué ?',c)+person('ps','PS / PSS (facultatif)',c)
    +(chatSend?person('obs','Observateur (facultatif)',c)+area('psf','Colle la fiche personnage du PS / PSS (facultatif)',draft.psf||'',3):'')
    +area('text','Colle la grille ou le corrigé',draft.text,4)+btn('parse','Analyser la grille')
    +'<select data-f="dom" style="'+FIELD+'margin-top:8px">'+options(draft.dom,DOMS,'Type de station…')+'</select>';
  draft.items.forEach(function(i,k){
    h+='<div style="'+CARD+'margin-top:6px;display:flex;gap:8px;align-items:center"><div style="flex:1">'+i.n+'. '+esc(i.label)+(i.rule?' <b style="color:var(--orange)">'+esc(i.rule)+'</b>':'')+(i.sub&&i.sub.length?'<div style="color:var(--soft);font-size:.72rem;margin-top:2px">'+i.sub.map(esc).join('<br>')+'</div>':'')+'</div>'
      +[['ok','✓','--green'],['mid','➖','--orange'],['no','✗','--red']].filter(function(x){return i.soft||x[0]!=='mid'}).map(function(x){return '<button type="button" data-a="v" data-k="'+k+'" data-v="'+x[0]+'" aria-label="'+x[0]+'" style="width:32px;height:32px;border-radius:8px;border:1px solid var(--border);color:'+(i.v===x[0]?'#fff':'var(--text)')+';background:'+(i.v===x[0]?'var('+x[2]+')':'transparent')+'">'+x[1]+'</button>'}).join('')+'</div>';
  });
  if(draft.items.length) h+='<div style="margin:10px 0 4px;font-size:.8rem">Note /20 (modifiable)</div>'+field('score','Note /20',draft.score!==''?draft.score:score());
  return h+'<div style="height:8px"></div>'+area('note','Notes pour l’évalué',draft.note,3)
    +btn('end',chatSend?'🏁 Fin de station : envoyer':'🏁 Fin de station',true,'width:100%;margin-bottom:8px')+(chatSend?btn('notes','Envoyer mes notes seules',false,'width:100%;margin-bottom:8px')+btn('prep','📤 Préparer la station (chrono)',false,'width:100%;margin-bottom:8px')+btn('share','⚙️ Partager les réglages',false,'width:100%'):'');
}
function title(e){return 'SDD '+esc(e.sdd)+(e.essai?' ('+esc(e.essai)+')':'')}
function baseHtml(e){return (e.miss||[]).map(function(m){return '<div>'+esc(m)+'</div>'}).join('')+(e.note?'<div>📝 '+esc(e.note)+'</div>':'')}
function clean(node){ // ne garde que le texte, les retours à la ligne, le gras et le surlignage
  var h='';[].forEach.call(node.childNodes,function(n){
    if(n.nodeType===3){h+=esc(n.nodeValue);return}
    if(n.nodeType!==1)return;
    var t=n.tagName, inner=clean(n), bg=n.style&&n.style.backgroundColor;
    var st=n.style||{}, deco=st.textDecorationLine||st.textDecoration||'';
    if(t==='U'||/underline/.test(deco)) inner='<u>'+inner+'</u>';
    if(t==='S'||t==='STRIKE'||/line-through/.test(deco)) inner='<s>'+inner+'</s>';
    if(t==='SPAN'&&/bold|[6-9]00/.test(st.fontWeight)) inner='<b>'+inner+'</b>';
    if(t==='BR')h+='<br>';
    else if(t==='MARK'||(bg&&bg!=='transparent'))h+='<mark>'+inner+'</mark>';
    else if(t==='B'||t==='STRONG')h+='<b>'+inner+'</b>';
    else if(t==='DIV'||t==='P')h+='<div>'+inner+'</div>';
    else h+=inner;
  });return h;
}
function vBook(c){
  var moi=me(), mine=book().filter(function(e){return !moi||same(e.who,moi)}), count={};
  mine.forEach(function(e){(e.miss||[]).forEach(function(m){var k=m.slice(2);count[k]=(count[k]||0)+1})});
  var top=Object.keys(count).filter(function(k){return count[k]>1}).sort(function(a,b){return count[b]-count[a]}).slice(0,3);
  var h=top.length?'<div style="margin:10px 0;font-size:.82rem"><b>Erreurs répétées</b><br>'+top.map(function(k){return esc(k)+' ×'+count[k]}).join('<br>')+'</div>':'';
  if(!mine.length) h+='<p style="color:var(--soft);font-size:.85rem;margin:12px 0">Aucun compte rendu. Ils arrivent depuis le chat 👥 ou l’onglet Station.</p>';
  mine.forEach(function(e){
    var small='padding:6px 9px;font-size:.74rem', id='data-id="'+esc(e.id)+'"';
    h+='<div style="'+CARD+'opacity:'+(e.done?'.55':'1')+'"><b>'+title(e)+'</b> · '+esc(e.date)+(e.score!==''?' · '+esc(e.score)+'/20':'')+' · par '+esc(e.from)
      +(e.score!==''||(e.miss||[]).length?'<select data-dom="'+esc(e.id)+'" aria-label="Type de station" style="'+FIELD+'margin:6px 0 0;padding:6px;font-size:.76rem">'+options(e.dom,DOMS,'Type de station ?')+'</select>':'')
      +'<div data-body="'+esc(e.id)+'" contenteditable="true" style="margin-top:6px;line-height:1.55;user-select:text;-webkit-user-select:text;outline:none;cursor:text;white-space:pre-wrap">'+(e.html!=null?e.html:baseHtml(e))+'</div>'
      +'<div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:8px">'+btn('rv','📅 RV',false,small,id)+btn('done',e.done?'Revu ✓':'Revu',false,small,id)+btn('del','🗑',false,small,id+' aria-label="Supprimer"')+'</div></div>';
  });
  return h;
}
function vStats(){
  var moi=me(), all=book().filter(function(e){return (!moi||same(e.who,moi))&&(e.score!==''||(e.miss||[]).length)});
  function avg(l){var n=l.filter(function(e){return e.score!==''});return n.length?Math.round(n.reduce(function(s,e){return s+ +e.score},0)/n.length*10)/10:null}
  function mark(v){return v===null?'<span style="color:var(--soft)">–</span>':'<b style="color:var(--'+(v<10?'red':v<14?'orange':'green')+')">'+v+'/20</b>'}
  var sdd={};all.forEach(function(e){sdd[e.sdd]=1});
  var rows=DOMS.map(function(d){var l=all.filter(function(e){return e.dom===d});return {d:d,n:l.length,a:avg(l)}});
  var done=rows.filter(function(r){return r.n});
  var untyped=all.filter(function(e){return DOMS.indexOf(e.dom)<0}).length;
  var h='<div style="'+CARD+'margin-top:0"><b>'+all.length+'</b> station'+(all.length>1?'s':'')+' · <b>'+Object.keys(sdd).length+'</b>/356 SDD · moyenne '+mark(avg(all))+' · <b>'+done.length+'</b>/11 types</div>';
  h+='<div style="'+CARD+'font-size:'+(touch()?'.8rem':'.74rem')+'">'+rows.map(function(r,i){return '<button type="button" data-a="type" data-t="'+i+'" style="display:flex;gap:8px;width:100%;padding:7px 0;border:none;border-bottom:1px solid var(--border);background:none;color:var(--text);font:inherit;text-align:left;cursor:pointer;opacity:'+(r.n?1:.5)+'"><span style="flex:1">'+r.d+'</span><span>'+r.n+'×</span></button>'}).join('')+'</div>';
  if(untyped) h+='<p style="color:var(--soft);font-size:.75rem">'+untyped+' station(s) sans type : à choisir dans Mon carnet.</p>';
  return h;
}
function touch(){return matchMedia('(pointer:coarse)').matches}
function sheetType(i){ // petite fiche par-dessus le bilan
  var d=DOMS[i], moi=me(), n=book().filter(function(e){return e.dom===d&&e.score!==''&&(!moi||same(e.who,moi))});
  var avg=n.length?Math.round(n.reduce(function(s,e){return s+ +e.score},0)/n.length*10)/10+'/20':'–';
  var o=document.createElement('div');o.id='ecos-fiche';o.style.cssText='position:fixed;inset:0;z-index:20002;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(0,0,0,.3)';
  o.innerHTML='<div style="background:var(--surface);color:var(--text);border-radius:14px;width:100%;max-width:320px;padding:12px 14px;font-size:'+(touch()?'.8rem':'.72rem')+';box-shadow:0 8px 30px rgba(0,0,0,.25)"><div style="display:flex;gap:8px;align-items:center"><b style="flex:1">'+d+'</b><button type="button" data-x aria-label="Fermer" style="border:none;background:none;color:var(--soft);cursor:pointer">✕</button></div>'
    +'<div style="margin:6px 0">Moyenne : <b>'+avg+'</b></div><div style="margin-bottom:4px">Erreurs fréquentes à intégrer</div>'
    +'<textarea rows="5" placeholder="À noter…" style="'+FIELD+'font-size:'+(touch()?'16px':'12px !important')+';padding:8px;margin:0">'+esc(get('ecos_errs',{})[d])+'</textarea></div>';
  o.oninput=function(ev){var all=get('ecos_errs',{});all[d]=ev.target.value;set('ecos_errs',all)};
  o.onclick=function(ev){if(ev.target===o||ev.target.closest('[data-x]'))o.remove()};
  document.body.appendChild(o);
}
function vCfg(c){
  var old=root.querySelector('details[data-cfg]'), h=field('gname','Nom du groupe',c.gname||'')+field('group','Prénoms du groupe, séparés par des virgules',c.group.join(', '))
    +(c.group.length?'<select data-f="me" style="'+FIELD+'">'+options(c.me,c.group,'Je suis…')+'</select>':field('me','Mon prénom',c.me))
    +field('sheet','Lien du Google Sheet',c.sheet)+field('url','Lien du script (finit par /exec)',c.url)+field('key','Clé du script',c.key)
    +btn('okcfg','✓ Valider',true,'width:100%;margin-bottom:8px')+btn('share','📤 Partager au groupe',false,'width:100%')+'<p style="color:var(--soft);font-size:.75rem">Reste sur cet appareil.</p>';
  return c.ok?'<details data-cfg'+(old&&old.open?' open':'')+' style="'+CARD+'"><summary style="font-weight:700;cursor:pointer;padding:4px 0">'+esc(c.gname||'Mon groupe')+'</summary><div style="margin-top:10px">'+h+'</div></details>':h;
}
function render(){
  var c=cfg();
  root.innerHTML='<div style="padding:16px 14px 110px;max-width:680px;margin:0 auto"><div style="display:flex;align-items:center;gap:8px;margin-bottom:12px"><h2 style="font-family:var(--serif);margin-right:auto">ECOS</h2>'
    +(tab==='book'?square('keys','⌨️','Raccourcis clavier'):'')+square('group','👥','Chat / appel direct')+square('sheet',SHEET_ICON,'Sheet')+'</div>'
    +'<div style="display:flex;gap:6px;margin-bottom:12px">'+btn('t-book','Mon carnet',tab==='book')+btn('t-station','Station',tab==='station')+btn('t-stats','Bilan',tab==='stats')+btn('t-cfg','Réglages',tab==='cfg')+'</div>'
    +(tab==='book'?vBook(c):tab==='stats'?vStats():tab==='station'?(pop?'':vStation(c)):vCfg(c))+'</div>';
}

/* ---------- RV : cartes de Pratique > Rappels ---------- */
function toCard(e,text){addCard('ECOS '+title(e)+' : quels points retenir ?',text)}
function addCard(recto,verso){
  var all=get('ednplan_anki_cards',{});
  (all.ECOS=all.ECOS||[]).push({recto:esc(recto),verso:esc(verso),college:'ECOS',item:'ECOS',created:Date.now()});
  set('ednplan_anki_cards',all);
  say('📅 RV créé (Pratique > Rappels)');
}

/* ---------- Fast Cartes (⌘⇧C) dans le carnet : recto puis verso ---------- */
var fast=null;
function inBody(){var s=window.getSelection();if(!s.rangeCount||s.isCollapsed)return null;
  var n=s.anchorNode, el=n.nodeType===1?n:n.parentNode, b=el.closest('#screen-ecos [data-body]');
  return b&&b.contains(s.focusNode)&&s.toString().trim()?s.toString().trim():null}
function fastStop(){if(fast){fast.bar.remove();fast=null}}
function fastHint(){fast.bar.textContent='⚡ Fast Cartes '+(fast.recto?'2/2 : sélectionne le verso':'1/2 : sélectionne le recto')+' (⌘ = multi-lignes, Échap = annuler)'}
function fastTake(more){
  var t=fast&&inBody(); if(!t) return;
  window.getSelection().removeAllRanges();
  if(more){fast.lines.push(t);return}
  var v=fast.lines.concat(t).join('\n'); fast.lines=[];
  if(!fast.recto){fast.recto=v;fastHint()} else{addCard(fast.recto,v);fastStop()}
}
function fastStart(){
  if(fast) return fastStop();
  fast={recto:null,lines:[],bar:document.createElement('div')};
  fast.bar.style.cssText='position:fixed;left:8px;right:8px;top:calc(env(safe-area-inset-top,0px) + 8px);z-index:30000;background:var(--blue);color:#fff;border-radius:10px;padding:9px 12px;font-size:.78rem;font-weight:700;text-align:center';
  document.body.appendChild(fast.bar);fastHint();fastTake(false);
}
document.addEventListener('pointerup',function(ev){if(fast)setTimeout(function(){fastTake(ev.metaKey||ev.ctrlKey)},0)});
document.addEventListener('keydown',function(ev){
  if(!root.classList.contains('active')) return fastStop();
  if(fast&&ev.key==='Escape') fastStop();
  else if(fast&&ev.key==='Enter'&&inBody()){ev.preventDefault();fastTake(false)}
  else if((ev.metaKey||ev.ctrlKey)&&ev.shiftKey&&ev.key.toLowerCase()==='c'&&tab==='book'){ev.preventDefault();fastStart()}
},true);

/* ---------- raccourcis du carnet ---------- */
function shortcuts(){
  var k='background:var(--surface);border:1px solid var(--border);border-radius:4px;padding:2px 6px;font-weight:700;font-size:.67rem;white-space:nowrap';
  function sec(t,rows){return '<details open style="margin-bottom:10px"><summary style="font-weight:700;font-size:.78rem;margin-bottom:6px;cursor:pointer">'+t+'</summary><div style="display:grid;grid-template-columns:auto 1fr;gap:5px 10px;align-items:center;font-size:.72rem">'+rows.map(function(r){return '<kbd style="'+k+'">'+r[0]+'</kbd><span>'+r[1]+'</span>'}).join('')+'</div></details>'}
  var o=document.createElement('div');o.style.cssText='position:fixed;inset:0;z-index:20002;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.25)';
  o.innerHTML='<div style="background:var(--surface);color:var(--text);border-radius:20px 20px 0 0;width:100%;max-width:480px;padding:18px 16px 32px;max-height:70vh;overflow-y:auto"><div style="display:flex;align-items:center;margin-bottom:12px"><b style="margin-right:auto">⌨️ Raccourcis clavier</b><button type="button" data-x aria-label="Fermer" style="border:none;border-radius:8px;padding:4px 10px;background:var(--surface2);color:var(--muted)">✕</button></div>'
    +sec('Dans une fiche',[['⌘B','Gras'],['⌘U','Souligner'],['⌘D','Surligner (couleur active)'],['⌘R','Barré'],['Tab','Indenter — ⇧Tab désindenter']])
    +sec('Outils rapides globaux',[['⌘⇧C','⚡ Fast Cartes']])+'</div>';
  o.onclick=function(ev){if(ev.target===o||ev.target.closest('[data-x]'))o.remove()};
  document.body.appendChild(o);
}
function unmark(node,body){ // retire le surlignage sous le curseur
  for(var n=node;n&&n!==body;n=n.parentNode){
    if(n.nodeType===1&&(n.tagName==='MARK'||(n.style&&n.style.backgroundColor))){
      while(n.firstChild)n.parentNode.insertBefore(n.firstChild,n); n.remove(); return true;
    }
  }
}
function keys(ev){
  var body=ev.target.closest&&ev.target.closest('[data-body]'); if(!body) return;
  var k=ev.key.toLowerCase(), cmd={b:'bold',u:'underline',r:'strikeThrough'}[k];
  if(ev.key==='Tab'){ev.preventDefault();
    if(!ev.shiftKey) document.execCommand('insertText',false,'\u2003');
    else{var s=window.getSelection(),n=s.anchorNode,o=s.anchorOffset;if(n&&n.nodeType===3&&n.nodeValue.charAt(o-1)==='\u2003')document.execCommand('delete')}
    return;
  }
  if(!(ev.metaKey||ev.ctrlKey)||ev.shiftKey) return;
  if(cmd){ev.preventDefault();document.execCommand(cmd)}
  else if(k==='d'){ev.preventDefault();
    var sel=window.getSelection(); if(!sel.rangeCount) return;
    if(!unmark(sel.anchorNode,body)&&!sel.isCollapsed) document.execCommand('hiliteColor',false,'#ffe566');
  }
  else return;
  saveEntry(body.dataset.body,function(e){e.html=clean(body)});
}

/* ---------- actions ---------- */
function attach(el,redraw){
  el.addEventListener('input',function(ev){
    var dom=ev.target.dataset.dom;
    if(dom){var val=ev.target.value;saveEntry(dom,function(e){e.dom=val});return}
    var body=ev.target.closest('[data-body]');
    if(body){saveEntry(body.dataset.body,function(e){e.html=clean(body)});return}
    var f=ev.target.dataset.f, v=ev.target.value; if(!f) return;
    if(el===root&&tab==='cfg'){
      var c=cfg(); c[f]=f==='group'?v.split(',').map(function(s){return s.trim()}).filter(Boolean):v.trim();
      set('ecoscfg',c);
    } else draft[f]=v;
    if(f==='sdd'){var d=el.querySelector('[data-titre]');if(d)d.textContent=sddTitle(v)||'Intitulé'}
  });
  el.addEventListener('change',function(ev){if(el===root&&tab==='cfg'&&ev.target.dataset.f==='group')redraw()});
  el.addEventListener('keydown',keys);
  el.addEventListener('paste',function(ev){ // collage en texte seul dans le carnet
    if(!ev.target.closest('[data-body]')) return;
    ev.preventDefault();document.execCommand('insertText',false,ev.clipboardData.getData('text/plain'));
  });
  // garde la sélection de texte quand on touche RV
  el.addEventListener('mousedown',function(ev){if(ev.target.closest('[data-a="rv"],[data-a="okcfg"]'))ev.preventDefault()});
  el.addEventListener('click',function(ev){
    var b=ev.target.closest('[data-a]'); if(!b) return;
    var a=b.dataset.a, id=b.dataset.id, entry=id&&book().filter(function(e){return e.id===id})[0];
    var div=id&&[].filter.call(el.querySelectorAll('[data-body]'),function(d){return d.dataset.body===id})[0];
    function selected(){var s=window.getSelection();return s.rangeCount&&!s.isCollapsed&&div.contains(s.anchorNode)&&div.contains(s.focusNode)?s:null}
    if(a.indexOf('t-')===0){fastStop();tab=a.slice(2);redraw()}
    else if(a==='keys') shortcuts();
    else if(a==='okcfg'){var k=cfg();k.ok=!!(k.group.length&&k.me);set('ecoscfg',k);var dt=el.querySelector('details[data-cfg]');if(dt)dt.open=false;say(k.ok?'✓ Réglages validés':'Ajoute les prénoms et choisis le tien');redraw()}
    else if(a==='type') sheetType(+b.dataset.t);
    else if(a==='group'){if(window.ucDirect)window.ucDirect()}
    else if(a==='sheet'){var u=cfg().sheet;if(/^https:\/\//.test(u))window.open(u,'_blank','noopener');else{tab='cfg';redraw();say('Ajoute le lien du Sheet')}}
    else if(a==='close'){pop.remove();pop=null;chatSend=null;render()}
    else if(a==='parse'){
      var m=draft.text.match(/SDD\s*(\d{1,3})\s*(?:\((\d{1,2})\))?/i); if(m){draft.sdd=m[1];if(m[2])draft.essai=m[2]}
      var r=parse(draft.text); draft.items=r.items; draft.score=r.total?Math.round(r.total[0]/r.total[1]*200)/10:'';
      if(!r.items.length) say('Aucun critère numéroté trouvé'); redraw();
    }
    else if(a==='v'){draft.items[+b.dataset.k].v=b.dataset.v;draft.score='';var y=el.scrollTop;redraw();el.scrollTop=y}
    else if(a==='end') finish(false);
    else if(a==='prep') prepare();
    else if(a==='share') share();
    else if(a==='notes') finish(true);
    else if(a==='rv'){var s=selected();toCard(entry,(s?s.toString():div.innerText).trim())}
    else if(a==='done'){saveEntry(id,function(e){e.done=!e.done});redraw()}
    else if(a==='del'){if(confirm('Supprimer ce compte rendu ?')){set('ecos_carnet',book().filter(function(e){return e.id!==id}));redraw()}}
  });
}
attach(root,render);

/* ---------- chat : partage des réglages et station chronométrée à plusieurs ---------- */
var grab=null, parts={}, stations={}, launched={}, live=null, ac=null;
function withSend(fn){ // réutilise l'envoi du chat via son bouton 🩺
  var b=[].filter.call(document.querySelectorAll('button'),function(x){return x.textContent==='🩺'})[0];
  if(!b) return false; grab=fn; b.click(); grab=null; return true;
}
function post(t){return withSend(function(send){send(t)})||(say('Ouvre d’abord la discussion 👥'),false)}
function share(){
  var c=cfg(); if(!c.group.length) return say('Ajoute d’abord les prénoms');
  var t='ECOSC1:'+JSON.stringify({gname:c.gname||'',group:c.group,sheet:c.sheet,url:c.url,key:c.key});
  if(chatSend){chatSend(t);say('Réglages partagés')} else if(post(t))say('Réglages partagés');
}
function join(d){
  var n=prompt('Ton prénom (comme dans le groupe)'); if(n===null) return;
  var m=d.group.filter(function(g){return same(g,n)})[0];
  if(!m) return say('Ce prénom ne figure pas dans le groupe');
  set('ecoscfg',Object.assign(cfg(),d,{me:m,ok:true})); say('✓ Réglages importés'); render();
}
function prepare(){
  if(!(draft.sdd>=1&&draft.sdd<=356)) return say('Numéro de SDD (1 à 356)');
  if(!draft.who) return say('Qui est évalué ?');
  if(!draft.items.length) return say('Colle puis analyse la grille');
  if(draft.ps&&same(draft.ps,draft.who)) return say('Le PS ne peut pas être l’évalué');
  if(draft.obs&&(same(draft.obs,draft.who)||draft.ps&&same(draft.obs,draft.ps))) return say('L’observateur ne peut pas avoir un autre rôle');
  var id=Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  var j=JSON.stringify({id:id,sdd:draft.sdd,essai:draft.essai,who:draft.who,ps:draft.ps,obs:draft.obs,psf:str(draft.psf,8000),dom:draft.dom,items:draft.items.map(function(i){return {n:i.n,label:i.label,rule:i.rule,sub:i.sub,soft:i.soft}})});
  var n=Math.ceil(j.length/3600);
  for(var k=0;k<n;k++) chatSend('ECOSP1:'+id+':'+k+':'+n+':'+j.substr(k*3600,3600));
  draft.sid=id; pop.remove();pop=null;chatSend=null; say('Station prête');
}
function str(v,n){return String(v==null?'':v).slice(0,n)}
function card(html){var d=document.createElement('div');d.style.cssText=CARD+'margin:0;max-width:85%;text-align:left;overflow-wrap:anywhere';d.innerHTML=html;return d}
function action(d,label,fn){var a=document.createElement('button');a.type='button';a.textContent=label;a.style.cssText='display:block;margin-top:6px;padding:9px 12px;border-radius:9px;border:none;background:var(--blue);color:#fff;font-weight:700;font-family:var(--sans)';a.onclick=fn;d.appendChild(a)}
function duoBubble(t){
  var d,m;
  if(t.indexOf('ECOSC1:')===0){
    try{var r=JSON.parse(t.slice(7));d={gname:str(r.gname,40),group:r.group.slice(0,12).map(function(x){return str(x,40)}),sheet:/^https:\/\/docs\.google\.com\//.test(r.sheet)?r.sheet:'',url:/^https:\/\/script\.google\.com\//.test(r.url)?r.url:'',key:str(r.key,200)}}catch(e){return null}
    var c=card('<b>⚙️ Réglages '+esc(d.gname||'ECOS')+'</b><div>'+d.group.map(esc).join(', ')+'</div>');
    action(c,'Importer',function(){join(d)});return c;
  }
  if((m=t.match(/^ECOSP1:([a-z0-9]{6,20}):(\d{1,2}):(\d{1,2}):([\s\S]*)$/))){
    var id=m[1],k=+m[2],n=+m[3],p=parts[id]||(parts[id]=[]);p[k]=m[4];
    if(k<n-1) return card('🩺 …');
    try{var s=JSON.parse(p.join(''));d={id:id,sdd:parseInt(s.sdd,10),essai:parseInt(s.essai,10)||'',who:str(s.who,40),ps:str(s.ps,40),obs:str(s.obs,40),psf:str(s.psf,8000),dom:DOMS.indexOf(s.dom)<0?'':s.dom,
      items:s.items.slice(0,60).map(function(i){return {n:+i.n||0,label:str(i.label,400),rule:str(i.rule,40),sub:(i.sub||[]).slice(0,30).map(function(x){return str(x,400)}),soft:!!i.soft,v:''}})}}catch(e){return card('🩺 Station incomplète')}
    stations[id]=d;
    var moi=me(), mine=moi&&same(d.who,moi), isPs=!mine&&moi&&d.ps&&same(d.ps,moi); // l'évalué ne voit ni le SDD ni la grille ; le PS, sa fiche seulement
    var b=card('<b>🩺 Station prête</b><div>Évalué : '+esc(d.who)+(d.ps?' · PS : '+esc(d.ps):'')+(d.obs?' · Observateur : '+esc(d.obs):'')+'</div>'+(isPs?psHtml(d):'')+(moi&&!mine&&!isPs?'<div>SDD '+d.sdd+' · '+esc(sddTitle(d.sdd))+'</div><div style="color:var(--soft)">En attente du lancement par '+esc(d.who)+'</div>':'')+(moi?'':'<div>Indique qui tu es dans ECOS > Réglages</div>'));
    if(mine) action(b,'▶ Lancer station',function(){if(launched[id])return say('Station déjà lancée');post('ECOSG1:'+JSON.stringify({id:id,t0:Date.now()}))});
    return b;
  }
  if(t.indexOf('ECOSG1:')===0){
    try{d=JSON.parse(t.slice(7))}catch(e){return null}
    var st=stations[d.id];launched[d.id]=true;
    if(st&&me()){var t0=Math.min(+d.t0||0,Date.now());if(Date.now()-t0<duree()*1000&&get('ecos_closed',[]).indexOf(st.id)<0&&!(live&&live.id===st.id))setTimeout(function(){start(st,t0)},0)}
    return card('⏱ Station lancée');
  }
  return null;
}
function psHtml(st){return '<div style="margin-top:6px"><b>Ta fiche personnage</b><div style="white-space:pre-wrap">'+(st.psf?esc(st.psf):'Aucune fiche collée.')+'</div></div>'}
function duree(){return window.ECOS_DUREE||480}
function unlock(){try{var A=window.AudioContext||window.webkitAudioContext;if(!ac&&A)ac=new A();if(ac&&ac.state==='suspended')ac.resume()}catch(e){}}
document.addEventListener('pointerdown',unlock,true);
function bell(){
  if(navigator.vibrate)navigator.vibrate([300,150,300]);
  if(!ac)return;
  [0,.4,.8,1.2].forEach(function(dl){[1,2.4,3.9].forEach(function(h,i){var o=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime+dl;o.frequency.value=880*h;g.gain.setValueAtTime(.4/(i+1),t);g.gain.exponentialRampToValueAtTime(.001,t+1);o.connect(g);g.connect(ac.destination);o.start(t);o.stop(t+1)})});
}
function stop(){
  if(!live)return;clearInterval(live.iv);clearTimeout(live.to);live.el.remove();if(live.lock)live.lock.release();
  var c=get('ecos_closed',[]);c.push(live.id);set('ecos_closed',c.slice(-30));live=null;
}
function start(st,t0){
  if(live&&live.id===st.id)return;
  if(live)stop();
  var mine=same(st.who,me()), isPs=!mine&&!!st.ps&&same(st.ps,me()), full=mine||isPs, el=document.createElement('div');el.id='ecos-live';
  el.style.cssText=full?'position:fixed;inset:0;z-index:20003;background:var(--bg);color:var(--text);overflow-y:auto;padding:calc(env(safe-area-inset-top,0px) + 16px) 14px 40px;text-align:center'
    :'position:fixed;left:8px;right:8px;top:calc(env(safe-area-inset-top,0px) + 6px);z-index:20004;background:var(--surface);color:var(--text);border:1px solid var(--border);border-radius:12px;padding:4px 10px;display:flex;align-items:center;box-shadow:0 4px 14px rgba(0,0,0,.2)';
  el.innerHTML=(full?'<div style="text-align:right">'+btn('x','✕',false,'','aria-label="Quitter la station"')+'</div>':'')+'<div data-t style="font-weight:700;font-variant-numeric:tabular-nums;'+(mine?'font-size:4rem;margin:18vh 0 8px':isPs?'font-size:2.4rem;margin:0 0 8px':'font-size:1.4rem;flex:1')+'"></div>'+(full?'<div data-fiche style="max-width:640px;margin:auto;text-align:left"></div>':btn('x','✕',false,'padding:4px 10px','aria-label="Arrêter le chrono"'));
  el.onclick=function(ev){if(ev.target.closest('[data-a="x"]')&&confirm('Quitter le chrono ?'))stop()};
  document.body.appendChild(el);
  if(isPs)el.querySelector('[data-fiche]').innerHTML=psHtml(st);
  var me_=live={id:st.id,el:el};
  if(navigator.wakeLock)navigator.wakeLock.request('screen').then(function(l){if(live===me_)me_.lock=l;else l.release()},function(){});
  if(!full){
    if(draft.sid!==st.id){draft=Object.assign(blank(),{sid:st.id,sdd:String(st.sdd),essai:String(st.essai),who:st.who,ps:st.ps,dom:st.dom,items:st.items.map(function(i){return Object.assign({},i)})})}
    withSend(function(send){window.ecosChatForm(send);pop.style.paddingTop='calc(env(safe-area-inset-top,0px) + 62px)'});
  }
  var out=el.querySelector('[data-t]');
  function tick(){
    var left=Math.max(0,Math.ceil((t0+duree()*1000-Date.now())/1000));
    out.textContent=left?Math.floor(left/60)+':'+('0'+left%60).slice(-2):'Temps écoulé';
    out.style.color=left<=60?'var(--'+(left?'orange':'red')+')':'var(--text)';
    if(left)return;
    clearInterval(me_.iv);bell();
    if(mine){out.style.fontSize='1.6rem';out.style.margin='0 0 10px';me_.to=setTimeout(function(){
      el.querySelector('[data-fiche]').innerHTML='<b>SDD '+st.sdd+' · '+esc(sddTitle(st.sdd))+'</b>'+st.items.map(function(i){return '<div style="'+CARD+'">'+i.n+'. '+esc(i.label)+(i.rule?' <b style="color:var(--orange)">'+esc(i.rule)+'</b>':'')+(i.sub.length?'<div style="color:var(--soft);font-size:.72rem">'+i.sub.map(esc).join('<br>')+'</div>':'')+'</div>'}).join('');
    },3000)}
  }
  me_.iv=setInterval(tick,250);tick();
}

/* ---------- dans le chat ---------- */
window.ecosChatForm=function(send){
  if(grab){var g=grab;grab=null;g(send);return}
  if(pop)pop.remove();
  chatSend=send;chatNames=discussion();
  pop=document.createElement('div');pop.id='ecos-pop';pop.style.cssText='position:fixed;inset:0;z-index:20001;background:var(--bg);color:var(--text);overflow-y:auto;padding:calc(env(safe-area-inset-top,0px) + 16px) 14px 40px';
  var p=pop;
  function draw(){p.innerHTML='<div style="max-width:640px;margin:auto"><div style="display:flex;align-items:center;margin-bottom:12px"><b style="margin-right:auto">🩺 Compte rendu ECOS</b>'+btn('close','✕',false,'','aria-label="Fermer"')+'</div>'+vStation(cfg())+'</div>'}
  render();draw();attach(p,draw);document.body.appendChild(p);
};
window.ecosBubble=function(t){
  var x=duoBubble(String(t)); if(x) return x;
  if(String(t).indexOf('ECOS1:')!==0) return null;
  var e;try{e=JSON.parse(t.slice(6))}catch(x){return null}
  if(!e||!/^[a-z0-9]{6,20}$/.test(e.id)||!e.who||!Array.isArray(e.miss)) return null;
  e={id:e.id,date:String(e.date).slice(0,10),sdd:parseInt(e.sdd,10)||0,essai:parseInt(e.essai,10)||'',who:String(e.who).slice(0,40),from:String(e.from).slice(0,40),
     note:String(e.note||'').slice(0,800),dom:DOMS.indexOf(e.dom)<0?'':e.dom,score:e.score===''?'':+e.score||0,miss:e.miss.slice(0,30).map(function(m){return String(m).slice(0,220)})};
  var d=document.createElement('div');d.style.cssText=CARD+'margin:0;max-width:85%;text-align:left;overflow-wrap:anywhere';
  d.innerHTML='<b>🩺 '+title(e)+' · '+esc(e.who)+'</b>'+(e.score!==''?' · '+e.score+'/20':'')+(e.dom?'<div>'+esc(e.dom)+'</div>':'')+baseHtml(e);
  if(!me()||same(e.who,me())){
    var has=book().some(function(x){return x.id===e.id}), a=document.createElement('button');a.type='button';
    a.textContent=has?'Dans ton carnet ✓':'➕ Ajouter à mon carnet';a.disabled=has;
    a.style.cssText='display:block;margin-top:6px;padding:7px 10px;border-radius:9px;border:none;background:var(--blue);color:#fff;font-weight:700;font-family:var(--sans)';
    a.onclick=function(){addEntry(e);a.textContent='Dans ton carnet ✓';a.disabled=true;render()};
    d.appendChild(a);
  }
  return d;
};
window.ecosOpen=function(){render();flush()};
window.ecosParse=parse;render();
})();
