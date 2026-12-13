import * as T from 'three';
function shape(w,h,r){
 const s=new T.Shape(),x=-w/2,y=-h/2;
 s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);
 s.lineTo(x+w,y+h-r);s.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
 s.lineTo(x+r,y+h);s.quadraticCurveTo(x,y+h,x,y+h-r);
 s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);return s;
}
export function mountWallet(host,canDraw){
 const canvas=document.createElement('canvas');
 const gl=canvas.getContext('webgl2',{antialias:true,alpha:true,powerPreference:'low-power',preserveDrawingBuffer:false});
 if(!gl)return mountVectorWallet(host,canDraw);
 canvas.setAttribute('aria-hidden','true');
 const web=new T.WebGLRenderer({canvas,context:gl,alpha:true,antialias:true,powerPreference:'low-power'});
 web.setClearColor(0,0);web.setPixelRatio(Math.min(1.65,devicePixelRatio||1));
 web.toneMapping=T.ACESFilmicToneMapping;web.toneMappingExposure=1.18;
 const scene=new T.Scene(),root=new T.Group();scene.add(root);
 const cam=new T.OrthographicCamera(-2,2,1.65,-1.65,.1,25);cam.position.set(0,0,6);cam.lookAt(0,0,0);
 scene.add(new T.HemisphereLight(0xc7fff0,0x0f3c31,2.4));
 const l=new T.DirectionalLight(0xd3fff7,2.5);l.position.set(-2.5,4,3);scene.add(l);
 const r=new T.DirectionalLight(0x68e0b4,2);r.position.set(3,0,2);scene.add(r);
 const m=(c,rough=.36,metal=.32)=>new T.MeshPhysicalMaterial({color:c,roughness:rough,metalness:metal,clearcoat:.8,clearcoatRoughness:.32});
 const groove=m(0x79e3bd,.42,.12),silver=m(0xbae6db,.32,.45),strips=[];
 for(let i=0;i<3;i++){
   const group=new T.Group(),front=m([0x236c63,0x45a38b,0x64dbac][i],.27+i*.08,.34);
   const rim=m([0x508f9d,0x64d1ad,0xaaffd9][i],.28,.44);
   const plate=new T.ExtrudeGeometry(shape(2.77,1.7,.22),{depth:.12,bevelEnabled:true,bevelSize:.055,bevelThickness:.045,bevelSegments:2,steps:1,curveSegments:8});
   const body=new T.Mesh(plate,[front,rim]);group.add(body);
   if(i===2){
     const chip=new T.Mesh(new T.ExtrudeGeometry(shape(.47,.33,.067),{depth:.018,bevelEnabled:false,curveSegments:5,steps:1}),silver);
     chip.position.set(-.88,.25,.134);group.add(chip);
     for(let j=0;j<2;j++){
       const bar=new T.Mesh(new T.BoxGeometry(.64-j*.16,.022,.014),groove);
       bar.position.set(-.78+j*.05,-.26-j*.14,.147);group.add(bar);
     }
     for(let j=0;j<2;j++){
       const jewel=new T.Mesh(new T.TorusGeometry(.13,.015,5,19),silver);
       jewel.position.set(.78+j*.17,-.37,.15);group.add(jewel);
     }
   }
   group.position.set(.06+i*.06,.43-i*.41,(i-1)*.23);
   group.rotation.z=-.19+i*.03;
   strips.push(group);root.add(group);
 }
 root.rotation.set(-.17,-.35,-.08);root.position.x=.12;
 const ring=new T.Mesh(new T.TorusGeometry(1.48,.012,5,56),new T.MeshBasicMaterial({color:0x87e0bd,transparent:true,opacity:.28}));
 ring.position.z=-.62;ring.scale.y=.87;ring.rotation.z=.2;scene.add(ring);
 for(const [x,y,z,size] of [[1.37,.95,.18,.045],[-1.26,-.95,-.3,.034],[1.48,-.54,.38,.027],[-1.43,.66,.4,.027]]){
   const glint=new T.Mesh(new T.OctahedronGeometry(size),new T.MeshBasicMaterial({color:0xb7ffdf,transparent:true,opacity:.72}));
   glint.position.set(x,y,z);scene.add(glint);
 }
 let dead=false,paused=false,raf=0,frame=0;
 const ease=x=>1-Math.pow(1-x,3);let start=performance.now(),intro=true;
 function draw(ts){
   raf=0;
   if(dead||paused||!canDraw())return;
   const u=frame=ease(Math.min(1,(ts-start)/950));
   root.rotation.y=-.35-(1-u)*.39;
   root.rotation.x=-.17+(1-u)*.13;
   root.position.y=-(1-u)*.22;
   for(let i=0;i<3;i++)strips[i].position.y=.43-i*.41-(1-u)*i*.12;
   web.render(scene,cam);
   if(u<1&&intro)raf=requestAnimationFrame(draw);else intro=false;
 }
 function fit(){
   const {width,height}=host.getBoundingClientRect();
   if(width<2||height<2)return;
   web.setSize(width,height,false);
   const sx=Math.max(1.76,1.59*width/height);
   cam.left=-sx;cam.right=sx;cam.bottom=-sx*height/width;cam.top=-cam.bottom;cam.updateProjectionMatrix();
   if(!paused&&!raf)raf=requestAnimationFrame(draw);
 }
 const observer=new ResizeObserver(fit);
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();paused=true;host.dataset.scene='fallback';});
 canvas.addEventListener('webglcontextrestored',()=>resume());
 host.append(canvas);observer.observe(host);host.dataset.engine='three-webgl';host.dataset.scene='ready';fit();
 function stop(){paused=true;cancelAnimationFrame(raf);raf=0;if(matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.dataset.motion==='off')host.dataset.scene='fallback';}
 function resume(){if(dead||!canDraw())return;if(!paused&&raf)return;paused=false;host.dataset.scene='ready';if(intro)start=performance.now()-frame*650;fit();}
 function dispose(){
   if(dead)return;dead=true;stop();observer.disconnect();
   scene.traverse(o=>{o.geometry?.dispose();const mats=Array.isArray(o.material)?o.material:[o.material];mats.forEach(v=>v?.dispose());});
   web.dispose();canvas.remove();host.dataset.scene='fallback';
 }
 return {resume,stop,dispose};
}

