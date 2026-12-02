'use strict';

// Offline orthographic sprite baker. Local +x is the nose, +y the starboard wing, +z up.
// Each 256 px cell is rendered at 4x resolution before downsampling.
const fs = require('node:fs');
const path = require('node:path');
const {encodePng} = require('./generate-enemy-2.5d.cjs');
const out = path.join(__dirname, '../assets/aircraft');
const cell = 256, samples = 4, directions = 16, tau = 2 * Math.PI;
const metal = 0xbfc8c9, panel = 0xa5b2b7, bright = 0xd8dedb;
const glass = 0x527782, frame = 0xd2d8d5, ink = 0x293438, red = 0xb2322e;
const blue = 0x223c59, white = 0xf0efe3, yellow = 0xf4bd37;
const olive = 0x626758, black = 0x41484a;

function mesh() {
  const faces = [];
  function face(color, ...points) {
    for (let i = 1; i < points.length - 1; i++) faces.push([color, points[0], points[i], points[i + 1]]);
  }
  // Surface of a tapered hull. Sections specify x, half-width, half-height, and height of the axis.
  function hull(y, sections, color, slices = 32) {
    function point(x, angle, lift = 0) {
      const j = sections.findIndex(s => s[0] >= x);
      const b = sections[j < 0 ? sections.length - 1 : j], a = sections[Math.max(0, j - 1)];
      const t = (x - a[0]) / (b[0] - a[0] || 1);
      const mix = k => a[k] + (b[k] - a[k]) * t;
      const ca=Math.cos(angle),sa=Math.sin(angle),ry=mix(1),rz=mix(2);
      const p=[x,y+(ry+lift)*ca,mix(3)+(rz+lift)*sa];
      // Average adjacent longitudinal tangents at each ring to remove facet bands.
      const slope=(i,k)=>{
        const left=sections[Math.max(0,i-1)],right=sections[Math.min(sections.length-1,i+1)];
        return (right[k]-left[k])/(right[0]-left[0]);
      };
      const derivative=k=>slope(Math.max(0,j-1),k)*(1-t)+slope(Math.max(0,j),k)*t;
      p.normal=[-rz*ca*ca*derivative(1)-ry*sa*(sa*derivative(2)+derivative(3)),rz*ca,ry*sa];
      return p;
    }
    function patch(x1, x2, a1, a2, paint, lift = .18, n = 6) {
      const xs = [x1, ...sections.map(s => s[0]).filter(x => x > x1 && x < x2), x2];
      for (let j = 1; j < xs.length; j++) for (let i = 0; i < n; i++) {
        const lo = a1 + (a2-a1)*i/n, hi = a1 + (a2-a1)*(i+1)/n;
        face(paint, point(xs[j-1],lo,lift), point(xs[j-1],hi,lift), point(xs[j],hi,lift), point(xs[j],lo,lift));
      }
    }
    // Narrow surface geometry keeps seams visible after the atlas is scaled into the game.
    function panelLine(x1,x2,angle,paint,width=.026,lift=.255) {
      patch(x1,x2,angle-width,angle+width,paint,lift,1);
    }
    function panelRing(x,paint,half=.16,lift=.255) {
      patch(x-half,x+half,0,tau,paint,lift,48);
    }
    function rivetRow(x1,x2,angle,paint,count=9,lift=.31) {
      for(let i=0;i<count;i++) {
        const x=x1+(x2-x1)*i/Math.max(1,count-1);
        patch(x-.085,x+.085,angle-.016,angle+.016,paint,lift,1);
      }
    }
    patch(sections[0][0], sections.at(-1)[0], 0, tau, color, 0, slices);
    // Close both ends, including the dark, open-looking intake on a jet.
    for (const s of [sections[0],sections.at(-1)]) for (let i=0;i<slices;i++)
      face(ink,[s[0],y,s[3]],[...point(s[0],i*tau/slices)],[...point(s[0],(i+1)*tau/slices)]);
    return {point, patch, panelLine, panelRing, rivetRow};
  }
  // Taper and camber carry across the ailerons, paint bands and roundels.
  function wing(side, root, tip, span, z, color, stripe = false) {
    function point(u,v,lift=0) {
      const lead=root[0]+(tip[0]-root[0])*v, trail=root[1]+(tip[1]-root[1])*v;
      const tipCurve=Math.max(0,(v-.94)/.06)**2;
      const chord=lead-trail,camber=Math.sin(Math.PI*u)*(1-.55*v);
      const p=[lead-chord*u+tipCurve*(u-.50)*chord*.50,side*span*v,z+1.6*v+1.6*camber+lift];
      p.normal=[Math.PI*1.6*Math.cos(Math.PI*u)*(1-.55*v)/chord,-side*1.6/span,1];
      return p;
    }
    function patch(u0,u1,v0,v1,paint,lift=0) {
      const points=[point(u0,v0,lift),point(u1,v0,lift),point(u1,v1,lift),point(u0,v1,lift)];
      face(paint,...(side>0?points.reverse():points));
    }
    const chord=[0,.08,.29,.71,.735,1], stations=[0,.32,.59,.615,.745,.76,.94,.98,1];
    for(let i=1;i<chord.length;i++) for(let j=1;j<stations.length;j++) {
      const paint=stripe && j>=3 && j<=5 ? (j===4?yellow:ink) :
        i===4 ? tint(color,.75) : i===1 ? tint(color,1.06) : j===2 ? tint(color,.96) : color;
      patch(chord[i-1],chord[i],stations[j-1],stations[j],paint);
    }
    // A rounded leading lip, shallow plank seams and a separated outer aileron.
    for(let j=1;j<stations.length;j++){
      const va=stations[j-1],vb=stations[j],a=point(0,va),b=point(0,vb);
      face(tint(color,.72),a,b,[b[0]-.28,b[1],b[2]-.7],[a[0]-.28,a[1],a[2]-.7]);
    }
    for(const v of [.25,.42,.56,.82,.925]) {
      for(const [u0,u1] of [[.075,.29],[.29,.71],[.735,.97]])
        patch(u0,u1,v,v+.19/span,tint(color,.71),.075);
    }
    // Longitudinal skin joins and the narrow aileron/flap gaps.
    const panelInk=tint(color,.68);
    for(const u of [.29,.71,.735]) for(let j=1;j<stations.length;j++)
      patch(u-.004,u+.004,stations[j-1],stations[j],panelInk,.058);
    for(const u of [.18,.84]) for(let j=1;j<stations.length;j++)
      patch(u-.0025,u+.0025,stations[j-1],stations[j],tint(color,.82),.054);
    if(span>30) {
      for(const v of [.46,.65,.87])patch(.736,.91,v,v+.40/span,tint(color,.66),.13);
      if(color===olive||color===0x525b50) {
        for(let n=2;n<16;n++)patch(.1,.68,n/16,n/16+.46/span,tint(color,1.09),.095);
      }
    }
    // Tip navigation lights are deliberately tiny, but remain readable at high DPI.
    const light=side>0?0xc64038:0x45a77b;
    face(light,point(.075,.982,.16),point(.125,.989,.16),point(.125,.989,.25),point(.075,.982,.25));
    return point;
  }
  function marking(map, radius, national=true) {
    // Draw in local surface coordinates so the device foreshortens with its panel.
    const stamp=(color,pts)=>face(color,...pts.map(([a,b])=>map(a*radius,b*radius)));
    if(national) {
      for(const [color,w,h] of [[blue,1.85,.43],[white,1.72,.31],[red,1.72,.105]]) {
        stamp(color,[[-h,-w],[h,-w],[h,w],[-h,w]]);
      }
      for(let i=0;i<20;i++) {
        const a=i*tau/20,b=(i+1)*tau/20;
        stamp(blue,[[0,0],[Math.cos(a),Math.sin(a)],[Math.cos(b),Math.sin(b)]]);
      }
    }
    for(let i=0;i<10;i++){
      const a=i*tau/10,b=(i+1)*tau/10,ra=i%2?.39:1,rb=i%2?1:.39;
      stamp(national?white:red,[[0,0],[ra*Math.cos(a),ra*Math.sin(a)],[rb*Math.cos(b),rb*Math.sin(b)]]);
    }
  }
  function tailFin(y, profile, paint) {
    face(paint,...profile.map(([x,z])=>[x,y-.5,z]));
    face(paint,...profile.map(([x,z])=>[x,y+.5,z]).reverse());
    for(let i=0;i<profile.length;i++) {
      const [x,z]=profile[i],[nx,nz]=profile[(i+1)%profile.length];
      face(tint(paint,1.1),[x,y-.5,z],[nx,y-.5,nz],[nx,y+.5,nz],[x,y+.5,z]);
    }
  }
  function cockpit(y,x,length,width,z,height,divisions=2) {
    const s=[[-1,.04,.04],[-.72,.83,.76],[-.26,1,1],[.36,.95,.96],[.78,.73,.54],[1,.1,.1]];
    const shell=hull(y,s.map(([p,w,h])=>[x+p*length,w*width,h*height,z]),glass,36);
    for(const side of [0,Math.PI]) {
      shell.patch(x-length*.83,x+length*.83,side-.08,side+.08,ink,.20);
    }
    for(let i=1;i<=divisions;i++){
      const at=x+length*(-1+2*i/(divisions+1));
      shell.patch(at-.52,at+.52,0,Math.PI,ink,.19,24);
      shell.patch(at-.22,at+.22,0,Math.PI,frame,.26,24);
    }
    shell.patch(x-length*.85,x+length*.86,1.52,1.61,frame,.25);
  }
  function prop(x,y,z,r,count,phase,offset=0) {
    for(let i=0;i<count;i++){
      const a=(i+phase/4)*tau/count+offset, c=Math.cos(a),s=Math.sin(a);
      const p=(along,across)=>[x,y+along*c-across*s,z+along*s+across*c];
      face(0x404447,p(0,-.55),p(r*.65,-1.25),p(r,-.55),p(r,.55),p(r*.55,1.15),p(0,.55));
      face(0xb8aa82,p(r*.84,-.75),p(r,-.55),p(r,.55),p(r*.84,.72));
    }
    hull(y,[[x-.3,1.85,1.85,z],[x+.8,1.65,1.65,z],[x+2,.15,.15,z]],panel,10);
  }
  function engine(x,y,z,r,length,propR,blades,phase,color) {
    const cowl=hull(y,[[x-length,.35,.5,z],[x-length*.58,r*.82,r*.77,z],[x-3,r,r,z],[x,r*.92,r*.92,z]],color);
    cowl.patch(x-3.7,x-3.35,0,tau,tint(color,.55),.08,32);
    cowl.patch(x-.9,x-.32,0,tau,bright,.11,32);
    cowl.panelRing(x-length*.56,tint(color,.66),.12,.22);
    cowl.panelRing(x-1.15,tint(color,.72),.10,.24);
    for(let i=0;i<16;i++) {
      const a=i*tau/16;
      cowl.patch(x-length*.47,x-length*.38,a-.022,a+.022,tint(color,.70),.25,1);
    }
    for(let i=0;i<12;i++) {
      const a=i*tau/12;
      face(0x596064,[x+.10,y+.25*Math.cos(a),z+.25*Math.sin(a)],
        [x+.10,y+r*.78*Math.cos(a-.09),z+r*.78*Math.sin(a-.09)],
        [x+.10,y+r*.78*Math.cos(a+.09),z+r*.78*Math.sin(a+.09)]);
    }
    prop(x+.65,y,z,propR,blades,phase,y*.11);
  }
  function rod(a,b,r,color) {
    face(color,[a[0]-r,a[1],a[2]],[b[0]-r,b[1],b[2]],[b[0]+r,b[1],b[2]],[a[0]+r,a[1],a[2]]);
  }
  return {faces,face,hull,wing,marking,tailFin,cockpit,prop,engine,rod};
}

