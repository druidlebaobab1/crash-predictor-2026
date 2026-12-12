/* OVOFA — musiques d'ambiance générées en direct (aucun fichier audio) */
(function(){
var AC=null,M=null,REV=null,DRY=null,T=null,step=0,nextT=0,P=null,bar=0,NB=null;
var mf=function(n){return 440*Math.pow(2,(n-69)/12)};
function ctx(){
 if(AC)return AC;var C=window.AudioContext||window.webkitAudioContext;if(!C)return null;AC=new C();
 var comp=AC.createDynamicsCompressor();comp.threshold.value=-18;comp.ratio.value=3;
 M=AC.createGain();M.gain.value=0;M.connect(comp);comp.connect(AC.destination);
 DRY=AC.createGain();DRY.connect(M);
 REV=AC.createConvolver();var len=AC.sampleRate*3.2,b=AC.createBuffer(2,len,AC.sampleRate);
 for(var c=0;c<2;c++){var d=b.getChannelData(c);for(var i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/len,2.6)}
 REV.buffer=b;var rg=AC.createGain();rg.gain.value=.9;REV.connect(rg);rg.connect(M);
 NB=AC.createBuffer(1,AC.sampleRate,AC.sampleRate);var nd=NB.getChannelData(0);for(var j=0;j<nd.length;j++)nd[j]=Math.random()*2-1;
 return AC;
}
function out(node,wet){var g=AC.createGain();g.gain.value=wet||0;node.connect(DRY);node.connect(g);g.connect(REV)}
function env(g,t,a,peak,dec,sus){g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(peak,t+a);g.gain.exponentialRampToValueAtTime(Math.max(sus||0.0001,0.0001),t+a+dec)}
function osc(type,f,t,dur,g){var o=AC.createOscillator();o.type=type;o.frequency.setValueAtTime(f,t);o.connect(g);o.start(t);o.stop(t+dur+.1);return o}
function noise(t,dur,ftype,fq,q,vol,dec,wet){var s=AC.createBufferSource();s.buffer=NB;var f=AC.createBiquadFilter();f.type=ftype;f.frequency.value=fq;f.Q.value=q||1;var g=AC.createGain();env(g,t,.002,vol,dec);s.connect(f);f.connect(g);out(g,wet);s.start(t,Math.random()*.5);s.stop(t+dur)}
var I={
 rhodes:function(n,t,v,d){var g=AC.createGain(),f=mf(n);env(g,t,.006,.16*v,d||1.8);var tr=AC.createGain();tr.gain.value=1;osc("sine",f,t,d||1.8,tr);var h=AC.createGain();h.gain.value=.22;osc("sine",f*2,t,1,h);h.connect(tr);var b=AC.createGain();b.gain.value=.06;osc("sine",f*7,t,.15,b);b.connect(tr);tr.connect(g);out(g,.35)},
 piano:function(n,t,v,d){var g=AC.createGain(),f=mf(n),lp=AC.createBiquadFilter();lp.type="lowpass";lp.frequency.value=P&&P.soft?1500:2600;env(g,t,P&&P.soft?.012:.003,.15*v,d||2.6);osc("triangle",f,t,d||2.6,lp);var h=AC.createGain();h.gain.value=P&&P.soft?.15:.35;osc("sine",f*2,t,1.5,h);h.connect(lp);lp.connect(g);out(g,.45)},
 bell:function(n,t,v){var g=AC.createGain(),f=mf(n);env(g,t,.004,.09*v,2.8);var c=AC.createOscillator();c.frequency.value=f;var m=AC.createOscillator();m.frequency.value=f*3.5;var mg=AC.createGain();mg.gain.setValueAtTime(f*1.8,t);mg.gain.exponentialRampToValueAtTime(1,t+1.5);m.connect(mg);mg.connect(c.frequency);c.connect(g);c.start(t);m.start(t);c.stop(t+3);m.stop(t+3);out(g,.6)},
 marimba:function(n,t,v){var g=AC.createGain(),f=mf(n);env(g,t,.003,.2*v,.55);osc("sine",f,t,.7,g);var h=AC.createGain();h.gain.value=.15;osc("sine",f*4,t,.2,h);h.connect(g);out(g,.3)},
 pluck:function(n,t,v){var g=AC.createGain(),f=mf(n),lp=AC.createBiquadFilter();lp.type="lowpass";lp.Q.value=2;lp.frequency.setValueAtTime(3200,t);lp.frequency.exponentialRampToValueAtTime(350,t+.35);env(g,t,.003,.1*v,.5);osc("sawtooth",f,t,.6,lp);lp.connect(g);out(g,.4)},
 vln:function(n,t,v,d){var g=AC.createGain(),f=mf(n),lp=AC.createBiquadFilter();lp.type="lowpass";lp.frequency.value=1700;lp.Q.value=.4;d=d||3;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.035*v,t+.9);g.gain.setValueAtTime(.035*v,t+d-.8);g.gain.exponentialRampToValueAtTime(.0001,t+d+.6);
  [-5,5].forEach(function(dt){var o=AC.createOscillator();o.type="sawtooth";o.frequency.value=f;o.detune.value=dt;var l=AC.createOscillator(),lg=AC.createGain();l.frequency.value=5.2;lg.gain.setValueAtTime(0,t);lg.gain.linearRampToValueAtTime(9,t+1.2);l.connect(lg);lg.connect(o.detune);l.start(t);l.stop(t+d+1);o.connect(lp);o.start(t);o.stop(t+d+1)});lp.connect(g);out(g,.8)},
 harp:function(n,t,v){var g=AC.createGain(),f=mf(n);env(g,t,.002,.12*v,1.6);osc("triangle",f,t,1.7,g);out(g,.65)}
};
function pad(ch,t,dur,kind){var lp=AC.createBiquadFilter();lp.type="lowpass";lp.frequency.value=kind==="str"?(P&&P.soft?1100:1500):850;var g=AC.createGain();var a=kind==="str"?2:1.2;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(kind==="str"?.05:.045,t+a);g.gain.setValueAtTime(kind==="str"?.05:.045,t+dur-.6);g.gain.exponentialRampToValueAtTime(.0001,t+dur+.8);
 ch.forEach(function(n){[-7,7].forEach(function(dt){var o=AC.createOscillator();o.type="sawtooth";o.frequency.value=mf(n);o.detune.value=dt;if(kind==="str"){var l=AC.createOscillator(),lg=AC.createGain();l.frequency.value=5;lg.gain.value=4;l.connect(lg);lg.connect(o.detune);l.start(t);l.stop(t+dur+1)}o.connect(lp);o.start(t);o.stop(t+dur+1)})});lp.connect(g);out(g,.7)}
var D={
 k:function(t,v){var g=AC.createGain(),o=AC.createOscillator();o.frequency.setValueAtTime(130,t);o.frequency.exponentialRampToValueAtTime(42,t+.13);env(g,t,.003,.55*v,.38);o.connect(g);o.start(t);o.stop(t+.5);out(g,0)},
 h:function(t,v){noise(t,.08,"highpass",7500,.7,.05*v,.05,.1)},
 o:function(t,v){noise(t,.3,"highpass",7000,.7,.04*v,.22,.15)},
 s:function(t,v){noise(t,.1,"bandpass",5200,1.4,.05*v,.07,.15)},
 c:function(t,v){noise(t,.2,"bandpass",1700,1.2,.12*v,.13,.35)},
 r:function(t,v){noise(t,.25,"bandpass",2400,.6,.03*v,.2,.2)},
 g:function(t,v){var g=AC.createGain(),o=AC.createOscillator();o.frequency.setValueAtTime(240,t);o.frequency.exponentialRampToValueAtTime(190,t+.12);env(g,t,.003,.22*v,.22);o.connect(g);o.start(t);o.stop(t+.3);out(g,.2)},
 t:function(t,v){var g=AC.createGain(),o=AC.createOscillator();o.frequency.setValueAtTime(160,t);o.frequency.exponentialRampToValueAtTime(120,t+.18);env(g,t,.003,.2*v,.3);o.connect(g);o.start(t);o.stop(t+.4);out(g,.25)}
};
function bass(n,t,d,v,kind){var g=AC.createGain(),lp=AC.createBiquadFilter();lp.type="lowpass";lp.frequency.value=kind==="saw"?500:380;env(g,t,.01,.3*v,d);osc(kind==="saw"?"sawtooth":"sine",mf(n),t,d,lp);var h=AC.createGain();h.gain.value=.25;osc("triangle",mf(n),t,d,h);h.connect(lp);lp.connect(g);out(g,0)}
function vinyl(t,dur){for(var i=0;i<6;i++)if(Math.random()<.6)noise(t+Math.random()*dur,.02,"highpass",2000,.5,.03,.01,0)}
/* chords as MIDI notes */
var Am9=[57,60,64,67,71],Dm9=[50,53,57,60,64],Fmaj7=[53,57,60,64],Em7=[52,55,59,62],Cmaj9=[48,52,55,59,62],G6=[55,59,62,64],Bbmaj7=[46,50,53,57],Dm7=[50,53,57,60],Gm9=[55,58,62,65,69],Ebmaj7=[51,55,58,62],Fm9=[53,56,60,63,67],Dbmaj7=[49,53,56,60],Abmaj7=[56,60,63,67],Cm9=[48,51,55,58,62];
var PR=[
 {n:"Lounge Doré",d:"Deep house douce, élégante",bpm:112,ch:[Am9,Dm9,Fmaj7,Em7],keys:"rhodes",kp:"..x...x...x..x..",bass:"x..x....x.x.....",dr:{k:"x...x...x...x...",h:"..x...x...x...x.",s:"....x.......x..."},pad:1,vol:.9},
 {n:"Casino Royal",d:"Jazz lounge chic",bpm:92,sw:.18,ch:[Dm9,G6,Cmaj9,Am9],keys:"rhodes",kp:"x.....x...x.....",bass:"x...x...x...x...",walk:1,dr:{r:"x.x.x.x.x.x.x.x.",k:"x.......x......."},vol:.9},
 {n:"Nuit Luxe",d:"Piano doux et violons, très calme",bpm:60,ch:[Fmaj7,Am9,Dm9,Bbmaj7],keys:"piano",kp:"x.......a...a...",pad:1,strings:1,soft:1,vln:"x.......x.......",vol:1},
 {n:"Chill Lo-fi",d:"Beat lent et chaleureux",bpm:80,sw:.12,ch:[Fmaj7,Em7,Dm7,Cmaj9],keys:"rhodes",kp:"x.......x..x....",bass:"x.......x.....x.",dr:{k:"x......xx.......",c:"....x.......x...",h:"x.x.x.x.x.x.x.x."},vinyl:1,vol:.95},
 {n:"Velours",d:"R&B lent et sensuel",bpm:70,ch:[Ebmaj7,Fm9,Gm9,Abmaj7],keys:"rhodes",kp:"x.......x.......",bass:"x.........x.....",dr:{k:"x.........x.....",c:"....x.......x...",h:"x.x.x.x.x.x.x.x."},pad:1,vol:.9},
 {n:"Cristal",d:"Clochettes scintillantes, luxe",bpm:96,ch:[Cmaj9,Am9,Fmaj7,G6],keys:"bell",kp:"a..a..a.a..a..a.",pad:1,vol:.85},
 {n:"Deep Focus",d:"Minimal, concentration",bpm:118,ch:[Am9,Am9,Fmaj7,G6],keys:"pluck",kp:"..a...a...a...a.",bass:"x.xxx.xxx.xxx.xx",bk:"saw",dr:{k:"x...x...x...x...",h:"..x...x...x...x.",o:"......x.......x."},vol:.8},
 {n:"Oasis Afro",d:"Afro-house chaleureuse",bpm:116,ch:[Dm9,Am9,Bbmaj7,Cmaj9],keys:"marimba",kp:"x..a..a...a..a..",bass:"x..x..x...x..x..",dr:{k:"x...x...x...x...",s:"xxxxxxxxxxxxxxxx",g:"..x..x....x..x..",t:"......x........x"},vol:.85},
 {n:"Cinéma",d:"Cordes qui montent, inspirant",bpm:64,ch:[Dm9,Bbmaj7,Fmaj7,Cmaj9],keys:"harp",kp:"a.a.a.a.a.a.a.a.",strings:1,bass:"x...............",vol:1},
 {n:"Sunset Tropical",d:"Tropical house légère",bpm:100,ch:[Fmaj7,G6,Em7,Am9],keys:"marimba",kp:"x..a..x..a..a.a.",bass:"x.....x...x.....",dr:{k:"x...x...x...x...",c:"....x.......x...",s:"..x...x...x...x."},vol:.85},
 {n:"Zen Gold",d:"Nappe pure, très calme",bpm:60,ch:[Am9,Fmaj7,Cmaj9,G6],pad:1,keys:"bell",kp:"x...............",vol:1.1},
 {n:"Piano Prestige",d:"Piano solo élégant",bpm:76,ch:[Cmaj9,Am9,Dm9,G6],keys:"piano",kp:"x..a..a.x..a..a.",bass:"x.......x.......",vol:1}
];
function tick(){
 var spb=60/P.bpm/4;
 while(nextT<AC.currentTime+.2){
  var s=step%16,t=nextT+(s%2?(P.sw||0)*spb:0),ch=P.ch[bar%P.ch.length];
  if(s===0){if(P.pad)pad(ch.slice(0,4),t,spb*16,"pad");if(P.strings)pad(ch.map(function(n){return n+12}).slice(0,4),t,spb*16,"str");if(P.vinyl)vinyl(t,spb*16)}
  if(P.kp){var c=P.kp[s];if(c==="x")ch.forEach(function(n,i){I[P.keys](n+12,t+i*.012,.9)});else if(c==="a"){var k=(step/2|0)%ch.length;I[P.keys](ch[k]+12+(Math.random()<.25?12:0),t,.8)}}
  if(P.vln&&P.vln[s]==="x"){var top=ch.slice(-3);I.vln(top[(bar*2+(s?1:0))%top.length]+12,t,1,spb*8)}
  if(P.bass&&P.bass[s]==="x"){var bn=ch[0]-12;if(P.walk)bn=[ch[0],ch[1],ch[2],ch[1]][(s/4)|0]-12;bass(bn,t,P.walk?spb*3.5:spb*(P.bk?1.6:3),1,P.bk)}
  if(P.dr)for(var k2 in P.dr)if(P.dr[k2][s]==="x")D[k2](t,s%4?.75:1);
  nextT+=spb;step++;if(step%16===0)bar++;
 }
}
var cur=-1,VOL=.42;
function play(i){if(!ctx())return;AC.resume();stop(true);P=PR[i];cur=i;step=0;bar=0;nextT=AC.currentTime+.1;M.gain.cancelScheduledValues(AC.currentTime);M.gain.setValueAtTime(M.gain.value,AC.currentTime);M.gain.linearRampToValueAtTime(VOL*(P.vol||1),AC.currentTime+1.5);T=setInterval(tick,40);tick()}
function stop(quick){if(T){clearInterval(T);T=null}if(AC&&M){M.gain.cancelScheduledValues(AC.currentTime);M.gain.setValueAtTime(M.gain.value,AC.currentTime);M.gain.linearRampToValueAtTime(0,AC.currentTime+(quick?.05:.5))}if(!quick)cur=-1}
document.addEventListener("visibilitychange",function(){if(!AC)return;if(document.hidden)AC.suspend();else if(T)AC.resume()});
function unlock(){var c=ctx();if(!c)return;if(c.state!=="running"){c.resume();try{var b=c.createBuffer(1,1,22050),s=c.createBufferSource();s.buffer=b;s.connect(c.destination);s.start(0)}catch(e){}}}
window.OVSND={list:PR,play:play,stop:stop,unlock:unlock,cur:function(){return cur},on:function(){return !!T&&!!AC&&AC.state==="running"},DEF:2};
})();