// CPU fallback still projects the Three.js geometry, without depending on WebGL.
function mountVectorWallet(host,canDraw){
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{alpha:true});
 if(!ctx)throw Error('Canvas unavailable');
 canvas.setAttribute('aria-hidden','true');
 const cam=new T.PerspectiveCamera(32,1,.1,30);cam.position.set(0,0,6);cam.lookAt(0,0,0);
 const pose=new T.Euler(),vertex=new T.Vector3(), plateOutline=shape(2.62,1.66,.22).getPoints(8);
 let width=0,height=0,paused=false,dead=false,raf=0,started=performance.now(),done=false,progress=0;
 const q=(x,y,z,cx,cy)=>{vertex.set(x+cx,y+cy,z).applyEuler(pose).project(cam);return [(vertex.x*.5+.5)*width,(.5-vertex.y*.5)*height];};
 function polygon(pts){
   ctx.beginPath();pts.forEach(([x,y],i)=>i===0?ctx.moveTo(x,y):ctx.lineTo(x,y));ctx.closePath();
 }
 function draw(time){
   raf=0;if(paused||dead||!canDraw()||width<2)return;
   const t=Math.min(1,(time-started)/860),u=1-Math.pow(1-t,3);progress=t;
   pose.set(-.25+(1-u)*.16,-.32-(1-u)*.55,-.25);
   ctx.clearRect(0,0,width,height);
   const ring=[];
   for(let k=0;k<46;k++){const a=k/46*Math.PI*2;ring.push(q(Math.cos(a)*1.58,Math.sin(a)*1.23,-.56,.08,.02));}
   polygon(ring);ctx.lineWidth=.9;ctx.strokeStyle='#a0ebca4a';ctx.stroke();
   for(let i=0;i<3;i++){
     const cx=.04+i*.13,cy=.51-i*.4-(1-u)*i*.18,z=-.3+i*.3;
     const back=plateOutline.map(v=>q(v.x,v.y,z,cx,cy));
     const front=plateOutline.map(v=>q(v.x,v.y,z+.13,cx,cy));
     ctx.save();ctx.shadowBlur=10;ctx.shadowOffsetY=8;ctx.shadowColor='#031e17a0';polygon(back);ctx.fillStyle='#153a33';ctx.fill();ctx.restore();
     const first=q(-1.31,.83,z+.13,cx,cy),second=q(1.31,-.83,z+.13,cx,cy);
     const grad=ctx.createLinearGradient(...first,...second);
     grad.addColorStop(0,['#91e4c3','#8be9c2','#a6f4d2'][i]);
     grad.addColorStop(.28,['#2a8073','#308c75','#378e76'][i]);
     grad.addColorStop(1,['#173b39','#235a50','#21564a'][i]);
     polygon(front);ctx.fillStyle=grad;ctx.fill();ctx.strokeStyle='#c6ffe2ba';ctx.lineWidth=.85;ctx.stroke();
     if(i===2){
       const chip=shape(.44,.31,.06).getPoints(3).map(v=>q(v.x-.74,v.y+.20,z+.14,cx,cy));
       polygon(chip);ctx.fillStyle='#cbf6e2';ctx.fill();
       for(const j of [0,1]){
         const [x1,y1]=q(-.96,-.23-j*.14,z+.14,cx,cy),[x2,y2]=q(-.35-j*.12,-.23-j*.14,z+.14,cx,cy);
         ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.strokeStyle='#d4ffec9f';ctx.lineWidth=1.1;ctx.stroke();
       }
       for(const j of [0,1]){
         const [x,y]=q(.84+j*.16,-.30,z+.14,cx,cy);ctx.beginPath();ctx.ellipse(x,y,3.3,4.1,.35,0,Math.PI*2);
         ctx.lineWidth=1.2;ctx.strokeStyle='#d4ffecb0';ctx.stroke();
       }
     }
   }
   if(t<1)raf=requestAnimationFrame(draw);else done=true;
 }
 function fit(){
   const rect=host.getBoundingClientRect();if(rect.width<2||rect.height<2)return;
   width=rect.width;height=rect.height;const dpr=Math.min(devicePixelRatio||1,1.65);
   canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);
   cam.aspect=width/height;cam.updateProjectionMatrix();
   if(!paused&&!raf)raf=requestAnimationFrame(draw);
 }
 function stop(){paused=true;cancelAnimationFrame(raf);raf=0;if(matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.dataset.motion==='off')host.dataset.scene='fallback';}
 function resume(){if(dead||!canDraw())return;if(!paused&&raf)return;paused=false;host.dataset.scene='ready';host.dataset.engine='three-canvas';if(!done)started=performance.now()-progress*860;fit();}
 const obs=new ResizeObserver(fit);obs.observe(host);host.append(canvas);
 host.dataset.engine='three-canvas';host.dataset.scene='ready';fit();
 return {stop,resume,dispose(){dead=true;stop();obs.disconnect();canvas.remove();host.dataset.scene='fallback';}};
}