function tint(color,light) {
  const channel=shift=>Math.min(255,Math.round(((color>>shift)&255)*light));
  return channel(16)<<16 | channel(8)<<8 | channel(0);
}

function aircraft(key,phase) {
  const m=mesh(), {face,hull,wing,tailFin,marking,cockpit,prop,engine,rod}=m;
  if(key==='p61') {
    const center=hull(0,[[-23,.6,.8,3],[-13,5.7,6.1,3],[-3,7,7,3],[17,7.4,7.6,3],[32,6,6.4,3],[39,3.9,4,3],[41,.4,.5,3]],black);
    for(const x of [-13,-5,6,21,31,37]) center.panelRing(x,tint(black,.62));
    center.panelLine(-12,37,Math.PI/2-.62,tint(black,.66),.029,.26);
    center.rivetRow(-10,34,Math.PI/2-.62,tint(black,.52),11);
    cockpit(0,12,13,6.5,8,4.6,3);
    cockpit(0,-15,7,4.7,6,3,2);
    for(const s of [-1,1]){
      wing(s,[15,-14],[0,-9],55,2,black);
      const boom=hull(s*19,[[-38,1.1,1.3,4],[-26,2.4,2.8,3],[-6,4.5,4.9,2],[10,5.8,5.8,2],[20,5.6,5.6,2]],black);
      for(const x of [-28,-15,2,15]) boom.panelRing(x,tint(black,.64));
      boom.panelLine(-34,18,s<0?Math.PI-.48:.48,tint(black,.70),.027,.26);
      boom.rivetRow(-32,16,s<0?Math.PI-.48:.48,tint(black,.53),10);
      prop(21,s*19,2,11,4,phase,s*.31);
      tailFin(s*19,[[-24,4],[-28,13],[-34,17],[-38,16],[-38,4]],black);
    }
    face(black,[-27,-20,5],[-36,-20,5],[-36,20,5],[-27,20,5]);
  } else if(key==='beijingFive') {
    const body=hull(0,[[-39,.7,1.6,4],[-26,3.4,4,3],[-8,6.4,7,2],[15,7.1,7.6,2],[23,6.1,6,2],[30,6.2,6.2,2]],olive);
    for(const x of [-31,-23,-14,-2,10,20,27]) body.panelRing(x,tint(olive,.66));
    for(const a of [.62,Math.PI-.62]) {
      body.panelLine(-33,27,a,tint(olive,.64),.027,.26);
      body.rivetRow(-30,25,a,tint(olive,.52),10);
    }
    cockpit(0,15,7,6.4,7.4,4.4,2);
    prop(31,0,2,12,4,phase);
    for(const s of [-1,1]){
      wing(s,[3,-15],[0,-13],44,-5,0x525b50);
      wing(s,[12,-7],[10,-6],53,12,olive);
      for(const x of [-7,2]) rod([x,s*32,-4],[x+6,s*34,13],.8,ink);
      wing(s,[-25,-37],[-29,-35],16,3,olive);
      // The An-2 family retains fixed main wheels in flight.
      rod([9,s*5,-2],[8,s*9,-10],.8,ink);
      hull(s*9,[[5.4,.5,.7,-10],[7,1.1,2.5,-10],[9,1.1,2.5,-10],[10.4,.5,.7,-10]],ink);
    }
    tailFin(0,[[-23,3],[-29,13],[-35,16],[-38,15],[-39,4]],olive);
  } else if(key==='beijingOne') {
    const cabin=hull(0,[[-42,.6,1.3,3],[-30,2.6,3.4,3],[-17,4.7,5.7,2],[1,6.3,6.4,2],[20,6.1,6,2],[29,4.6,4.1,1],[35,1.1,1.6,.8],[36,.2,.4,.8]],metal);
    for(const x of [-33,-25,-18,-1,11,18,25,31]) cabin.panelRing(x,tint(metal,.71));
    for(const a of [.17,Math.PI-.17,1.95,Math.PI+1.19]) {
      cabin.panelLine(-36,32,a,tint(metal,.70),.024,.26);
      cabin.rivetRow(-34,30,a,tint(metal,.55),11);
    }
    cockpit(0,20,7.3,5.5,5.4,3.7,2);
    for(const s of [-1,1]){
      const angle=v=>s===1?v:Math.PI-v;
      cabin.patch(-28,26,angle(-.1),angle(.08),red);
      for(const x of [-12,-5,2,9]) cabin.patch(x,x+3.6,angle(.23),angle(.78),glass);
      marking((a,b)=>cabin.point(-22+a,angle(.35+b/3.8),.45),2,false);
      wing(s,[10,-15],[-1,-10],54,-1,metal);
      wing(s,[-25,-40],[-32,-38],19,4,metal);
      engine(18,s*17,1,4.7,22,9.4,2,phase,bright);
      if(phase===4) {
        rod([4,s*17,-1],[3,s*17,-8],.65,ink);
        hull(s*17,[[.5,.45,.6,-8],[2,1,2.3,-8],[4,1,2.3,-8],[5.5,.45,.6,-8]],ink);
      }
    }
    if(phase===4) {
      rod([26,0,-1],[25,0,-8],.55,ink);
      hull(0,[[23,.5,.5,-8],[24.5,.85,1.8,-8],[26,.85,1.6,-8],[27,.5,.5,-8]],ink);
    }
    tailFin(0,[[-23,4],[-32,16],[-38,18],[-40,17],[-41,4]],metal);
  } else if(key==='b29') {
    const body=hull(0,[[-41,.65,1.2,2],[-34,2.4,3.6,2],[-22,4,4.4,2],[-5,4.5,4.6,2],[23,4.6,4.6,2],[30,4.2,4.3,2],[36,2.9,3.3,2],[39,.55,1,2]],bright);
    for(const x of [-33,-24,-15,-3,10,20,27,32]) body.panelRing(x,tint(bright,.68));
    for(const a of [.62,Math.PI-.62]) {
      body.panelLine(-37,34,a,tint(bright,.66),.025,.26);
      body.rivetRow(-35,31,a,tint(bright,.53),13);
    }
    body.patch(29,38,.04,Math.PI-.04,glass);
    for(const x of [30,33.2,36]) body.patch(x,x+.48,.04,Math.PI-.04,frame,.45);
    for(const a of [.6,1.48,2.45]) body.patch(29,38,a,a+.09,frame,.48);
    for(const s of [-1,1]){
      const w=wing(s,[12,-10],[0,-5],55,1.5,metal);
      if(s===-1) marking((a,b)=>w(.48-a/10,.67+b/55,.32),2.8);
      wing(s,[-25,-38],[-32,-37],18,4,metal);
      for(const [y,x] of [[12,17],[25,14]])engine(x,s*y,2,2.9,18,6.2,4,phase,metal);
    }
    tailFin(0,[[-18,4],[-28,10],[-33,16],[-38,16],[-39,14],[-39,4]],metal);
  } else {
    const sabre=key==='f86';
    const tube=hull(0,[[-46,3,3.2,2],[-38,4.7,5,2],[-19,6.3,6.3,2],[0,7.3,7.5,2],[18,7.4,7.6,2],[32,6.2,6.5,2],[42,4.5,4.7,2],[44,3.6,3.7,2]],metal);
    for(const x of [-39,-31,-22,-11,2,12,24,33,39]) tube.panelRing(x,tint(metal,.68));
    for(const a of [.66,Math.PI-.66]) {
      tube.panelLine(-42,40,a,tint(metal,.64),.026,.26);
      tube.rivetRow(-39,37,a,tint(metal,.52),13);
    }
    tube.patch(42,44,0,tau,bright,.15,16);
    if(sabre){
      tube.patch(-19,-7,0,tau,ink,.23,16);
      tube.patch(-17.8,-8.2,0,tau,yellow,.42,16);
    }
    cockpit(0,17,12.4,5.4,7,5.4,sabre?1:2);
    for(const s of [-1,1]){
      const w=sabre?wing(s,[14,-11],[-14,-25],48,0,metal,true):wing(s,[10,-14],[5,-9],43,.2,metal);
      if(!sabre) hull(s*44,[[-17,.35,.35,1],[-11,2.7,2.9,1],[3,3.4,3.7,1],[14,2.5,2.8,1],[19,.3,.3,1]],panel);
      if(s===-1)marking((a,b)=>w(.45-a/14,(sabre?.43:.64)+b/46,.35),2.9);
      wing(s,[-27,-40],[-40,-46],18,4,panel);
    }
    tailFin(0,[[-22,6],[-36,21],[-42,22],[-44,20],[-42,5]],metal);
  }
  return m.faces;
}

