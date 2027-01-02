/* Распознавание чека: фото → текст (Tesseract, прямо в телефоне) → строки с ценами → сопоставление со списком */
(function(G){
const SKIP=new RegExp('(?<![\\p{L}])(итог|всего|к оплате|jami|total|subtotal|наличн\\p{L}*|naqd|karta|карта|картой|card|cash|сдача|qaytim|change|ндс|qqs|nds|vat|инн|stir|inn|кассов\\p{L}*|чек|chek|check|kassa|кассир|kassir|sana|дата|date|время|vaqt|fiskal\\p{L}*|фиск\\p{L}*|тел|tel|rahmat|спасибо|thank\\p{L}*|mchj|мчж|ооо|llc|terminal|терминал|rrn|humo|uzcard|оплат\\p{L}*|to.?lov|tolov|bonus|бонус\\p{L}*|skidka|скидк\\p{L}*|chegirma|discount|manzil|адрес|address|smena|смена|qr|www|http\\p{L}*)(?![\\p{L}])','iu');
const TOT=/(итог|всего|к оплате|jami|total|to.?lov summasi)/i;
const X=/[x×хХ*¥@]/;
const toNum=(s,money)=>{s=String(s).trim();if(!s)return NaN;
  if(money&&/^\d{1,3}(\.\d{3})+$/.test(s))s=s.replace(/\./g,'');
  s=s.replace(/\s+/g,'');if(/^\d{1,3}(,\d{3})+\.\d{1,2}$/.test(s))s=s.replace(/,/g,'');return parseFloat(s.replace(',','.'))};
const nums=(piece,money)=>(piece.match(/-?\d{1,3}(?:\s\d{3}(?!\d))+(?:[.,]\d+)?|-?\d+(?:[.,]\d+)?/g)||[]).map(x=>toNum(x,money)).filter(x=>!isNaN(x));
const near=(a,b)=>Math.abs(a-b)<=Math.max(2,Math.abs(b)*0.015);
const niceQ=q=>q>0&&q<=200&&Math.abs(q*1000-Math.round(q*1000))<1e-6;
/* числовой «хвост» строки: количество × цена = сумма */
function tail(line){const t=line.replace(/[=]/g,' ').trim().split(/\s+/);let k=t.length;
  while(k>0&&(/^[x×хХ*¥@]$/i.test(t[k-1])||/\d/.test(t[k-1]))&&/^[-\d.,x×хХ*¥@]+$/i.test(t[k-1].replace(/(сум|so.?m|sum|uzs)$/i,'')))k--;
  return{name:t.slice(0,k).join(' '),num:t.slice(k).join(' ')}}
function interpret(str){const parts=str.split(X);let q,p,s,sure=false;
  if(parts.length>=2){const a=nums(parts[0]);const b=nums(parts.slice(1).join(' '),true);
    q=a.length?a[a.length-1]:1;if(b.length>=2){p=b[0];s=b[b.length-1];sure=near(q*p,s);if(!sure&&p)q=s/p}else if(b.length){p=b[0];s=q*p;sure=true}else return null}
  else{const n=nums(str,true),nq=nums(str,false);if(!n.length)return null;const Q=j=>nq.length===n.length?nq[j]:n[j];const raw=str.trim().split(/\s+/);
    if(n.length>=3){[q,p,s]=n.slice(-3);q=Q(n.length-3);sure=near(q*p,s);if(!sure&&near(p*q,s)===false&&p){q=s/p}}
    else if(n.length===2){const[a,b]=n;
      let done=false;const ds=String(raw[0]||'').replace(/\D/g,'');   // «2*3000» прочитано как «243000»
      for(let k=1;k<ds.length-2&&!done;k++){const qq=+ds.slice(0,k),pp=+ds.slice(k+1);if(qq>0&&qq<=50&&near(qq*pp,b)){q=qq;p=pp;s=b;sure=true;done=true}}
      if(!done){if(a>=100&&niceQ(b/a)&&b>=a){q=b/a;p=a;s=b;sure=true}else if(Q(0)<=100){q=Q(0);s=b;p=b/q}else{q=1;p=b;s=b}}}
    else{q=1;p=s=n[0]}}
  if(!(s>0)||!(q>0))return null;return{q:Math.round(q*1000)/1000,p:Math.round(s/q),s:Math.round(s),sure}}
function parse(text){const lines=String(text).split(/\r?\n/).map(l=>l.replace(/[|_~"«»]/g,' ').replace(/\s+/g,' ').trim()).filter(Boolean);
  const out=[];let total=null,pend='',disc=0;
  for(let li=0;li<lines.length;li++){let l=lines[li];
    {const a=tail(l),b=lines[li+1]&&tail(lines[li+1]);if(a.name&&a.num&&!X.test(a.num)&&nums(a.num).length===1&&b&&!b.name&&b.num&&X.test(b.num)&&!SKIP.test(l)){pend=l.replace(/^\d+[.)]\s*/,'');continue}}
    if(TOT.test(l)&&total==null){const n=nums(l,true);if(n.length)total=n[n.length-1];pend='';continue}
    if(/(?<![\p{L}])(скидк\p{L}*|chegirma|discount|skidka)(?![\p{L}])/iu.test(l)){const n=nums(l,true);if(n.length)disc+=Math.abs(n[n.length-1]);pend='';continue}
    if(SKIP.test(l)){pend='';continue}
    const {name,num}=tail(l);const nm=name.replace(/^\d+[.)]\s*/,'').replace(/[^\p{L}\d%.,'’ʼ\- ]/gu,'').trim();
    if(!num){if(/\p{L}{2,}/u.test(nm))pend=pend&&!/\d/.test(pend)&&pend.length<25?pend+' '+nm:nm;continue}
    const r=interpret(num);if(!r){if(/\p{L}{2,}/u.test(nm))pend=nm;continue}
    const n=(nm&&/\p{L}{2,}/u.test(nm))?nm:pend;pend='';if(!n)continue;
    out.push({n:n.slice(0,60),...r})}
  return{lines:out,total,disc}}

/* ---------- сопоставление со списком ---------- */
const DICT={kartoshka:'картошка',kartofel:'картошка',potato:'картошка',potatoes:'картошка',piyoz:'лук',onion:'лук',sabzi:'морковь',carrot:'морковь',pomidor:'помидоры',tomato:'помидоры',bodring:'огурцы',cucumber:'огурцы',
 karam:'капуста',cabbage:'капуста',qalampir:'перец',baqlajon:'баклажаны',sarimsoq:'чеснок',garlic:'чеснок',kartofel_:'картошка',lavlagi:'свекла',qovoq:'тыква',ukrop:'укроп',shivit:'укроп',kashnich:'кинза',petrushka:'петрушка',rayhon:'райхон',
 olma:'яблоки',apple:'яблоки',nok:'груши',banan:'бананы',banana:'бананы',apelsin:'апельсины',mandarin:'мандарины',limon:'лимон',lemon:'лимон',uzum:'виноград',anor:'гранат',xurmo:'хурма',kiwi:'киви',shaftoli:'персики',orik:'абрикосы',qovun:'дыня',tarvuz:'арбуз',mayiz:'изюм',yongoq:'орехи',
 gosht:'мясо',goshti:'мясо',mol:'говядина',beef:'говядина',qoy:'баранина',tovuq:'курица',chicken:'курица',qiyma:'фарш',kolbasa:'колбаса',sosiska:'сосиски',baliq:'рыба',fish:'рыба',
 sut:'молоко',milk:'молоко',qatiq:'катык',kefir:'кефир',suzma:'сузьма',smetana:'сметана',qaymoq:'каймак',tvorog:'творог',yogurt:'йогурт',pishloq:'сыр',cheese:'сыр',saryog:'масло сливочное',butter:'масло сливочное',tuxum:'яйца',egg:'яйца',eggs:'яйца',
 non:'лепёшка',bread:'хлеб',obinon:'обидон',batón:'батон',un:'мука',flour:'мука',guruch:'рис',rice:'рис',shakar:'сахар',sugar:'сахар',tuz:'соль',salt:'соль',makaron:'макароны',pasta:'макароны',yog:'масло',oil:'масло',grechka:'гречка',noxat:'нут',mosh:'маш',loviya:'фасоль',
 choy:'чай',tea:'чай',qahva:'кофе',kofe:'кофе',coffee:'кофе',pechenye:'печенье',pechene:'печенье',cookies:'печенье',konfet:'конфеты',shokolad:'шоколад',chocolate:'шоколад',asal:'мёд',honey:'мёд',holva:'халва',tort:'торт',
 suv:'вода',water:'вода',sharbat:'сок',juice:'сок',kola:'газировка',cola:'газировка',pepsi:'газировка',fanta:'газировка',kompot:'компот',muzqaymoq:'мороженое',chuchvara:'пельмени',manti:'манты',
 sovun:'мыло',soap:'мыло',shampun:'шампунь',shampoo:'шампунь',tish:'зубная',pasta_:'паста',kukun:'порошок',poroshok:'порошок',ariel:'порошок',tide:'порошок',persil:'порошок',fairy:'средство для посуды',ferri:'средство для посуды',
 salfetka:'салфетки',hojatxona:'туалетная',qogoz:'бумага',batareyka:'батарейки',battery:'батарейки',lampochka:'лампочка',paket:'пакеты',taglik:'подгузники',pampers:'подгузники',podguznik:'подгузники'};
const LAT=[['sh','ш'],['ch','ч'],["g'",'г'],["o'",'у'],['yo','ё'],['yu','ю'],['ya','я'],['ts','ц'],['a','а'],['b','б'],['d','д'],['e','е'],['f','ф'],['g','г'],['h','х'],['i','и'],['j','ж'],['k','к'],['l','л'],['m','м'],['n','н'],['o','о'],['p','п'],['q','к'],['r','р'],['s','с'],['t','т'],['u','у'],['v','в'],['x','х'],['y','й'],['z','з'],['c','к'],['w','в']];
const norm=s=>String(s).toLowerCase().replace(/ё/g,'е').replace(/[’ʼ`‘]/g,"'");
const translit=s=>{let r=norm(s);for(const[a,b]of LAT)r=r.split(a).join(b);return r.replace(/'/g,'')};
function toRu(name){const w=norm(name).replace(/[^a-zа-я0-9' ]/g,' ').split(/\s+/).filter(Boolean);let hit=false;
  const r=w.map(x=>{const k=x.replace(/'/g,'');const d=DICT[k]||DICT[k.replace(/(lar|i|si|ni)$/,'')];if(d){hit=true;return d}return /[a-z]/.test(x)?translit(x):x});
  return{ru:r.join(' '),hit}}
const words=s=>norm(s).replace(/[^a-zа-я0-9 ]/g,' ').split(/\s+/).filter(w=>w.length>=3&&!/^\d/.test(w));
const cp=(a,b)=>{let i=0;while(i<a.length&&i<b.length&&a[i]===b[i])i++;return i};
function score(rec,item){const A=words(rec),B=words(item);if(!A.length||!B.length)return 0;let best=0;
  for(const a of A)for(const b of B){const c=cp(a,b),m=Math.min(a.length,b.length);const need=Math.max(3,Math.min(5,m-1));
    if(c>=need){const s=(c/Math.max(a.length,b.length))*0.5+0.5;if(s>best)best=s}}
  return B[0]&&A.some(a=>cp(a,B[0])>=Math.max(3,Math.min(5,Math.min(a.length,B[0].length)-1)))?Math.min(1,best+0.15):best}
function match(lines,items){const cand=[];
  lines.forEach((l,li)=>{const {ru,hit}=toRu(l.n);l.ru=ru;l.dict=hit;
    items.forEach((it,ii)=>{if(it.rm)return;const s=Math.max(score(l.n,it.n),score(ru,it.n));if(s>=0.5)cand.push({li,ii,s})})});
  cand.sort((a,b)=>b.s-a.s);const usedL=new Set,usedI=new Set;
  for(const c of cand){if(usedL.has(c.li)||usedI.has(c.ii))continue;usedL.add(c.li);usedI.add(c.ii);lines[c.li].to=c.ii;lines[c.li].ms=c.s}
  return lines}

/* ---------- фото → текст ---------- */
function prep(file){return new Promise((res,rej)=>{const img=new Image();const u=URL.createObjectURL(file);
  img.onload=()=>{let w=img.naturalWidth,h=img.naturalHeight;const k=Math.min(1,2200/Math.max(w,h))*(Math.max(w,h)<1200?1.8:1);w=Math.round(w*k);h=Math.round(h*k);
    const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.drawImage(img,0,0,w,h);URL.revokeObjectURL(u);
    try{const d=x.getImageData(0,0,w,h),p=d.data;let lo=255,hi=0;const g=new Uint8Array(w*h);
      for(let i=0,j=0;i<p.length;i+=4,j++){const v=(p[i]*0.3+p[i+1]*0.59+p[i+2]*0.11)|0;g[j]=v}
      const hist=new Uint32Array(256);for(const v of g)hist[v]++;let acc=0;for(let v=0;v<256;v++){acc+=hist[v];if(acc>g.length*0.02){lo=v;break}}
      acc=0;for(let v=255;v>=0;v--){acc+=hist[v];if(acc>g.length*0.02){hi=v;break}}const r=Math.max(1,hi-lo);
      for(let i=0,j=0;i<p.length;i+=4,j++){const v=Math.max(0,Math.min(255,(g[j]-lo)*255/r));p[i]=p[i+1]=p[i+2]=v}x.putImageData(d,0,0)}catch(e){}
    res(c)};img.onerror=()=>{URL.revokeObjectURL(u);rej(new Error('Не удалось открыть фото'))};img.src=u})}
let worker=null,loading=null;
function loadLib(){return loading||(loading=new Promise((res,rej)=>{if(G.Tesseract)return res();const s=document.createElement('script');
  s.src='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';s.onload=res;s.onerror=()=>{loading=null;rej(new Error('Нет интернета для распознавания'))};document.head.appendChild(s)}))}
let prog=()=>{};
async function ocr(canvas,onProg){prog=onProg||(()=>{});await loadLib();
  if(!worker){prog('Загружаю распознавание (только в первый раз)…',0);
    worker=await G.Tesseract.createWorker(['rus','uzb','eng'],1,{logger:m=>{const p=Math.round((m.progress||0)*100);
      if(/load|init/i.test(m.status))prog('Загружаю распознавание (только в первый раз)… '+p+'%',p);else if(/recogn/i.test(m.status))prog('Читаю чек… '+p+'%',p)}});
    await worker.setParameters({tessedit_pageseg_mode:'6',preserve_interword_spaces:'1'})}
  prog('Читаю чек…',0);const r=await worker.recognize(canvas);return r.data.text}
G.RC={parse,match,toRu,prep,ocr};
})(typeof window!=='undefined'?window:globalThis);
if(typeof module!=='undefined')module.exports=globalThis.RC||window.RC;
