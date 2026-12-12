/* OVOFA — langues (10), textes qui s'adaptent, son d'ambiance */
(function(){
var LANGS=[["fr","🇫🇷","Français"],["en","🇬🇧","English"],["es","🇪🇸","Español"],["pt","🇧🇷","Português"],["de","🇩🇪","Deutsch"],["it","🇮🇹","Italiano"],["ru","🇷🇺","Русский"],["tr","🇹🇷","Türkçe"],["zh","🇨🇳","中文"],["hi","🇮🇳","हिन्दी"]];
var CODES=LANGS.map(function(l){return l[0]});
var V="1",D=null,cur="fr",busy=false;
var TO=new WeakMap(),AO=new WeakMap(),ATTR=["placeholder","aria-label","title"];
var SKIP="script,style,noscript,textarea,svg,code,[data-noi18n]";
var PUN="\\s\\d.,:;+\\-−–%$€×·()\\/!?…→›»«✓★⚡🎯🛑↺";
var EDGE=new RegExp("^(["+PUN+"]*)([\\s\\S]*?)(["+PUN+"]*)$");
function pick(){
 try{var s=localStorage.getItem("ovl");if(s&&CODES.indexOf(s)>=0)return s}catch(e){}
 var ls=navigator.languages&&navigator.languages.length?navigator.languages:[navigator.language||"fr"];
 for(var i=0;i<ls.length;i++){var c=String(ls[i]||"").slice(0,2).toLowerCase();if(CODES.indexOf(c)>=0)return c}
 return "en";
}
var NT=null;
function nt(){NT={};for(var k in D){if(/\d/.test(k)){var a=k.match(/\d+(?:[.,]\d+)?/g),b=String(D[k]).match(/\d+(?:[.,]\d+)?/g);if(b&&a.length===b.length)NT[k.replace(/\d+(?:[.,]\d+)?/g,"#")]=k}}}
function num(k){if(!/\d/.test(k))return null;if(!NT)nt();var q=k.replace(/\d+(?:[.,]\d+)?/g,"#"),src=NT[q];if(!src)return null;var v=k.match(/\d+(?:[.,]\d+)?/g),sv=src.match(/\d+(?:[.,]\d+)?/g),out=String(D[src]);
 var map={};sv.forEach(function(x,i){map[x]=v[i]});return out.replace(/\d+(?:[.,]\d+)?/g,function(x){return map[x]!=null?map[x]:x})}
function one(k){if(!k)return null;if(D[k]!=null)return D[k];var m=k.match(EDGE);
 if(m){if(m[2]&&D[m[2]]!=null)return m[1]+D[m[2]]+m[3];var t=k.slice(m[1].length);if(m[1]&&D[t]!=null)return m[1]+D[t];t=k.slice(0,k.length-m[3].length);if(m[3]&&D[t]!=null)return D[t]+m[3]}
 return num(k)}
function tr(t){
 var k=t.replace(/\s+/g," ").trim();if(!k||!/[A-Za-zÀ-ÿ]/.test(k))return null;
 var r=one(k);
 if(r==null&&k.indexOf(" · ")>0){var hit=0,ps=k.split(" · ").map(function(p){var x=one(p);if(x!=null){hit++;return x}return p});if(hit)r=ps.join(" · ")}
 if(r==null)return null;
 var a=t.match(/^\s*/)[0],b=t.match(/\s*$/)[0];return a+r+b;
}
function txt(n){
 var o=TO.get(n),v=n.nodeValue;
 if(o&&v===o.t){if(!D){n.nodeValue=o.s;TO.delete(n)}else{var r0=tr(o.s);if(r0!=null&&r0!==v){o.t=r0;n.nodeValue=r0}}return}
 if(!D){TO.delete(n);return}
 var r=tr(v);if(r!=null&&r!==v){TO.set(n,{s:v,t:r});n.nodeValue=r}else TO.delete(n);
}
function att(el){
 var m=AO.get(el)||{};
 for(var i=0;i<ATTR.length;i++){var a=ATTR[i],v=el.getAttribute(a);if(v==null)continue;var o=m[a];
  if(o&&v===o.t){if(!D){el.setAttribute(a,o.s);delete m[a]}else{var q=tr(o.s);if(q!=null&&q!==v){o.t=q;el.setAttribute(a,q)}}continue}
  if(!D){delete m[a];continue}
  var r=tr(v);if(r!=null&&r!==v){m[a]={s:v,t:r};el.setAttribute(a,r)}else delete m[a]}
 AO.set(el,m);
}
function walk(root){
 if(root.nodeType===3){if(!(root.parentElement&&root.parentElement.closest(SKIP)))txt(root);return}
 if(root.nodeType!==1||root.closest(SKIP))return;
 att(root);root.querySelectorAll("[placeholder],[aria-label],[title]").forEach(function(e){if(!e.closest(SKIP))att(e)});
 var w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:function(n){return n.parentElement&&n.parentElement.closest(SKIP)?2:1}}),n,l=[];
 while(n=w.nextNode())l.push(n);l.forEach(txt);
}
var mo=new MutationObserver(function(ms){
 if(busy)return;busy=true;var add=false;
 try{for(var i=0;i<ms.length;i++){var m=ms[i];
  if(m.type==="characterData")walk(m.target);
  else if(m.type==="attributes")att(m.target);
  else for(var j=0;j<m.addedNodes.length;j++){add=true;walk(m.addedNodes[j])}}}finally{busy=false}
 if(add)fitSoon();
});
var TITLE=document.title;
function apply(){
 busy=true;try{walk(document.body)}finally{busy=false}
 document.documentElement.lang=cur==="zh"?"zh-CN":cur;
 document.title=D?(tr(TITLE)||TITLE):TITLE;
 if(!apply.r){apply.r=1}else{try{typeof render==="function"&&render()}catch(e){}}
 var f=LANGS[CODES.indexOf(cur)];var e=document.getElementById("lgF");if(e)e.textContent=f[1];
 list();fitAll();
}
function set(c,save){
 if(CODES.indexOf(c)<0)c="fr";if(save)try{localStorage.setItem("ovl",c)}catch(e){}
 cur=c;
 NT=null;if(c==="fr"){D=null;apply();return}
 var k="ovl_"+V+"_"+c,cached=null;try{cached=JSON.parse(sessionStorage.getItem(k)||"null")}catch(e){}
 if(cached){D=cached;apply();return}
 fetch("i18n/"+c+".json?v="+V).then(function(r){return r.json()}).then(function(j){if(cur!==c)return;D=j;try{sessionStorage.setItem(k,JSON.stringify(j))}catch(e){}apply()}).catch(function(){});
}
function list(){
 var b=document.getElementById("lgL");if(!b)return;
 b.innerHTML=LANGS.map(function(l){return '<button data-l="'+l[0]+'" class="'+(l[0]===cur?"on":"")+'"><i>'+l[1]+'</i><span>'+l[2]+'</span></button>'}).join("");
}
document.addEventListener("click",function(e){var b=e.target.closest&&e.target.closest("#lgL [data-l]");if(!b)return;set(b.dataset.l,true);var m=document.getElementById("m-lang");if(m)m.classList.remove("open")});