// Both the light pass and the camera pass rasterize the same posed mesh.
function raster(triangle,size,visit) {
  const [a,b,c]=triangle,ux=b[0]-a[0],uy=b[1]-a[1],vx=c[0]-a[0],vy=c[1]-a[1];
  const det=ux*vy-uy*vx;
  if(Math.abs(det)<.00001)return;
  const left=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),right=Math.min(size,Math.ceil(Math.max(a[0],b[0],c[0])));
  const top=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),bottom=Math.min(size,Math.ceil(Math.max(a[1],b[1],c[1])));
  for(let y=top;y<bottom;y++)for(let x=left;x<right;x++) {
    const dx=x+.5-a[0],dy=y+.5-a[1],u=(dx*vy-dy*vx)/det,v=(ux*dy-uy*dx)/det;
    if(u>=0&&v>=0&&u+v<=1)visit(x,y,u,v,a[2]+u*(b[2]-a[2])+v*(c[2]-a[2]));
  }
}

const pitch=.64, lift=Math.sqrt(1-pitch*pitch);
function finish(color,n) {
  if(color<0)return [(~color>>16)&255,(~color>>8)&255,~color&255];
  const len=Math.hypot(...n)||1, side=n[2]<0?-1:1;
  const x=n[0]/len*side,y=n[1]/len*side,z=n[2]/len*side;
  const sun=Math.max(0,-.40*x-.57*y+.718*z), sky=-lift*y+pitch*z;
  const reflectedHeight=-lift*2*y*z+pitch*(2*z*z-1);
  const horizon=Math.exp(-((reflectedHeight-.13)**2)/.027);
  const shine=Math.max(0,-.215*x-.31*y+.925*z)**50;
  const r=color>>16,g=(color>>8)&255,b=color&255;
  const polished=Math.min(r,g,b)>118&&Math.max(r,g,b)-Math.min(r,g,b)<42;
  const reflect=color===glass?1:polished?.82:color===black?.42:.14;
  const base=.38+.44*sun+.22*(sky+1)/2+.12*reflect*reflectedHeight;
  const gloss=reflect*(46*horizon+95*shine);
  const cool=(1-sun)*(.6+.4*reflect);
  if(color===glass) {
    const blueSky=Math.max(0,reflectedHeight);
    return [19+54*blueSky+gloss,44+77*blueSky+gloss,54+84*blueSky+gloss];
  }
  return [r*base+gloss*.99+4*cool,g*base+gloss+10*cool,b*base+gloss*1.01+16*cool];
}

