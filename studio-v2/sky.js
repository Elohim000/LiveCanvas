import {tone,learning} from './data.js'
import * as T from 'three'
import {OrbitControls} from './vendor/OrbitControls.js'
const TAU=2*Math.PI,clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const cyan='#bebfff',gold='#ffcfaa',red='#ff716b'
const tint=n=>({passed:'#77ebbd',trying:'#ffca76',problem:red})[tone(n)]
// Cards and wires share a clock so each ghost owns one object per wave.
export function flightPlan(cards,wires,layout=false){
 const count=Math.min(3,Math.max(1,cards,wires)),rows=Math.ceil(cards/count),lines=Math.ceil(wires/count)
 const speed=Math.min(1,3.9/(rows*(layout?.86:.59)+lines*.46||1))
 const drag=Math.max(.34,(layout?.86:.59)*speed),draw=Math.max(.24,.46*speed)
 const join=rows*drag+lines*draw
 return {count,end:join+.48,join,frame(t){
   const phase=t>=join?'merge':t>=rows*drag?'wire':'card'
   const step=phase==='card'?t/drag:(t-rows*drag)/draw
   const wave=Math.floor(step),approach=clamp((step-wave)/.34,0,1)
   const progress=(kind,i)=>{
     if(kind!==phase)return phase==='merge'||kind==='card'?1:0
     const v=clamp((step-Math.floor(i/count)-.34)/.66,0,1)
     return v*v*(3-2*v)
   }
   return {phase,wave,approach,progress,merge:clamp((t-join)/.4,0,1),targets:[],count}
 }}
}
const point=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
function texture(radius,spike=false){
 const c=document.createElement('canvas');c.width=c.height=radius*2
 const g=c.getContext('2d');g.translate(radius,radius)
 const brush=g.createRadialGradient(0,0,0,0,0,radius)
 for(const [a,b] of [[0,1],[.03,.94],[.1,.6],[.28,.21],[.62,.047],[1,0]])brush.addColorStop(a,'rgba(255,255,255,'+b+')')
 g.fillStyle=brush;g.fillRect(-radius,-radius,radius*2,radius*2)
 if(spike){g.fillStyle='white';g.beginPath();g.arc(0,0,radius*.05,0,TAU);g.fill()}
 return new T.CanvasTexture(c)
}
// Independent spherical communities around six recentered octahedral poles.
// Each candidate is scored in true space and all three principal projections.
export function constellation(nodes,edges){
 const pts=[],groups=new Map(),heads=nodes.filter(n=>n.kind==='concept')
 const anchored=heads.length===6&&nodes.length>=18&&nodes.length<130
 const rotation=new T.Euler(.48,.68,.24,'YXZ')
 const poles=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]
 const members=new Map()
 if(anchored){
   for(const [i,n] of heads.entries()){
     const h=point(...poles[i]).applyEuler(rotation).multiplyScalar(137)
     groups.set(n.id,h);members.set(n.id,i)
     for(const e of edges)if(e.a===n.id&&!members.has(e.b))members.set(e.b,i)
   }
 }
 const count=nodes.length,scale=clamp(Math.pow(36/count,.3),.42,1.24)
 const spherical=(seed,j,r)=>{
    const ny=1-2*((seed*.418798+j*.754877666)%1),lon=TAU*((seed*.13723+j*.569840296)%1)
    const dx=Math.sqrt(1-ny*ny)
    return point(r*dx*Math.cos(lon),r*ny,r*dx*Math.sin(lon))
 }
 const place=new Map()
 const order=anchored?heads.concat(nodes.filter(n=>n.kind!=='concept')):nodes
 for(const [i,n] of order.entries()){
   const center=groups.get(heads[members.get(n.id)]?.id)
   let best=groups.get(n.id),bestScore=-Infinity
   if(!best){
     const limit=count<110?116:count<250?39:6
     for(let j=1;j<=limit;j++){
       const r=center?58+((j*.643+i*.117)%1)*58:235*Math.pow((i*.191+j*.67831)%1,.335)
       const v=spherical(i+1,j,r);if(center)v.add(center)
       if(v.length()>244&&j<limit)continue
       let score=100000
       for(const [,b] of pts){
         const dx=(b.x-v.x)**2,dy=(b.y-v.y)**2,dz=(b.z-v.z)**2
         const xyz=Math.sqrt(dx+dy+dz)
         const xy=Math.sqrt(dx+dy),xz=Math.sqrt(dx+dz),yz=Math.sqrt(dy+dz)
         const clearance=Math.min(1.7*xy,2.1*xz,1.9*yz,xyz)
         score=Math.min(score,clearance)
       }
       score-=Math.max(0,v.length()-221)*.84
       if(!center&&i===0)score-=Math.abs(r-135)
       if(center)score-=Math.abs(r-93)*.13
       if(score>bestScore){best=v;bestScore=score}
     }
   }
   pts.push([n.id,best]);place.set(n.id,best)
 }
 // Isotropic spread: equal RMS spread on X/Y/Z without flattening the star groups.
 const avg=pts.reduce((a,[,v])=>a.add(v),point()).multiplyScalar(1/count)
 const sigma=point()
 for(const [,v] of pts){v.sub(avg);sigma.add(point(v.x*v.x,v.y*v.y,v.z*v.z))}
 const radius=nodes.length>16?107:94
 const factors=point(...sigma.toArray().map(q=>clamp(radius/Math.sqrt(q/count),.78,1.3)))
 for(const [,v] of pts)v.multiply(factors)
 // Settle overlaps once, in world space: rotating the camera never shuffles data.
 if(count<=110){
   const eyeDist=count>16?735:690
   const views=[[0,.162],[-Math.PI/4,.162],[-Math.PI/2,.162],[Math.PI/2,.162],[-Math.PI/2,1.42],[Math.atan2(-.88,.48),Math.atan2(-.20,Math.hypot(.88,.48))]]
   const gap=33*Math.min(1.1,scale)
   for(let round=0;round<11;round++)for(const [az,el] of views){
      const eye=point(Math.cos(el)*Math.sin(az),Math.sin(el),Math.cos(el)*Math.cos(az))
      const right=point(Math.cos(az),0,-Math.sin(az)),up=eye.clone().cross(right)
      const proj=pts.map(([,v])=>{
        const k=eyeDist/(eyeDist-v.dot(eye))
        return {x:v.dot(right)*k,y:v.dot(up)*k,v,k}
      })
      for(let i=0;i<count;i++)for(let j=0;j<i;j++){
        const a=proj[i],b=proj[j],dx=a.x-b.x,dy=a.y-b.y,d2=dx*dx+dy*dy
        if(d2>=gap*gap)continue
        const d=Math.sqrt(d2)||.001,s=(gap-d)*.37/d
        a.v.addScaledVector(right,dx*s/a.k).addScaledVector(up,dy*s/a.k)
        b.v.addScaledVector(right,-dx*s/b.k).addScaledVector(up,-dy*s/b.k)
      }
   }
 }
 return nodes.map(n=>({n,pos:place.get(n.id)}))
}