var LOC={fr:"fr-FR",en:"en-GB",es:"es-ES",pt:"pt-BR",de:"de-DE",it:"it-IT",ru:"ru-RU",tr:"tr-TR",zh:"zh-CN",hi:"hi-IN"};
function lw(o,f){var g=o[f];o[f]=function(l){var a=[].slice.call(arguments);if(typeof l==="string"&&/^fr/i.test(l)&&cur!=="fr")a[0]=LOC[cur];return g.apply(this,a)}}
lw(Date.prototype,"toLocaleDateString");lw(Date.prototype,"toLocaleString");lw(Date.prototype,"toLocaleTimeString");
/* Règle : un texte trop long pour son bouton se réduit tout seul */
var FIT=".tile,button,.btn,.cxb,.pill,.tag,.chip,.seg>*,.tab,.tabs>*,nav a,nav button,.lk,.badge";
function fit(el){
 var cw=el.clientWidth;if(!cw)return;
 var key=cw+"|"+el.textContent.length+"|"+cur;if(el._fk===key)return;
 var ns=[el].concat([].slice.call(el.querySelectorAll("b,span,small,strong,em,i,div,p")));
 if(el._fz){ns.forEach(function(n){if(n._fb){n.style.fontSize="";n.style.whiteSpace="";n._fb=0}});el._fz=0}
 if(el.scrollWidth<=cw+1){el._fk=key;return}
 ns.forEach(function(n){n._fb=parseFloat(getComputedStyle(n).fontSize)||0});el._fz=1;
 for(var r=0.95;r>=0.68&&el.scrollWidth>cw+1;r-=0.05)ns.forEach(function(n){if(n._fb)n.style.fontSize=(n._fb*r).toFixed(2)+"px"});
 if(el.scrollWidth>cw+1)ns.forEach(function(n){n.style.whiteSpace="normal"});
 el._fk=key;
}
function fitAll(){document.querySelectorAll(FIT).forEach(function(el){try{fit(el)}catch(e){}})}
var ft=0;function fitSoon(){clearTimeout(ft);ft=setTimeout(fitAll,120)}
addEventListener("resize",fitSoon);document.addEventListener("click",function(){setTimeout(fitAll,60)},true);

