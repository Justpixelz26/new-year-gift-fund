// Midnight's own lettering, drawn from the zero in its logo: 198 x 348, 73 thick, a 52 wide slot, 66 corners.
(()=>{const H=348,W=198,A=65,M1=141,M2=207,B=283,S=73,E=125,R=66,r=14,C="#57dbfc";
const all=(a)=>[a,a,a,a],box=(x,y,w,h,q=r)=>({x,y,w,h,q}),cut=(x,y,w,h,q=13)=>({x,y,w,h,q,c:1}),poly=(...p)=>({p}),slot=()=>cut(S,A,52,B-A,16);
const G={
"0":[W,box(0,0,W,H,R),slot()],O:[W,box(0,0,W,H,R),slot()],D:[W,box(0,0,W,H,[r,R,R,r]),slot()],
C:[W,box(0,0,W,H,R),slot(),cut(E-14,132,120,84,0)],G:[W,box(0,0,W,H,R),slot(),cut(E-14,126,120,40,0),box(108,166,90,60,[r,r,0,r])],
E:[168,box(0,0,168,H),cut(S,A,200,M1-A,[13,0,0,13]),cut(S,M2,200,B-M2,[13,0,0,13])],F:[164,box(0,0,164,H),cut(S,A,200,M1-A,[13,0,0,13]),cut(S,M2,200,300,[13,0,0,0])],
H:[W,box(0,0,W,H),cut(S,-30,52,M1+30),cut(S,M2,52,300)],I:[S,box(0,0,S,H)],L:[158,box(0,0,158,H),cut(S,-30,200,B+30,[0,0,0,13])],
T:[188,box(0,0,188,A),box(57.5,0,S,H)],N:[W,box(0,0,W,H,[r,R,r,r]),cut(S,A,52,400,16)],M:[323,box(0,0,323,H,[r,R,r,r]),cut(S,A,52,400,16),cut(W,A,52,400,16)],
U:[W,box(0,0,W,H,[r,r,R,R]),cut(S,-40,52,B+40,16)],W:[323,box(0,0,323,H,[r,r,R,R]),cut(S,-40,52,B+40,16),cut(W,-40,52,B+40,16)],
V:[206,poly(0,0,74,0,103,232,132,0,206,0,150,H,56,H)],Y:[W,box(0,0,W,M2+14,[r,r,R,R]),cut(S,-40,52,M1+40,16),box(62.5,190,S,H-190,[0,0,r,r])],
A:[W,box(0,0,W,H,[R,R,r,r]),cut(S,A,52,92,16),cut(S,218,52,300,13)],P:[W,box(0,0,W,222,[r,R,R,r]),cut(S,A,52,92,16),box(0,0,S,H)],
R:[W,box(0,0,W,M2+2,[r,R,R,0]),cut(S,A,52,78,14),box(0,0,S,H),box(S-2,160,40,49,0),box(E,176,S,H-176,[30,30,r,r]),],
S:[W,box(0,0,W,H,R),cut(S,A,52,M1-A,14),cut(E-14,108,120,M1-108,0),cut(S,M2,52,B-M2,14),cut(-40,M2,S+54,240-M2,0)],
K:[204,box(0,0,S,H),poly(S-2,128,122,0,200,0,146,174,204,H,124,H,S-2,222)],
B:[W,box(0,0,W,H,[r,R,R,r]),cut(S,A,52,M1-A,14),cut(S,M2,52,B-M2,14),cut(W-13,M1+18,40,30,0)],
Q:[W,box(0,0,W,H,[R,R,r,R]),cut(S,A,52,B-A,16),poly(108,232,150,206,W,290,W,H,170,H)],
J:[176,box(103,0,S,H,[r,r,0,0]),box(0,206,176,H-206,[r,0,R,R]),cut(S-9,-40,39,B+40,16)],
X:[210,poly(0,0,80,0,105,96,130,0,210,0,148,174,210,H,130,H,105,252,80,H,0,H,62,174)],"'":[54,{...box(0,0,54,80,6)}],
"1":[106,box(33,0,S,H),box(0,0,60,A)],"2":[W,box(0,0,W,H,[R,R,r,r]),cut(S,A,52,M1-A,14),cut(-40,108,S+54,M1-108,0),cut(S,M2,200,B-M2,[13,0,0,13]),poly(E,150,W,130,W,160,150,M2,E,M2)],
"3":[W,box(0,0,W,H,R),cut(S,A,52,M1-A,14),cut(S,M2,52,B-M2,14),cut(-40,108,S+54,M1-108,0),cut(-40,M1-1,92,M2-M1+2,0),cut(-40,M2,S+54,240-M2,0)],
"7":[W,poly(0,0,W,0,W,92,136,H,56,H,118,A,0,A)],".":[54,{...box(0,294,54,54,3),b:1}],":":[54,{...box(0,82,54,54,3),b:1},{...box(0,213,54,54,3),b:1}],",":[54,{...box(0,294,54,54,3),b:1}]," ":[104]};
G["$"]=[W,...G.S.slice(1),box(82,-34,34,60,4),box(82,322,34,60,4)];
const K={"LT":-52,"AT":-10,"TA":-10,"YA":-8,"AY":-8,"LV":-20,"AV":-14,"VE":-6,"FA":-10,"PA":-14,"LY":-40,"FO":-4,"TO":-4,"LO":-6,"DA":0,"WA":0},GAP=18,PAD=60,Z=2,memo={};
function glyph(ch,color){const k=ch+color;if(memo[k])return memo[k];const g=G[ch];if(!g)throw new Error("no glyph "+ch);
 const c=document.createElement("canvas");c.width=(g[0]+PAD*2)*Z;c.height=(H+PAD*2)*Z;const x=c.getContext("2d");x.scale(Z,Z);x.translate(PAD,PAD);
 for(const s of g.slice(1)){x.globalCompositeOperation=s.c?"destination-out":"source-over";x.fillStyle=s.b?C:color;x.beginPath();if(s.p){for(let i=0;i<s.p.length;i+=2)x[i?"lineTo":"moveTo"](s.p[i],s.p[i+1]);x.closePath();x.fill();x.lineJoin="round";}else{x.roundRect(s.x,s.y,s.w,s.h,s.q);x.fill()}}
 return memo[k]={c,w:g[0]};}
const layout=(t)=>{let x=0;const o=[];[...t.toUpperCase()].forEach((ch,i,a)=>{if(i)x+=(ch===" "||a[i-1]===" "?0:GAP)+(K[a[i-1]+ch]||0);o.push([ch,x]);x+=G[ch][0]});return{o,w:x}};
const width=(t,h)=>layout(t).w*h/H,fit=(t,w)=>w*H/layout(t).w;
/** Draws a line with its cap height h. each(i,n) may return {dx,dy,s,a} for one letter. */
function line(x,t,X,Y,h,color="#f6f8fc",each){const L=layout(t),k=h/H,g0=x.globalAlpha;L.o.forEach(([ch,px],i)=>{if(ch===" ")return;const g=glyph(ch,color),e=each?each(i,L.o.length):{},s=e.s??1;x.globalAlpha=g0*(e.a??1);if(!x.globalAlpha)return;const cx=X+(px+g.w/2)*k+(e.dx||0),cy=Y+h/2+(e.dy||0);x.drawImage(g.c,cx-(g.w/2+PAD)*k*s,cy-(H/2+PAD)*k*s,(g.w+PAD*2)*k*s,(H+PAD*2)*k*s)});x.globalAlpha=g0;}
/** The same letters set around a circle. */
function arc(x,t,cx,cy,rad,h,mid,color="#f6f8fc"){const L=layout(t),k=h/H;L.o.forEach(([ch,px])=>{if(ch===" ")return;const g=glyph(ch,color),a=((px+g.w/2)*k-L.w*k/2)/rad+mid;x.save();x.translate(cx+Math.sin(a)*rad,cy-Math.cos(a)*rad);x.rotate(a);x.drawImage(g.c,-(g.w/2+PAD)*k,-(H/2+PAD)*k,(g.w+PAD*2)*k,(H+PAD*2)*k);x.restore()});}
globalThis.TYPE={line,arc,width,fit,C,G};
})();
