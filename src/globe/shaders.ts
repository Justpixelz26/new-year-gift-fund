export const FLASHES = 8;
/** One exposure curve for everything, so bright things roll off like they do on camera instead of clipping. */
export const FILMIC = /* glsl */ `vec3 film(vec3 x){ x*=1.05; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }`;

export const earthVert = /* glsl */ `
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main(){ vUv=uv; vN=normalize(position); vW=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;

export const earthFrag = /* glsl */ `
precision highp float;
uniform sampler2D uDay,uNight,uClouds,uBump,uWater,uZones;
uniform vec3 uSun; uniform float uTime; uniform float uPassed; uniform float uNext; uniform float uNextGlow; uniform float uBurst; uniform float uBurstId; uniform float uHover; uniform float uGuides; uniform float uFilm;
uniform vec4 uFlash[${FLASHES}]; uniform vec3 uFlashCol[${FLASHES}];
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
${FILMIC}
float zone(vec2 uv){ return floor(texture2D(uZones,vec2(fract(uv.x),uv.y)).r*255.+.5)-1.; }
void main(){
  vec3 N=vN, V=normalize(cameraPosition-vW);
  // relief from the height map
  vec2 px=vec2(1./2048.,1./1024.);
  float hx=texture2D(uBump,vUv+vec2(px.x,0.)).r-texture2D(uBump,vUv-vec2(px.x,0.)).r;
  float hy=texture2D(uBump,vUv+vec2(0.,px.y)).r-texture2D(uBump,vUv-vec2(0.,px.y)).r;
  vec3 E=normalize(vec3(N.z,0.,-N.x)+1e-5), T=cross(N,E);
  vec3 n=normalize(N-(E*hx+T*hy)*.9);
  float sun=dot(n,uSun), flatSun=dot(N,uSun), facing=max(dot(N,V),0.);
  float day=smoothstep(-.10,.10,flatSun);
  vec3 ground=texture2D(uDay,vUv,-.7).rgb;
  float water=smoothstep(.35,.75,1.-texture2D(uWater,vUv).r);
  vec2 drift=vec2(uTime*.000035,0.);
  float cloud=texture2D(uClouds,vUv+drift,-.7).r, shade=texture2D(uClouds,vUv+drift+vec2(.0011,.0006)).r;
  cloud=smoothstep(.10,1.,cloud);
  // Sunlight reddens as it crosses more air near the edge of night.
  vec3 light=mix(vec3(1.,.34,.10),vec3(1.,.96,.90),smoothstep(-.02,.30,flatSun));
  float k=max(sun,0.)*smoothstep(-.03,.12,flatSun);
  vec3 lit=(ground*1.9+water*vec3(.004,.012,.030))*light*k*(1.-.55*shade);
  float glint=max(dot(n,normalize(uSun+V)),0.);
  lit+=water*(1.-cloud)*light*(pow(glint,60.)*.16+pow(glint,420.)*.5)*day;
  lit=mix(lit,light*(pow(max(flatSun+.03,0.),.8)*1.35),cloud*.94);
  lit+=vec3(.045,.12,.32)*pow(1.-facing,2.2)*smoothstep(-.05,.45,flatSun)*1.5;
  // The night half: starlight on land and cloud, almost nothing on water.
  vec3 dark=ground*vec3(.060,.080,.135)*(1.-water)+vec3(.0016,.0036,.0088)+cloud*vec3(.019,.026,.043);
  float lamps=texture2D(uNight,vUv,-.7).r; lamps=lamps*lamps*1.15+lamps*.10;
  float z=zone(vUv);
  float arrived=(z>=0.&&z<uPassed)?1.:0.;
  float isNext=(z>=0.&&abs(z-uNext)<.5)?1.:0.;
  float isBurst=(z>=0.&&abs(z-uBurstId)<.5)?uBurst:0.;
  float isHover=(z>=0.&&abs(z-uHover)<.5)?1.:0.;
  vec3 c=dark*(1.-day)+lit+lamps*(1.-cloud*.6)*vec3(1.,.63,.30)*(1.55+.6*arrived*uGuides+1.6*isBurst)*(1.-smoothstep(-.16,.02,flatSun));
  // The site marks the next region and the one you point at. The broadcast leaves the planet bare.
  if(uGuides>.5){
    float land=1.-water;
    c+=vec3(1.,.70,.32)*(.010*isNext*uNextGlow+.018*isHover+.012*isBurst)*(.1+.9*land);
    float wx=clamp(fwidth(vUv.x)*.7,.00006,.0009), wy=clamp(fwidth(vUv.y)*.7,.0001,.0009), b=0.;
    b=max(b,step(.5,abs(zone(vUv+vec2(wx,0.))-z))); b=max(b,step(.5,abs(zone(vUv-vec2(wx,0.))-z)));
    b=max(b,step(.5,abs(zone(vUv+vec2(0.,wy))-z))); b=max(b,step(.5,abs(zone(vUv-vec2(0.,wy))-z)));
    c+=b*vec3(1.,.74,.40)*(.17*isNext*uNextGlow+.2*isBurst+.24*isHover)*land;
  }
  // light thrown down by the fireworks
  for(int i=0;i<${FLASHES};i++){ float d=distance(vW,uFlash[i].xyz); float f=uFlash[i].w*exp(-d*d*90.); c+=uFlashCol[i]*f*(.012+ground*.35*(1.-water)+cloud*.30); }
  // thin air at the limb
  c+=vec3(.05,.16,.55)*pow(1.-facing,5.)*(.035+1.5*smoothstep(-.12,.30,flatSun));
  if(uFilm<.5) c=film(c);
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
  float up=max(h,0.), a=exp(-up*105.)*.85+exp(-up*34.)*.15; a*=1.-smoothstep(.09,.17,h);
  // Lit only where the sun reaches it. The night side keeps the faint line of airglow astronauts photograph.
  float on=smoothstep(-.20,.22,s), dusk=exp(-pow((s+.03)/.11,2.));
  vec3 col=vec3(.16,.42,1.)*on*1.5+vec3(1.,.36,.10)*dusk*exp(-up*60.)*.85+vec3(.10,.26,.34)*.055*exp(-pow((up-.012)/.007,2.));
  float k=1.;
  gl_FragColor=vec4(col*a*k,1.);
  #include <colorspace_fragment>
}`;

/** One shell: a rocket climbs, then throws out stars. Each star drops embers along its path, and every ember burns out where it was left. */
export const shellVert = /* glsl */ `
attribute vec4 aDir; // direction, speed
attribute vec4 aInfo; // place in the trail 0..1 (0 is the star itself), random, kind (0 star, 1 rocket), second colour 0/1
uniform vec3 uFrom,uAt,uUp,uSide,uFwd; uniform float uT,uRise,uSize,uSpread,uFall,uLife,uTrail,uPx,uTwinkle; uniform vec3 uA,uB;
varying vec4 vCol;
void main(){
  float s=aInfo.x, r=aInfo.y; vec3 p; float a, size;
  if(aInfo.z>.5){
    float k=clamp(uT/uRise,0.,1.)-s*.2, e=1.-pow(1.-clamp(k,0.,1.),2.2);
    p=mix(uFrom,uAt,e)+uSide*sin(k*26.+r*6.)*.0006; a=(uT<uRise+.12&&k>0.)?pow(1.-s,2.)*.8:0.; size=.6*(1.-s*.6);
    vCol=vec4(vec3(1.,.66,.34),a);
  } else {
    float t=uT-uRise, life=uLife*(.7+.3*r), end=min(life,1.35);
    float left=-log(1.-s*(1.-exp(-3.1*end)))/3.1; // when this ember was dropped, evenly spaced along the path
    float at=s<.001?t:left, age=max(t-at,0.);
    vec3 d=uSide*aDir.x+uFwd*aDir.y+uUp*aDir.z;
    p=uAt+d*aDir.w*uSpread*(1.-exp(-at*3.1))-uUp*(uFall*at*at+uFall*.35*age*age);
    float q=clamp(t/life,0.,1.), on=step(0.,t)*step(at,t+.001)*step(t,life);
    float ember=exp(-age/(uTrail*(.6+.6*r)))*mix(.22,1.,s)*pow(1.-q,.7)*.36*mix(.3,1.,smoothstep(0.,.45,t)), star=pow(1.-q,.9)*1.5;
    a=on*(s<.001?star:ember)*smoothstep(0.,.06,t);
    a*=mix(1.,.25+.9*step(.5,fract(sin(floor(uT*19.+r*7.)*(r*91.7+s*37.+3.))*431.)),uTwinkle*smoothstep(.3,.75,q));
    vec3 col=mix(uA,uB,aInfo.w), gold=vec3(1.,.55,.22); float hot=exp(-max(t,0.)*9.);
    col=s<.001?mix(col,vec3(1.,.93,.82),.25+.6*hot):mix(col,gold,.25*smoothstep(0.,1.,age));
    vCol=vec4(mix(col,vec3(1.,.92,.8),hot*.5),a*(1.+hot*.15)*mix(.45,1.,smoothstep(0.,.3,t))); size=s<.001?1.25:.8;
  }
  vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv;
  float px=size*uSize*uPx/-mv.z; gl_PointSize=a>.004?clamp(px,2.2,40.):0.; vCol.a*=min(1.,px/2.2);
}`;
export const shellFrag = /* glsl */ `
precision highp float; varying vec4 vCol;
void main(){ vec2 c=gl_PointCoord-.5; float d=length(c)*2.; float g=exp(-d*d*7.)*(1.-smoothstep(.8,1.,d)); gl_FragColor=vec4(vCol.rgb*g*vCol.a*1.7,1.);
#include <colorspace_fragment>
}`;

export const dotVert = /* glsl */ `
attribute float aM; uniform float uPx,uPassed,uNext,uTime; varying float vOn; varying float vNext;
void main(){ vOn=step(aM+.5,uPassed); vNext=1.-step(.5,abs(aM-uNext)); vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv;
 gl_PointSize=clamp((.0105+.006*vNext)*uPx/-mv.z,2.5,9.); }`;
export const dotFrag = /* glsl */ `
precision highp float; varying float vOn; varying float vNext;
void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.62,d); if(a<.02) discard; vec3 c=mix(vec3(.72,.82,1.),vec3(1.,.80,.45),max(vOn,vNext)); gl_FragColor=vec4(c,a*(.55+.45*max(vOn,vNext)));
#include <colorspace_fragment>
}`;