function bake(faces,yaw) {
  const size=cell*samples,scale=size*1.32/160,c=Math.cos(yaw),s=Math.sin(yaw);
  const lightSize=cell*5/4,lightScale=1.26,lightX=.40/.718,lightY=.57/.718;
  const shadow=new Float32Array(lightSize**2).fill(-Infinity);
  const colorBuffer=new Uint8ClampedArray(size*size*3),depth=new Float32Array(size*size).fill(-Infinity);
  function view([x,y,z]) {
    const forward=x*s+y*c;
    return [x*c-y*s,forward*pitch-z*lift,forward*lift+z*pitch];
  }
  const polygons=faces.map(([paint,...points])=>{
    const verts=points.map(view);
    if(paint>=0){
      const tex=verts.map(([x,y,z])=>[lightSize/2+(x+z*lightX)*lightScale,lightSize/2+(y+z*lightY)*lightScale,z]);
      raster(tex,lightSize,(x,y,u,v,z)=>{
        const at=y*lightSize+x;
        if(z>shadow[at])shadow[at]=z;
      });
    }
    return {paint,points,verts};
  });
  for(const {paint,points,verts} of polygons) {
    const [a,b,d]=verts;
    const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=d[0]-a[0],vy=d[1]-a[1],vz=d[2]-a[2];
    const normal=[uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx];
    const tones=points.map(p=>finish(paint,p.normal?view(p.normal):normal));
    const [first,second,third]=tones;
    const screen=verts.map(([x,y,z])=>[size/2+scale*x,size/2+scale*y,z]);
    raster(screen,size,(x,y,u,v,z)=>{
      const index=y*size+x;
      if(z+.0001<depth[index])return;
      depth[index]=z;
      const sx=Math.floor(lightSize/2+((x+.5-size/2)/scale+z*lightX)*lightScale);
      const sy=Math.floor(lightSize/2+((y+.5-size/2)/scale+z*lightY)*lightScale);
      const idx=sy*lightSize+sx, bias=1.65;
      let shade=1;
      if(paint>=0&&sx>0&&sx+1<lightSize&&sy>0&&sy+1<lightSize) {
        const hits=(shadow[idx]>z+bias)+(shadow[idx-1]>z+bias)+(shadow[idx-lightSize]>z+bias)+(shadow[idx-lightSize-1]>z+bias);
        shade-=hits*.064;
      }
      for(let k=0;k<3;k++)colorBuffer[index*3+k]=(first[k]+u*(second[k]-first[k])+v*(third[k]-first[k]))*shade;
    });
  }
  const pixels=Buffer.alloc(cell*cell*4);
  for(let y=0;y<cell;y++)for(let x=0;x<cell;x++) {
    let count=0,r=0,g=0,b=0;
    for(let iy=0;iy<samples;iy++)for(let ix=0;ix<samples;ix++){
      const i=(y*samples+iy)*size+x*samples+ix;
      if(depth[i]===-Infinity)continue;
      count++;r+=colorBuffer[i*3];g+=colorBuffer[i*3+1];b+=colorBuffer[i*3+2];
    }
    if(!count)continue;
    const i=(y*cell+x)*4;
    pixels[i]=Math.round(r/count);pixels[i+1]=Math.round(g/count);pixels[i+2]=Math.round(b/count);
    pixels[i+3]=Math.round(255*count/(samples*samples));
  }
  return pixels;
}

