export const FLASHES = 8;

export const earthVert = /* glsl */ `
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main(){ vUv=uv; vN=normalize(position); vW=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;

export const earthFrag = /* glsl */ `
precision highp float;
uniform sampler2D uDay,uNight,uClouds,uBump,uWater,uZones;
uniform vec3 uSun; uniform float uTime; uniform float uPassed; uniform float uNext; uniform float uNextGlow; uniform float uBurst; uniform float uBurstId; uniform float uHover;
uniform vec4 uFlash[${FLASHES}]; uniform vec3 uFlashCol[${FLASHES}];
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
float zone(vec2 uv){ return floor(texture2D(uZones,vec2(fract(uv.x),uv.y)).r*255.+.5)-1.; }
void main(){
  vec3 N=vN, V=normalize(cameraPosition-vW);
  // relief from the height map
  vec2 px=vec2(1./2048.,1./1024.);
  float hx=texture2D(uBump,vUv+vec2(px.x,0.)).r-texture2D(uBump,vUv-vec2(px.x,0.)).r;
  float hy=texture2D(uBump,vUv+vec2(0.,px.y)).r-texture2D(uBump,vUv-vec2(0.,px.y)).r;
  vec3 E=normalize(vec3(N.z,0.,-N.x)+1e-5), T=cross(N,E);
  vec3 n=normalize(N-(E*hx+T*hy)*.9);
  float sun=dot(n,uSun), flatSun=dot(N,uSun);
  float day=smoothstep(-.12,.22,flatSun);
  vec3 ground=texture2D(uDay,vUv).rgb; ground=pow(ground,vec3(1.12));
  float water=1.-texture2D(uWater,vUv).r;
  water=smoothstep(.35,.75,water);
  vec2 drift=vec2(uTime*.000035,0.);
  float cloud=texture2D(uClouds,vUv+drift).r;
  float shade=texture2D(uClouds,vUv+drift+vec2(.0014,.0008)).r;
  cloud=smoothstep(.12,.95,cloud);
  // sunlit half
  vec3 lit=ground*(max(sun,0.)*1.55+.03)*(1.-.45*shade*day);
  vec3 H=normalize(uSun+V);
  lit+=water*(1.-cloud)*pow(max(dot(n,H),0.),180.)*vec3(1.,.84,.62)*.5*day;
  vec3 warm=vec3(1.,.47,.24); float edge=smoothstep(-.14,.02,flatSun)*(1.-smoothstep(.02,.3,flatSun));
  lit=mix(lit,lit*warm*1.6,edge*.65);
  lit=mix(lit,mix(vec3(1.)*(pow(max(flatSun,0.),.75)*1.1+.015),warm*(.12+1.5*max(flatSun+.1,0.)),edge*.85),cloud*.88);
  // moonlit half
  float moon=.45+.55*max(dot(n,normalize(V+vec3(.4,.7,.2))),0.);
  vec3 dark=(ground*vec3(.30,.44,.92)*.36+vec3(.004,.010,.032))*moon;
  dark+=cloud*vec3(.085,.12,.225)*moon;
  float lamps=texture2D(uNight,vUv).r; lamps=pow(smoothstep(.05,.95,lamps),1.25);
  float z=zone(vUv);
  float arrived=(z>=0.&&z<uPassed)?1.:0.;
  float isNext=(z>=0.&&abs(z-uNext)<.5)?1.:0.;
  float isBurst=(z>=0.&&abs(z-uBurstId)<.5)?uBurst:0.;
  float isHover=(z>=0.&&abs(z-uHover)<.5)?1.:0.;
  vec3 lampCol=mix(vec3(1.,.66,.33),vec3(1.,.80,.46),arrived);
  vec3 night=dark+lamps*(1.-cloud*.55)*lampCol*(1.75+1.9*arrived+2.8*isBurst+.7*isNext*uNextGlow);
  vec3 c=mix(night,lit,day);
  // regions already in the new year hold a steady warmth; the next one waits with a brighter outline
  float land=1.-water;
  float glow=(.042*arrived+.085*isBurst+.09*isNext*uNextGlow+.09*isHover)*(.12+.88*land);
  c+=vec3(1.,.70,.32)*glow*(1.-day*.55);
  float wx=clamp(fwidth(vUv.x)*.7,.00006,.0009), wy=clamp(fwidth(vUv.y)*.7,.0001,.0009);
  float b=0.;
  b=max(b,step(.5,abs(zone(vUv+vec2(wx,0.))-z))); b=max(b,step(.5,abs(zone(vUv-vec2(wx,0.))-z)));
  b=max(b,step(.5,abs(zone(vUv+vec2(0.,wy))-z))); b=max(b,step(.5,abs(zone(vUv-vec2(0.,wy))-z)));
  c+=b*vec3(1.,.74,.40)*(.05*step(0.,z)+.20*arrived*(1.-day*.6)+.5*isNext*uNextGlow+.55*isBurst+.4*isHover)*(.3+.7*land);
  // light thrown down by the fireworks
  for(int i=0;i<${FLASHES};i++){ float d=distance(vW,uFlash[i].xyz); float f=uFlash[i].w*exp(-d*d*46.); c+=uFlashCol[i]*f*(.16+ground*.9+cloud*.85); }
  float rim=pow(1.-max(dot(N,V),0.),3.4);
  c+=mix(vec3(.07,.16,.44),vec3(.28,.52,1.),smoothstep(-.25,.35,flatSun))*rim*(.5+.5*day);
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export const airVert = /* glsl */ `varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
/** Air drawn on the inside of a larger ball: how much of it each line of sight passes through. */
export const airFrag = /* glsl */ `
precision highp float; uniform vec3 uSun; varying vec3 vP;
void main(){
  vec3 rd=normalize(vP-cameraPosition); float tc=-dot(cameraPosition,rd); vec3 near=cameraPosition+rd*tc;
  float h=length(near)-1.; if(h<-.02) discard;
  vec3 n=normalize(near); float s=dot(n,uSun);
  float a=exp(-max(h,0.)*70.)*.72+exp(-max(h,0.)*20.)*.13;
  a*=1.-smoothstep(.1,.19,h);
  vec3 col=mix(vec3(.06,.13,.42),vec3(.30,.56,1.),smoothstep(-.35,.3,s));
  float dusk=smoothstep(-.32,-.02,s)*(1.-smoothstep(-.02,.28,s));
  col=mix(col,vec3(1.,.48,.22),dusk*.72*exp(-max(h,0.)*22.));
  float k=.4+.85*smoothstep(-.35,.25,s);
  gl_FragColor=vec4(col*a*k,1.);
  #include <colorspace_fragment>
}`;

/** One shell: a rocket climbing, then stars thrown out in a chosen shape. Each star is drawn several times along its own path as a trail. */
export const shellVert = /* glsl */ `
attribute vec4 aDir; // direction, speed
attribute vec4 aInfo; // trail step 0..1, random, kind (0 star, 1 rocket), second colour 0/1
uniform vec3 uFrom,uAt,uUp,uSide,uFwd; uniform float uT,uRise,uSize,uSpread,uFall,uLife,uTrail,uPx,uTwinkle; uniform vec3 uA,uB;
varying vec4 vCol;
void main(){
  float trail=aInfo.x, r=aInfo.y; vec3 p; float a; float size;
  if(aInfo.z>.5){
    float k=clamp(uT/uRise,0.,1.)-trail*.17; float e=1.-pow(1.-clamp(k,0.,1.),2.2);
    p=mix(uFrom,uAt,e)+uSide*sin(k*26.+r*6.)*.0009; a=(uT<uRise+.12&&k>0.)?(1.-trail)*.85:0.; size=.55*(1.-trail*.7);
    vCol=vec4(vec3(1.,.78,.48),a);
  } else {
    float t=uT-uRise-trail*uTrail*(.5+.5*r); float life=uLife*(.72+.28*r); float q=t/life;
    float reach=1.-exp(-t*3.1);
    vec3 d=uSide*aDir.x+uFwd*aDir.y+uUp*aDir.z;
    p=uAt+d*aDir.w*uSpread*reach-uUp*uFall*t*t;
    float on=step(0.,t)*step(q,1.);
    a=on*pow(1.-q,1.15)*pow(1.-trail,1.5)*mix(1.,.62,step(.001,trail))*(.05+.95*smoothstep(0.,.5,t));
    a*=mix(1.,.35+.65*step(.45,fract(sin(floor(uT*17.)*(r*91.7+3.))*431.)),uTwinkle*smoothstep(.45,.8,q));
    vec3 col=mix(uA,uB,aInfo.w); float hot=exp(-max(t,0.)*6.)*(1.-trail);
    vCol=vec4(mix(col,vec3(1.,.95,.85),clamp(hot*.9,0.,1.)),a*(1.+hot*.8)); size=(1.-trail*.65)*(.7+.5*r)*(1.+hot*.4);
  }
  vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv;
  gl_PointSize=a>.003?clamp(size*uSize*uPx/-mv.z,1.,40.):0.;
}`;
export const shellFrag = /* glsl */ `
precision highp float; varying vec4 vCol;
void main(){ vec2 c=gl_PointCoord-.5; float d=length(c)*2.; float g=exp(-d*d*16.)*1.15+.2*exp(-d*d*3.2)*(1.-smoothstep(.65,1.,d)); gl_FragColor=vec4(vCol.rgb*g*vCol.a,1.); #include <colorspace_fragment>
}`.replace("; #include", ";\n#include");

export const dotVert = /* glsl */ `
attribute float aM; uniform float uPx,uPassed,uNext,uTime; varying float vOn; varying float vNext;
void main(){ vOn=step(aM+.5,uPassed); vNext=1.-step(.5,abs(aM-uNext)); vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv;
 gl_PointSize=clamp((.0105+.006*vNext)*uPx/-mv.z,2.5,9.); }`;
export const dotFrag = /* glsl */ `
precision highp float; varying float vOn; varying float vNext;
void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.62,d); if(a<.02) discard; vec3 c=mix(vec3(.72,.82,1.),vec3(1.,.80,.45),max(vOn,vNext)); gl_FragColor=vec4(c,a*(.55+.45*max(vOn,vNext)));
#include <colorspace_fragment>
}`;