/* Son d'ambiance calme, démarre au premier toucher, coupable en haut */
var AC=null,G=null,on=true;try{on=localStorage.getItem("ovs")!=="0"}catch(e){}
function btn(){var b=document.getElementById("sndB");if(b){b.classList.toggle("on",on&&!!AC);b.classList.toggle("off",!on)}}
function start(){
 if(!on||navigator.webdriver)return;
 if(AC){AC.resume();G.gain.cancelScheduledValues(AC.currentTime);G.gain.setTargetAtTime(0.055,AC.currentTime,1.2);btn();return}
 var C=window.AudioContext||window.webkitAudioContext;if(!C)return;
 AC=new C();G=AC.createGain();G.gain.value=0;
 var lp=AC.createBiquadFilter();lp.type="lowpass";lp.frequency.value=900;lp.Q.value=0.4;
 var dl=AC.createDelay(2),fb=AC.createGain(),wet=AC.createGain();dl.delayTime.value=0.48;fb.gain.value=0.42;wet.gain.value=0.35;
 lp.connect(G);lp.connect(dl);dl.connect(fb);fb.connect(dl);dl.connect(wet);wet.connect(G);G.connect(AC.destination);
 var lfo=AC.createOscillator(),lg=AC.createGain();lfo.frequency.value=0.05;lg.gain.value=380;lfo.connect(lg);lg.connect(lp.frequency);lfo.start();
 var chords=[[110,164.81,196,246.94,329.63],[87.31,130.81,174.61,220,261.63],[98,146.83,196,246.94,293.66],[82.41,123.47,164.81,207.65,246.94]];
 var vs=chords[0].map(function(f,i){var o=AC.createOscillator(),o2=AC.createOscillator(),g=AC.createGain();o.type="sine";o2.type="triangle";o.frequency.value=f;o2.frequency.value=f*2;o2.detune.value=6;g.gain.value=i?0.13:0.2;var g2=AC.createGain();g2.gain.value=0.25;o.connect(g);o2.connect(g2);g2.connect(g);g.connect(lp);o.start();o2.start();return [o,o2]});
 var ci=0;setInterval(function(){if(!AC||AC.state!=="running")return;ci=(ci+1)%chords.length;var t=AC.currentTime;vs.forEach(function(p,i){p[0].frequency.setTargetAtTime(chords[ci][i],t,1.6);p[1].frequency.setTargetAtTime(chords[ci][i]*2,t,1.6)})},9000);
 G.gain.setTargetAtTime(0.055,AC.currentTime,1.5);btn();
}
function stop(){if(AC&&G){G.gain.setTargetAtTime(0,AC.currentTime,0.25);setTimeout(function(){if(!on&&AC)AC.suspend()},900)}btn()}
var taps=0;
document.addEventListener("pointerdown",function(e){if(e.target.closest&&e.target.closest("#sndB"))return;if(++taps>=1&&on&&(!AC||AC.state!=="running"))start()},true);
document.addEventListener("visibilitychange",function(){if(!AC)return;if(document.hidden)AC.suspend();else if(on)AC.resume()});
function init(){
 var b=document.getElementById("sndB");if(b)b.onclick=function(e){e.stopPropagation();on=!on;try{localStorage.setItem("ovs",on?"1":"0")}catch(x){}on?start():stop()};
 btn();
 mo.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:ATTR});
 set(pick(),false);
 if(document.fonts&&document.fonts.ready)document.fonts.ready.then(fitAll);
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
window.OVL={set:function(c){set(c,true)},cur:function(){return cur}};
})();