fs.mkdirSync(out,{recursive:true});
function writeAtlas(name,models){
  const width=8*cell,height=2*models.length*cell,sheet=Buffer.alloc(width*height*4);
  for(const [phase,model] of models.entries()){
    for(let dir=0;dir<directions;dir++){
      const tile=bake(model,tau*dir/directions);
      const left=dir%8*cell,top=(phase*2+Math.floor(dir/8))*cell;
      for(let y=0;y<cell;y++)tile.copy(sheet,4*((top+y)*width+left),4*y*cell,4*(y+1)*cell);
    }
  }
  fs.writeFileSync(path.join(out,name+'.png'),encodePng(width,height,sheet));
}

// Paint the action with the airframe so near/far flashes and propellers occlude correctly.
function actionPose(key,action,step) {
  const model=aircraft(key,step), vfx=mesh();
  let pitchAngle,roll=0,kick=0;
  if(action==='gun') {
    const friendly=key.startsWith('beijing');
    const mounts={beijingOne:[[4,-29,0],[4,29,0]],beijingFive:[[11,22,12.8]],
      f86:[[40,-4,3],[40,4,3]],f84:[[42,-3,2],[42,3,2]],b29:[[25,0,6.6]]};
    pitchAngle=[.045,.095,.055,.015][step];
    kick=[.8,2.1,1.1,.25][step];
    if(step<3)for(const [x,y,z] of mounts[key]) {
      const len=[10,19,7][step], r=[2.1,3.2,1.45][step];
      const hot=friendly?0xffcb59:0xff9953;
      const tip=[x+len,y,z], root=[x,y,z];
      for(let j=0;j<8;j++){
        const edge=i=>{
          const a=i*tau/8, radius=r*(i%2?.62:1);
          return [x+len*.3,y+Math.cos(a)*radius,z+Math.sin(a)*radius];
        };
        vfx.face(~(j%2?hot:0xffaf52),edge(j),edge(j+1),tip);
        vfx.face(~0xfff4be,root,edge(j+1),edge(j));
      }
      vfx.face(~0xffecad,[x+2,y,z+r*.4],[x+len*.75,y,z+.3],[x+3,y,z+r]);
    }
  } else if(action==='release'){
    pitchAngle=[-.055,.10,.07,.023][step];
    roll=[.08,.19,.12,.045][step];
  } else if(action==='warn'){
    pitchAngle=[.045,.09,.14,.18][step];
    roll=[.025,.065,.10,.13][step];
  } else {
    pitchAngle=[-.12,-.18,-.20,-.17][step];
    roll=-.10;
    for(const s of [-1,1]){
      const y=s*51,len=[14,19,22,17][step];
      vfx.face(~0xb0c8cd,[-5,y,3],[-10,y+s*1.15,3],[-10-len,y+s*.8,2],[-12,y,2]);
    }
  }
  const cp=Math.cos(pitchAngle),sp=Math.sin(pitchAngle),cr=Math.cos(roll),sr=Math.sin(roll);
  const pose=([x,y,z])=>{
    const lifted=x*sp+z*cp;
    return [x*cp-z*sp-kick,y*cr-lifted*sr,y*sr+lifted*cr];
  };
  function vertex(p) {
    const result=pose(p);
    if(p.normal){
      result.normal=pose(p.normal);
      result.normal[0]+=kick;
    }
    return result;
  }
  return [...model,...vfx.faces].map(([paint,a,b,c])=>[paint,vertex(a),vertex(b),vertex(c)]);
}

for(const key of ['beijingOne','beijingFive','f86','f84','b29','p61']){
  const jet=key==='f86'||key==='f84';
  const phases=key==='beijingOne'?5:jet?1:4;
  writeAtlas(key,Array.from({length:phases},(_,i)=>aircraft(key,i)));
  const actions=key==='p61'?['warn','dash']:jet?['gun']:['gun','release'];
  writeAtlas(key+'-attack',actions.flatMap(action=>Array.from({length:4},(_,i)=>actionPose(key,action,i))));
}