export function cosmos(surface,fx,events){
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(50,1,1,6000)
 let renderer
 try{renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});surface.append(renderer.domElement)}
 catch{events.warn('WebGL 不可用，已降级为透视星图。')}
 const orbit=new OrbitControls(cam,surface);orbit.enableDamping=true;orbit.dampingFactor=.095;orbit.minDistance=90;orbit.maxDistance=1850;orbit.enablePan=true
 const g=fx.getContext('2d'),tex=texture(64),dot=texture(32,true)
 const rnd=(()=>{let seed=193;return()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)})()
 const rand=()=>rnd()-.5
 let W=0,H=0,ratio=1,places=[],screen=[],nodes=[],edges=[],selection=[],zoomBase=570,mode=true,moving=false,journey=null,shift=0,dirty=true
 let ghost={x:0,y:0,v:0,phase:0},trail=[],focus=null,drag=false,fly=null,pending=null
 // A star dome, a moving filament cloud and two different stellar depth fields.
 const mist=new T.Group(),rings=new T.Group(),tracks=[]
 scene.add(mist,rings)
 const noiseBytes=new Uint8Array(256*256*4)
 for(let i=0;i<noiseBytes.length;i++)noiseBytes[i]=rnd()*256
 const noise=new T.DataTexture(noiseBytes,256,256,T.RGBAFormat)
 noise.wrapS=noise.wrapT=T.RepeatWrapping;noise.magFilter=noise.minFilter=T.LinearFilter;noise.needsUpdate=true
 const dome=new T.Mesh(new T.SphereGeometry(4400,40,28),new T.ShaderMaterial({
   uniforms:{seed:{value:noise},tick:{value:0}},
   side:T.BackSide,depthWrite:false,depthTest:false,
   vertexShader:`varying vec3 ray;
    void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
   fragmentShader:`varying vec3 ray;uniform sampler2D seed;uniform float tick;
   float cloud(vec2 p){
     mat2 turn=mat2(1.62,-1.19,1.19,1.62);
     float f=0.;float a=.50;
     for(int i=0;i<7;i++){f+=a*texture2D(seed,p/256.).r;p=turn*p+vec2(7.8,2.5);a*=.50;}
     return f;
   }
   void main(){
     vec3 v=normalize(ray);
     vec2 p=vec2(dot(v,vec3(.92,.31,.02)),dot(v,vec3(-.328,.90,-.185)));
     float drift=tick*.002;
     vec2 field=p*vec2(4.2,7.)+vec2(8.14,24.73);
     float edge=cloud(field*.6+vec2(drift,-drift*.4));
     float knots=cloud(field*2.6+edge*1.85-vec2(drift*2.,0.));
     float ridges=cloud(field*6.2+vec2(knots,edge)*2.25+drift);
     float d=p.y+(edge-.51)*.41+(knots-.51)*.14;
     float strip=exp(-abs(d)*9.3), broad=exp(-abs(d)*3.2);
     float filaments=smoothstep(.36,.75,.40*edge+.34*knots+.26*ridges);
     float darkDust=smoothstep(.49,.69,ridges+.21*(knots-.43));
     vec3 cloudColor=mix(vec3(.068,.182,.227),vec3(.27,.18,.32),smoothstep(-.44,.47,p.x+.25*(knots-.5)));
     vec3 col=vec3(.009,.023,.038)+vec3(.017,.026,.034)*broad;
     col+=cloudColor*(.24+1.4*filaments)*strip*(.18+.96*edge)*(1.-.80*darkDust);
     col+=vec3(.12,.15,.205)*broad*pow(filaments,2.)*.51;
     col+=vec3(.33,.24,.14)*strip*pow(max(0.,knots-.39)*2.9,3.)*.55;
     col+=vec3(.028,.07,.105)*exp(-4.*abs(p.x+.15))*broad*.7;
     col+=.011*(texture2D(seed,gl_FragCoord.xy/256.).g-.5);
     gl_FragColor=vec4(col,1.);
   }`}))
 dome.renderOrder=-10;scene.add(dome)
 function dust(count,size,range,band,opacity){
   const pos=[],colors=[]
   for(let i=0;i<count;i++){
     const t=rnd()*TAU,r=range*(.48+rnd()*.52),z=rand()*2,a=Math.sqrt(1-z*z)
     let x=r*a*Math.cos(t),y=r*a*Math.sin(t),h=z*r
     if(band){
       const u=rand()*3.9
       x=r*Math.sin(u);h=-r*Math.cos(u);y=r*(.31*Math.sin(u)-.22*Math.cos(u)+Math.sin(4.7*u)*.041+rand()*rnd()*.52)
     }
     pos.push(x,y,h)
     const c=new T.Color(rnd()<.14?0xffdfb0:rnd()<.5?0xa4d8f5:0xf1f7ff).multiplyScalar(.20+rnd()*.82)
     colors.push(c.r,c.g,c.b)
   }
   const geom=new T.BufferGeometry()
   geom.setAttribute('position',new T.Float32BufferAttribute(pos,3));geom.setAttribute('color',new T.Float32BufferAttribute(colors,3))
   const mat=new T.PointsMaterial({map:size>2?dot:null,size,vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending,opacity})
   mist.add(new T.Points(geom,mat))
 }
 dust(18800,1.6,3800,false,.63);dust(7200,32,3300,false,.91);dust(6400,15,2300,true,.70);dust(2600,6,990,false,.46)
 const planeSpecs=[[367,298,.038,.16,.20],[296,220,.14,-.35,-.02],[258,247,.29,.17,.13],[204,193,.43,-.75,-.56],[211,191,-.29,.46,.88],[223,163,1.08,.24,.36],[150,151,.88,-.46,-.24]]
 for(const [i,[rx,rz,pitch,yaw,roll]] of planeSpecs.entries()){
   const rot=new T.Euler(pitch,yaw,roll)
   const at=u=>point(Math.cos(u)*rx,0,Math.sin(u)*rz).applyEuler(rot)
   const pts=Array.from({length:257},(_,j)=>at(j*TAU/256))
   const line=new T.Line(new T.BufferGeometry().setFromPoints(pts),new T.LineDashedMaterial({color:0x9acbe8,transparent:true,opacity:i===0?.48:i<3?.32:.18,dashSize:i===1?2:1000,gapSize:i===1?2:.1,depthWrite:false}))
   line.computeLineDistances();rings.add(line)
   for(let k=0;k<(i<3?4:2);k++)tracks.push({at,phase:rnd()*TAU,rate:(.024+rnd()*.049)*(i%2?-1:1),tint:rnd()>.72?gold:cyan,loud:i===0&&k===1})
 }
 function atmosphere(t){
   dome.position.copy(cam.position);dome.material.uniforms.tick.value=t
   mist.rotation.y=.004*Math.sin(.24*t);mist.position.x=5*Math.cos(.16*t)
   renderer?.render(scene,cam)
 }
 function orbitalLights(t){
   for(const s of tracks){
     const b=s.phase+t*s.rate,now=s.at(b).project(cam)
     if(now.z>1||now.z<0)continue
     const x=W*(now.x+1)/2,y=H*(1-now.y)/2
     const z=s.loud?3.2:1.1
     halo(x,y,z*5,s.tint,.75);g.fillStyle=s.loud?'#fff4c9':'#cef7ff';g.beginPath();g.arc(x,y,z,0,TAU);g.fill()
     const prev=s.at(b-s.rate*.58).project(cam),u=W*(prev.x+1)/2,v=H*(1-prev.y)/2
     const grad=g.createLinearGradient(u,v,x,y);grad.addColorStop(0,s.tint+'00');grad.addColorStop(1,s.tint+'b8')
     g.strokeStyle=grad;g.lineWidth=.92;g.beginPath();g.moveTo(u,v);g.lineTo(x,y);g.stroke()
   }
 }

 function resize(){
   W=innerWidth;H=innerHeight;ratio=Math.min(1.75,devicePixelRatio);cam.aspect=W/H;cam.updateProjectionMatrix()
   renderer?.setPixelRatio(ratio);renderer?.setSize(W,H)
   fx.width=W*ratio;fx.height=H*ratio;g.setTransform(ratio,0,0,ratio,0,0)
   if(!ghost.x){ghost.x=W*.5;ghost.y=H*.39}
   dirty=true
 }
 resize();window.addEventListener('resize',resize)
 const camera=()=>({pos:cam.position.toArray(),target:orbit.target.toArray()})
 function restore(p){
   endTour();fly=null
   if(p){cam.position.fromArray(p.pos);orbit.target.fromArray(p.target)}
   else{orbit.target.set(0,0,0);cam.position.set(-.88,-.20,.48).setLength(zoomBase)}
   orbit.update();dirty=true
 }
 let geometryKey=""
 function set(data,sel){
   mode=data.view==='sky';nodes=data.nodes;edges=data.edges;selection=sel
   rings.visible=!!nodes.length;zoomBase=(nodes.length>16?735:nodes.length>=8?690:568)*Math.max(1,1.42*H/W)
   const key=nodes.map(n=>n.id).join('|')+':'+edges.map(e=>e.id).join('|')
   if(nodes.length>=8){
     if(geometryKey!==key)places=constellation(nodes,edges)
     else for(const [i,p] of places.entries())p.n=nodes[i]
     geometryKey=key;dirty=true;return
   }
   geometryKey=key
   places=nodes.map((n,i)=>{
     const b=2.399963*i+.25,dist=nodes.length===1?0:Math.sqrt(.055+.93*(i+1)/nodes.length)*(nodes.length>14?263:221)
     if(nodes.length===7&&nodes.some(q=>q.kind==='finding')){
       const pts=[[-160,68,33],[-173,-56,-57],[72,113,-62],[-27,33,-100],[109,8,27],[60,-99,-45],[-18,-42,94]]
       return {n,pos:point(...pts[i])}
     }
     return {n,pos:point(Math.cos(b)*dist,Math.sin(b)*dist*.74,Math.sin(i*3.9+.45)*118)}
   });dirty=true
 }
 function project(){
   cam.updateMatrixWorld()
   screen=places.map(({pos,n})=>{
     const p=pos.clone().project(cam)
     return {n,pos,x:(p.x+1)*W/2,y:(1-p.y)*H/2,z:p.z,m:clamp(560/pos.distanceTo(cam.position),.46,2.3)}
   }).filter(p=>p.z<=1&&p.z>=-1)
 }
 const get=id=>screen.find(p=>p.n.id===id)
 const nearest=(x,y)=>screen.filter(p=>Math.hypot(p.x-x,p.y-y)<Math.max(18,16*p.m)).sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y))[0]
 function to(id,close=true,duration=750){
   const p=places.find(z=>z.n.id===id);if(!p)return;actionId=''
   const dest=p.pos.clone().multiplyScalar(close?.97:.49)
   const vec=cam.position.clone().sub(orbit.target).normalize().multiplyScalar(close?302:457)
   fly={from:cam.position.clone(),start:orbit.target.clone(),at:performance.now(),dest,end:dest.clone().add(vec),duration}
 }
 function endTour(){skip();journey=null;pending=null;fly=null;events.tour(false)}
 orbit.addEventListener('start',()=>{if(journey){pending=journey;journey=null;events.tour('paused')}fly=null;moving=true})
 orbit.addEventListener('change',()=>{dirty=true})
 orbit.addEventListener('end',()=>{moving=false;events.update()})
 function tour(){
   skip()
   if(pending){journey=pending;pending=null;journey.next=0}
   else{
     const ordered=places.filter(p=>!p.n.disputed).sort((a,b)=>Number(!!a.n.problem)-Number(!!b.n.problem))
     journey={items:ordered.slice(-10),index:0,next:0}
   }
   events.tour(true)
 }
 function halo(x,y,r,c,a){
   const brush=g.createRadialGradient(x,y,0,x,y,r);brush.addColorStop(0,c);brush.addColorStop(.24,c+'60');brush.addColorStop(1,c+'00')
   g.globalAlpha=a;g.fillStyle=brush;g.fillRect(x-r,y-r,2*r,2*r);g.globalAlpha=1
 }
 function star(p,c,size,t,lit){
   const {x,y}=p
   const r=clamp(size*.67,3.6,12)*(1+.035*Math.sin(t*2+p.pos.x))
   const alpha=g.globalAlpha
   g.save();g.translate(x,y)
   g.globalCompositeOperation='lighter'
   halo(0,0,7*r,c,alpha*(lit?.63:.42))
   halo(0,0,3.4*r,c,alpha*.76)
   g.globalAlpha=alpha
   for(const [radius,a] of [[1.95,'80'],[3.55,'24']]){
     g.strokeStyle=c+a;g.lineWidth=radius<2?1:.7
     g.beginPath();g.arc(0,0,r*radius,0,TAU);g.stroke()
   }
   g.globalCompositeOperation='source-over'
   const fill=g.createRadialGradient(-r*.25,-r*.32,0,0,0,r)
   fill.addColorStop(0,'#ffffff');fill.addColorStop(.58,'#fffefa');fill.addColorStop(.89,c);fill.addColorStop(1,'#ffffff')
   g.fillStyle=fill;g.beginPath();g.arc(0,0,r,0,TAU);g.fill()
   if(lit){
     g.strokeStyle=c;g.lineWidth=1.2
     for(let i=0;i<3;i++){const a=t*.54+TAU*i/3;g.beginPath();g.arc(0,0,r*2.55,a,a+1.21);g.stroke()}
   }
   g.restore()
 }
 let arrival=null
 function arrive(batch,links,start){
   const ids=batch.map(n=>n.id),arcs=links.map(e=>e.id)
   arrival={ids,arcs,start,at:performance.now()/1000,plan:flightPlan(ids.length,arcs.length)}
   dirty=true
 }
 function skip(){arrival=null;crew=null;dirty=true}
 function carry(t){
   if(!arrival)return
   project()
   const {ids,start,at,plan}=arrival
   const elapsed=Math.max(0,t-at)
   if(elapsed>=plan.end){skip();return}
   const frame=arrival.frame=plan.frame(elapsed)
   for(const [i,id] of ids.entries()){
     const p=get(id);if(!p)continue
     const k=frame.progress('card',i)
     p.x=mix(start.x,p.x,k);p.y=mix(start.y,p.y,k)-44*Math.sin(k*Math.PI)
     if(frame.phase==='card'&&Math.floor(i/frame.count)===frame.wave)frame.targets[i%frame.count]={x:p.x+16,y:p.y-19}
   }
 }
 function connectStars(active,t,step){
   const selectedStar=get(active)
   const marker=new Map(screen.map(p=>[p.n.id,p]))
   for(const [i,e] of edges.entries()){
     const a=marker.get(e.a),b=marker.get(e.b);if(!a||!b)continue
     const rank=arrival?.arcs.indexOf(e.id)??-1
     const lane=step?.edges.findIndex(link=>link.id===e.id)??-1
     const tracing=lane>=0
     const portion=tracing?step.progress:rank<0?1:arrival.frame.progress('wire',rank)
     if(!portion){
       if(tracing)step.frameData.targets[lane]=a
       if(arrival?.frame.phase==='wire'&&Math.floor(rank/arrival.frame.count)===arrival.frame.wave)arrival.frame.targets[rank%arrival.frame.count]=a
       continue
     }
     const lit=portion<1||active===e.a||active===e.b,alert=tint(b.n)&&lit
     const c=alert?tint(b.n):cyan
     const bend=i%2?.065:-.065
     const mx=(a.x+b.x)*.5+(b.y-a.y)*bend,my=(a.y+b.y)*.5-(b.x-a.x)*bend
     g.strokeStyle=c+(lit?'cf':selectedStar?'2f':'57');g.lineWidth=lit?1.35:.82
     g.beginPath();g.moveTo(a.x,a.y);g.quadraticCurveTo(a.x+(mx-a.x)*portion,a.y+(my-a.y)*portion,pos(portion).x,pos(portion).y)
     if(tracing)step.frameData.targets[lane]=pos(portion)
     if(rank>=0&&portion<1)arrival.frame.targets[rank%arrival.frame.count]=pos(portion)
     if(lit){g.shadowBlur=9;g.shadowColor=c}g.stroke();g.shadowBlur=0
     const speed=lit?.62:.16,phase=portion<1?portion:(t*speed+.314*i)%1
     function pos(q){const k=1-q;return {x:k*k*a.x+2*k*q*mx+q*q*b.x,y:k*k*a.y+2*k*q*my+q*q*b.y}}
     const r=pos(phase),o=pos(Math.max(0,phase-(lit?.098:.04)))
     const grad=g.createLinearGradient(o.x,o.y,r.x,r.y);grad.addColorStop(0,c+'00');grad.addColorStop(1,c)
     g.strokeStyle=grad;g.lineWidth=lit?2.6:1.65;g.beginPath();g.moveTo(o.x,o.y);g.lineTo(r.x,r.y);g.stroke()
     halo(r.x,r.y,lit?10:4,c,.82)
   }
 }
 function drawMap(t){
   const step=events.pen()?.agent?events.pen():null
   const active=step?.ids[0]||(journey||fly||get(selection[0])?.n.problem?selection[0]:focus||selection[0]),hot=get(active)
   if(step)for(const [i,id] of step.ids.entries()){
     const star=get(id)
     if(!star)continue
     if(step.tool==='create_concept'){
       const source=get(star.n.refs[0])
       if(source){
         star.x=mix(source.x,star.x,step.progress)
         star.y=mix(source.y,star.y,step.progress)-48*Math.sin(Math.PI*step.progress)
       }
     }
     step.frameData.targets[i]={x:star.x+18,y:star.y-21}
   }
   orbitalLights(t);connectStars(active,t,step)
   const labels=[],order=screen.slice().sort((a,b)=>Number(b.n.id===active)-Number(a.n.id===active)||Number(!!b.n.problem)-Number(!!a.n.problem)||Number(b.n.kind==='concept')-Number(a.n.kind==='concept')||a.z-b.z)
   for(const p of order){
     p.box=null
     const {x,y,n,m}=p,lit=selection.includes(n.id)||focus===n.id||step?.ids.includes(n.id)
     if(x<0||x>W||y<0||y>H)continue
     const c=n.disputed?'#839095':tint(n)||(n.kind==='concept'?gold:cyan)
     const distance=p.pos.distanceTo(cam.position),strength=clamp((zoomBase-distance)/330+.72,.32,1)
     if(nodes.length>=8&&!lit)g.globalAlpha=.44+.56*strength
     star(p,c,(lit&&n.id===active?13:c===gold?10.8:8.9)*(nodes.length>=8?Math.sqrt(m)*(.82+.32*strength):Math.sqrt(m)),t,lit);g.globalAlpha=1
     if(tone(n)&&!lit){
       const a=t*1.2
       g.beginPath();g.strokeStyle=c;g.lineWidth=1.3;g.arc(x,y,17*m,a,a+4.88);g.stroke();halo(x,y,28*m,c,.3)
     }
     if(nodes.length>8&&labels.length>=Math.max(4,Math.floor(8*m))&&n.id!==active&&!n.problem)continue
     const name=n.kind==='finding'&&learning(n)||(n.title.length>17?n.title.slice(0,16)+'…':n.title)
     g.font=(n.id===active?'600 16':nodes.length>14?'12':'14')+'px "Microsoft Yahei",sans-serif';const w=g.measureText(name).width+16,h=26
     const candidates=[[x+19,y-13],[x-w-19,y-13],[x-w*.5,y+19],[x-w*.5,y-49]]
     if(n.id===active&&n.problem&&!n.disputed)candidates.unshift([x-w*.5,y+Math.max(86,m*49)])
     let candidate=candidates.find(([a,b])=>a>=9&&a+w<W-9&&b>72&&b<H-86&&
       !labels.some(l=>a<l.x+l.w+6&&a+w+6>l.x&&b<l.y+h+5&&b+h+5>l.y)&&
       !screen.some(q=>q!==p&&q.x>a-15&&q.x<a+w+15&&q.y>b-13&&q.y<b+h+13))
     if(!candidate&&n.id===active)candidate=candidates[0]
     if(!candidate)continue
     const [a,b]=candidate
     labels.push({x:a,y:b,w});p.box={x:a,y:b,w,h}
     g.shadowColor='#020509';g.shadowBlur=6
     if(lit){g.fillStyle='#071523aa';g.beginPath();g.roundRect(a,b,w,h,6);g.fill()}else{g.strokeStyle='#07111d';g.lineWidth=3.7;g.strokeText(name,a+8,b+18)}
     g.fillStyle=tint(n)||(lit?'white':'#d1e3ef');g.fillText(name,a+8,b+18);g.shadowBlur=0
   }
   const f=(!journey&&!fly&&performance.now()<inspectUntil&&get(inspecting))||hot||screen.filter(q=>q.x>70&&q.x<W-70&&q.y>145&&q.y<H-80).sort((a,b)=>a.x+a.y-b.x-b.y)[0]
   if(step)swarm(step.key,step.frameData,t)
   else if(arrival)swarm(arrival,arrival.frame,t);else motion(f,t)
 }
 // The head follows a cubic flight curve. The tapered trail carries both jets.
 let inspecting='',inspectUntil=0
 let route=null,ink=null,lastFrame=0,lastSky=-1,flame=0,angle=0,pausedAt=0,starting=performance.now()
 let actionId='',speed=0,uiTime=0,wasEmpty=false
 const mix=(a,b,k)=>a+(b-a)*k
 function curve(a,b,r,side=1){
   const dx=b.x-a.x,dy=b.y-a.y,dist=Math.max(1,Math.hypot(dx,dy)),rise=Math.min(H*.27,dist*.41)*side
   const arc=Math.sin(Math.PI*r)*rise
   return {x:mix(a.x,b.x,r)-dy/dist*arc,y:mix(a.y,b.y,r)+dx/dist*arc}
 }
 function ribbon(t){
   const history=trail.filter(q=>t-q.t<.64)
   trail=history
   if(history.length<2)return
   for(const [sz,opacity] of [[24,.07],[11,.21],[4,.78],[1.4,.9]]){
     for(let i=1;i<history.length;i++){
       const a=history[i-1],b=history[i],u=clamp(1-(t-a.t)/.64,0,1)
       if(Math.hypot(b.x-a.x,b.y-a.y)>135)continue
       g.globalAlpha=opacity*u*u;g.beginPath();g.moveTo(a.x,a.y);g.lineTo(b.x,b.y)
       g.lineWidth=Math.max(.35,sz*u);g.lineCap='round';g.strokeStyle=sz<2?'#edffff':b.c;g.stroke()
     }
   }
   g.globalAlpha=1
 }
 const sparks=[]
 function dustTrail(t,dt){
   for(let i=sparks.length-1;i>=0;i--){
     const q=sparks[i],u=1-(t-q.t)/q.ttl
     if(u<=0){sparks.splice(i,1);continue}
     q.x+=q.vx*dt;q.y+=q.vy*dt;q.vx*=.982;q.vy*=.982
     g.globalAlpha=Math.min(1,u*1.7)*(.66+.32*Math.sin(14*t+i))
     g.fillStyle=q.color;g.beginPath();g.arc(q.x,q.y,Math.max(.18,u*q.r),0,TAU);g.fill()
     if(i%6===0){g.globalAlpha=1;halo(q.x,q.y,6*u,q.color,u*.62)}
   }
   g.globalAlpha=1
 }
 function spirit(x,y,t,color,scale=1,exact=false){
   const dt=clamp(t-lastFrame,.004,.052);lastFrame=t
   const last={x:ghost.x,y:ghost.y}
   const next=exact?1:1-Math.exp(-dt*8)
   ghost.x=mix(last.x,x,next);ghost.y=mix(last.y,y,next)
   const dx=ghost.x-last.x,dy=ghost.y-last.y,v=Math.hypot(dx,dy)
   const raw=clamp(v/dt/440,0,1)
   flame=mix(flame,raw,Math.min(1,dt*10))
   const desired=v>.1?Math.atan2(dy,dx)+Math.PI/2:angle
   angle+=Math.atan2(Math.sin(desired-angle),Math.cos(desired-angle))*Math.min(1,dt*19)
   const a=angle*clamp(flame*3,0,1)
   if(v>.45&&v<180){
     trail.push({x:ghost.x,y:ghost.y,t,c:color})
     for(let i=0;i<Math.min(18,1+v*.32);i++){
       const life=.31+rnd()*.78
       sparks.push({x:mix(last.x,ghost.x,rnd())+rand()*13,y:mix(last.y,ghost.y,rnd())+rand()*13,vx:rand()*85-dx/dt*.05,vy:rand()*85-dy/dt*.05,t,ttl:life,r:.8+rnd()*2.4,color:color===red?rnd()>.4?'#ff695d':'#ffbeb4':rnd()>.52?'#ffe3c7':'#c5caff'})
     }
   }
   ribbon(t);dustTrail(t,dt)
   cloak(ghost.x,ghost.y,t,color,scale,flame,angle,exact)
 }
 let crew=null
 function swarm(key,frame,t){
   const {targets,count,phase,wave,approach,merge}=frame
   if(crew?.key!==key){
     const start={x:ghost.x,y:ghost.y}
     crew={key,agents:Array.from({length:count},()=>({...start,tail:[]}))}
     trail=[]
   }
   const agents=crew.agents,stage=phase+wave
   while(agents.length<count)agents.push({x:agents[0].x,y:agents[0].y,tail:[]})
   actionId=''
   if(stage!==crew.stage){
     crew.stage=stage
     agents.forEach(q=>q.from={x:q.x,y:q.y})
   }
   const home={x:W*.5,y:H*.41}
   const k=phase==='merge'?merge:approach
   const u=k*k*(3-2*k)
   for(const [i,q] of agents.entries()){
     if(merge>=1&&i)continue
     const dest=phase==='merge'?home:targets[i]||targets[0]||home
     let pos=curve(q.from,dest,u,i%2?-.54:.54)
     if(q.switchFrom){
       const progress=clamp((t-q.switchFrom.at)/.22,0,1)
       pos=curve(q.switchFrom,pos,progress,.32)
       if(progress>=1)q.switchFrom=null
     }
     if(i>=count&&phase!=='merge'&&u>=1)continue
     const c=dest.c||[cyan,'#94edff','#ffdaba'][i]
     const dx=pos.x-q.x,dy=pos.y-q.y,v=Math.hypot(dx,dy)
     q.x=pos.x;q.y=pos.y
     q.tail.push({...pos,t});q.tail=q.tail.filter(p=>t-p.t<.28)
     g.save();g.lineCap='round';g.strokeStyle=c;g.shadowColor=c;g.shadowBlur=9
     for(let j=1;j<q.tail.length;j++){
       const a=q.tail[j-1],b=q.tail[j],r=j/q.tail.length
       g.globalAlpha=r*.84;g.lineWidth=.6+4*r;g.beginPath();g.moveTo(a.x,a.y);g.lineTo(b.x,b.y);g.stroke()
     }
     g.restore()
     cloak(q.x,q.y,t+i*.32,c,.96+merge*.28,clamp(v/22,0,.78),Math.atan2(dy,dx)+Math.PI/2,true)
     if(!i){ghost.x=q.x;ghost.y=q.y;lastFrame=t}
   }
   if(merge>=1||phase!=='merge'&&u>=1)agents.length=merge>=1?1:count
   if(merge>=1)halo(home.x,home.y,64,cyan,.45)
 }
 function cloak(x,y,t,color,scale,flame,angle,exact){
   g.save()
   g.translate(x,y+(exact?0:Math.sin(t*2.3)*4));g.scale(scale,scale)
   const lean=Math.atan2(Math.sin(angle),Math.cos(angle))*clamp(flame*1.9,0,1)
   g.rotate(lean+.08*Math.sin(t*2.3)*(1-flame))
   // One unbroken cloak. The cloth gathers into a single wake during flight.
   const f=flame, drift=Math.sin(t*3.35),wave=Math.sin(t*4.2+.7)
   const hue=color===red?'#ff8596':color===gold||color==='#ffdaba'?'#f5b790':color==='#94edff'?'#54cee9':'#928ee1'
   const eye=color===red?'#653247':'#292e50'
   halo(0,-1,54,hue,.26);halo(0,4,30,color,.30)
   g.scale(1-.23*f,1+.07*f)
   const head=-18-2*f,shoulder=15-.5*f
   const tip=18+f*21,swish=2.2*drift+3.5*f*wave
   const body=new Path2D()
   body.moveTo(0,head)
   body.bezierCurveTo(10,head,shoulder,-11,shoulder,-1)
   body.bezierCurveTo(shoulder,6,15.6-f*4,10,15.3-5.9*f+drift*.6,13+f*8)
   body.bezierCurveTo(14.1-7*f,20+f*6,10-5*f,13.5+f*10,6.5-2.8*f,14.1+f*12)
   body.bezierCurveTo(3+swish,14.4+f*17,3.5+swish,tip+wave*.85,swish,tip+wave*.85)
   body.bezierCurveTo(-3.7+swish,tip+wave*.85,-4+swish,13+f*16,-7.3+3.4*f,13.1+f*12)
   body.bezierCurveTo(-10+6*f,13+f*8,-15+5*f,19+f*4,-15.8+6*f,13+f*7)
   body.bezierCurveTo(-16.6+5*f,8,-shoulder,7,-shoulder,-1)
   body.bezierCurveTo(-shoulder,-11,-10,head,0,head);body.closePath()
   const shell=g.createLinearGradient(0,head,0,tip)
   shell.addColorStop(0,'#fafaff');shell.addColorStop(.21,'#dce8ff');shell.addColorStop(.48,color===red?'#ffbec9':'#c0c9f2')
   shell.addColorStop(.78,hue+'ca');shell.addColorStop(1,'#d4f6ffda')
   g.shadowColor=hue;g.shadowBlur=11;g.fillStyle=shell;g.fill(body)
   g.shadowBlur=0;g.lineWidth=1.1;g.strokeStyle='#eeffffd7';g.stroke(body)
   g.save();g.clip(body)
   const sheen=g.createRadialGradient(-4,-10,2,-3,-3,21)
   sheen.addColorStop(0,'#ffffff90');sheen.addColorStop(.55,'#ffffff00');sheen.addColorStop(.8,'#b7ebff66');sheen.addColorStop(1,'#ffffff95')
   g.fillStyle=sheen;g.fillRect(-20,-23,40,63)
   g.fillStyle='#ffffffd3';g.beginPath();g.ellipse(-6,head+4.5,3.7,1.05,-.49,0,TAU);g.fill()
   g.restore()
   const blink=clamp((1.002-Math.sin(t*1.48))*44,.10,1)
   for(const i of [-1,1]){
     g.save();g.translate(i*5.15+Math.sin(t*1.64)*.95,-2.4-f*3.1);g.scale(1,blink)
     g.fillStyle=eye;g.beginPath();g.ellipse(0,0,2.2,3.83,0,0,TAU);g.fill()
     g.fillStyle='#edffff';g.beginPath();g.arc(-.34,-1.53,.69,0,TAU);g.fill();g.restore()
   }
   if(f<.55){
     g.strokeStyle=eye;g.globalAlpha=.72*(1-f/.55);g.lineWidth=.95;g.lineCap='round'
     g.beginPath();g.moveTo(-1.68,2.8);g.quadraticCurveTo(0,4.7,1.68,2.8);g.stroke()
     g.fillStyle='#f3fbff';g.globalAlpha=.59*(1-f/.55)
     for(const i of [-1,1]){g.beginPath();g.ellipse(i*9,2.4,2.2,.85,0,0,TAU);g.fill()}
   }
   g.restore()
 }

 function sketch(p,t,begin,radius){
   const u=clamp((t-begin)/1.45,0,1),dist=radius||clamp(55*p.m,66,124)
   const start=-.9,final=start+TAU*1.13*(u*u*(3-2*u))
   const pt=a=>({x:p.x+dist*Math.cos(a)+1.8*Math.sin(a*8),y:p.y+dist*.59*Math.sin(a)-.22*dist*Math.cos(a)+1.4*Math.sin(a*5)})
   if(u>0)for(const [w,opacity,shift] of [[16,.11,0],[7,.28,0],[2.7,.94,0],[1.2,.67,-4]]){
     g.strokeStyle=w<2?'#ffd3c7':red;g.lineWidth=w;g.globalAlpha=opacity;g.beginPath()
     for(let i=0;i<=105;i++){
       const q=pt(mix(start,final,i/105));g.lineTo(q.x+shift*Math.sin(i*.05),q.y+shift)
     }
     g.stroke()
   }
   g.globalAlpha=1;return pt(final)
 }
 function motion(f,t,empty=false){
   if(empty){
     if(!wasEmpty){starting=t;ghost.x=W*.31;ghost.y=H*.53;trail=[];wasEmpty=true}
     const u=clamp((t-starting)/1.35,0,1),ease=1-Math.pow(1-u,3)
     const x=W*.5-(1-ease)*W*.20+6*Math.sin(t*.83)
     const y=H*.383+(1-ease)*H*.16-Math.sin(ease*Math.PI)*H*.14
     spirit(x,y,t,cyan,Math.min(2.2,H/335),u<1);return
   }
   wasEmpty=false
   if(!f){spirit(W*.4,H*.45,t,cyan);return}
   if(actionId!==f.n.id){
     const side=f.x<ghost.x?1:-1
     route={s:{x:ghost.x,y:ghost.y},at:t,side,duration:journey?1.15:.88}
     actionId=f.n.id;ink=null
   }
   const alarm=tone(f.n)==='problem'
   const radius=clamp(55*f.m,66,124)
   const end=alarm?{x:f.x+radius*.62,y:f.y-radius*.60}:{x:clamp(f.x-58,50,W-40),y:clamp(f.y-54,98,H-80)}
   const u=route?clamp((t-route.at)/route.duration,0,1):1
   if(u<1){
     const a=curve(route.s,end,u*u*(3-2*u),route.side)
     spirit(a.x,a.y,t,alarm&&u>.72?red:cyan,1.35,true);return
   }
   if(alarm&&!ink)ink={at:t}
   if(alarm&&ink){
     const r=sketch(f,t,ink.at)
     if(t-ink.at<1.56){spirit(r.x,r.y,t,red,1.16,true);return}
     const pos={x:clamp(f.x+radius*.94+24,40,W-65),y:clamp(f.y-44,96,H-94)}
     spirit(pos.x,pos.y,t,red,1.24);return
   }
   spirit(end.x+7*Math.cos(t*1.13),end.y+4*Math.sin(t*1.4),t,cyan,1.2)
 }

 function frame(ms){
   requestAnimationFrame(frame)
   if(document.hidden)return
   const t=ms/1000;shift=t
   g.clearRect(0,0,W,H)
   if(!mode){const target=events.pen();if(target?.frameData)swarm(target.key||target,target.frameData,t);else if(target)spirit(target.x,target.y,t,target.c||cyan,target.scale||1.04,!target.waiting);else{ribbon(t);dustTrail(t,Math.min(.03,t-lastFrame));lastFrame=t}return}
   if(journey&&ms>=journey.next){
     if(journey.index>=journey.items.length){endTour();events.update();events.finish()}
     else{
       const {n}=journey.items[journey.index++];journey.next=ms+(n.problem?3700:1450);to(n.id,!!n.problem,770);events.step(n)
     }
   }
   if(fly){
     const r=clamp((ms-fly.at)/fly.duration,0,1),u=r*r*(3-2*r)
     cam.position.lerpVectors(fly.from,fly.end,u);orbit.target.lerpVectors(fly.start,fly.dest,u)
     if(r===1){fly=null;events.update()}
   }
   orbit.update()
   if(dirty||ms-lastSky>60){
     atmosphere(t);lastSky=ms
     if(dirty){project();dirty=false;events.scale(zoomBase/cam.position.distanceTo(orbit.target))}
   }
   if(!nodes.length){motion(null,t,true);return}
   if(events.pen()?.agent)project()
   carry(t);drawMap(t)
 }

 function hit(x,y){return nearest(x,y)||screen.find(p=>p.box&&x>p.box.x&&x<p.box.x+p.box.w&&y>p.box.y&&y<p.box.y+p.box.h)}
 surface.onpointermove=e=>{focus=moving?null:hit(e.clientX,e.clientY)?.n.id;surface.style.cursor=focus?'pointer':orbit.enabled?'grab':'crosshair'}
 surface.onpointerleave=()=>focus=null
 requestAnimationFrame(frame)
 function transition(){
   for(const q of crew?.agents||[])q.switchFrom={x:q.x,y:q.y,at:performance.now()/1000}
 }
 return {transition,position:()=>ghost,inspect(id){inspecting=id;inspectUntil=performance.now()+1240},arrive,skip,restore,camera,set,hit,tour,endTour,to,orbit,screen:()=>screen,zoom(f){cam.position.sub(orbit.target).multiplyScalar(1/f).add(orbit.target);orbit.update();events.update()}}
}
