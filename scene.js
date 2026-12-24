const ctx=document.createElement('canvas').getContext('2d')
const positions=[[358,254],[531,340],[704,426],[193,337],[366,423],[539,509]]
const shirts=['#46dac7','#ffad68','#ab8dff','#f57bb1','#74adff','#c6dd67']
const dark='#292442',lit='#e3ddff',shadow='#524978'
let g=ctx
function rect(x,y,w,h,c){g.fillStyle=c;g.fillRect(Math.round(x),Math.round(y),w,h)}
function poly(c,...p){g.fillStyle=c;g.beginPath();for(let i=0;i<p.length;i+=2)g.lineTo(p[i],p[i+1]);g.closePath();g.fill()}
function oval(x,y,w,h,c){g.fillStyle=c;g.beginPath();g.ellipse(x,y,w,h,0,0,7);g.fill()}
function line(c,w,...p){g.strokeStyle=c;g.lineWidth=w;g.beginPath();for(let i=0;i<p.length;i+=2)g.lineTo(p[i],p[i+1]);g.stroke()}
function block(x,y,w,d,h,top,left,right){
 poly(left,x-w,y+w/2,x-w+d,y+(w+d)/2,x-w+d,y+(w+d)/2+h,x-w,y+w/2+h)
 poly(right,x+d,y+d/2,x-w+d,y+(w+d)/2,x-w+d,y+(w+d)/2+h,x+d,y+d/2+h)
 poly(top,x,y,x+d,y+d/2,x+d-w,y+(d+w)/2,x-w,y+w/2)
}
function plant(x,y,s){
 g.save();g.translate(x,y);g.scale(s,s)
 oval(0,0,25,10,'#30214a55')
 poly('#dbd3ec',-17,-22,17,-22,12,0,-12,0)
 poly('#9a8ac1',5,-22,17,-22,12,0,4,0)
 oval(0,-22,18,6,'#f0eaff');oval(0,-23,14,4,dark)
 for(let i of [-2,2,-1,1,0]){
  g.save();g.translate(0,-23);g.rotate(i*.53)
  oval(0,-21,8,23,i%2?'#238b87':'#48c3a4')
  line('#89e7bc',2,0,-4,0,-40);g.restore()
 }
 g.restore()
}
const backdrops=new Map()
function studio(area){
 const theme=['Overlays','Arcade','Clips'].includes(area)?area:'City'
 if(backdrops.has(theme))return backdrops.get(theme)
 const base=document.createElement('canvas');base.width=900;base.height=650
 const ocean=theme==='Overlays',mountain=theme==='Arcade',night=theme==='Clips'

 g=base.getContext('2d')
 block(355,174,330,519,22,'#817ba7','#413957','#352f53')
 for(let i=0;i<10;i++)for(let j=0;j<15;j++){
  block(355-i*33+j*34.6,174+i*16.5+j*17.3,32.5,34,0,(i+j)%2?'#827ba7':'#8882ad',dark,dark)
 }
 line('#bab1fc',3,26,348,544,607,874,442)
 line('#867ab8',2,30,357,545,615,866,454)
 let seed=12,rand=()=>((seed=seed*16807%2147483647)/2147483647)
 for(const [dir,w] of [[1,519],[-1,330]]){
  g.save();g.translate(355,174);g.transform(dir,.5,0,1,0,0)
  rect(-5,-143,w+10,143,'#7769a0');rect(-6,-146,w+12,7,'#cbc1f1')
  rect(2,-137,w-4,129,'#a196ce');rect(9,-127,w-18,108,dark)
  g.save();g.beginPath();g.rect(13,-123,w-26,100);g.clip()
  let sky=g.createLinearGradient(0,-123,0,-24)
  ;(ocean?['#388bb9','#65d1dc','#ffe0ad','#b3eff0']:mountain?['#493067','#d26680','#ffa777','#fec987']:night?['#151655','#303084','#687fdb','#81d4ff']:['#554da4','#ae80d4','#ff9eae','#ffcf96']).forEach((c,i)=>sky.addColorStop(i/3,c))
  rect(0,-123,w,105,sky)
  for(let i=0;i<45;i++)rect(rand()*w,-120+rand()*53,rand()*32+2,2,'#ffdfd744')
  if(dir===1){g.save();g.transform(1,-.5,0,1,0,0);oval(377,124,24,24,'#ffcda055');oval(377,124,16,16,'#ffe7ac');g.restore()}
  if(ocean){
   rect(0,-63,w,42,'#256497')
   for(let j=0;j<200;j++)rect(rand()*w,-61+rand()*40,rand()*26,2,rand()<.5?'#48bed2':'#89eff4')
   if(dir===1)for(let j=0;j<35;j++)rect(348+rand()*46,-62+rand()*39,rand()*18,2,'#ffdeac')
   for(let x=0;x<w;x+=84){let h=rand()*22;poly('#30537c',x,-23,x+46,-28-h,x+107,-23)}
  }else if(mountain){
   for(let layer=0;layer<2;layer++)for(let x=-48;x<w;x+=66){
    const y=-65-rand()*44+layer*29
    poly(layer?'#443461':'#805078',x-20,-22,x+43,y,x+123,-22)
    poly(layer?'#60406f':'#af6281',x+43,y,x+123,-22,x+57,-22)
    poly('#ffd1bb',x+30,y+13,x+43,y,x+61,y+13,x+47,y+8,x+41,y+13,x+40,y+9)
   }
   for(let x=0;x<w;x+=7)poly('#302951',x-6,-22,x,-30-rand()*16,x+7,-22)
  }else for(let k=0;k<2;k++)for(let x=0;x<w;){
   let h=10+rand()*(k?36:57),b=11+Math.floor(rand()*23),c=k?'#443e76':'#796299'
   rect(x,-22-h,b,h,c);rect(x,-22-h,4,h,'#ffffff14')
   if(rand()<.25)rect(x+6,-h-31,2,10,c)
   for(let z=5;z<h-2;z+=7)for(let a=6;a<b-2;a+=6)if(rand()<.45)rect(x+a,-22-h+z,3,3,rand()<.5?'#ffc897':'#bdade6')
   x+=b+1
  }
  for(let x=10;x<w;x+=82){rect(x,-127,5,109,'#433961');poly('#ffffff17',x+32,-123,x+55,-123,x+10,-32,x+5,-55)}
  g.restore();rect(4,-19,w-6,5,lit);rect(4,-6,w-6,6,shadow);g.restore()
 }
 plant(78,341,1.3);plant(812,435,1.3)
 backdrops.set(theme,base);return base
}
function face(x,y,i,blink){
 const skin=['#edaa7c','#b76f53','#fac397','#914f42','#ffcb98','#d98964'][i],hair=['#342a4e','#ab4a32','#532f46','#47327c','#d99741','#22304b'][i]
 g.save();g.translate(x,y);g.scale(3,3)
 const art=['....#######....','..##+++++++##..','.#+*********+#.','.#+****+***++#.','#+***+++++++#+#','#+*+++##++##++#','#++++#ss##sss+#','#+++#sssssssss#','#+++#ss#ssss#s#','#++ssssssoosss#','.#++#sssssssss#','..##sssss##ss#.','....##sssss##..','......#####....']
 art.forEach((row,j)=>[...row].forEach((p,k)=>{if(p!=='.')rect(k,j,1,1,({'#':blink&&j===8&&k>5&&k<14?skin:dark,'+':hair,'*':hair,s:skin,o:'#e58c74'})[p])}))
 rect(4,2,5,1,'#ffffff33');rect(2,3,2,1,'#ffffff33')
 if(i%2===0){rect(0,6,4,5,dark);rect(0,6,3,4,shirts[i]);rect(1,3,1,4,shirts[i]);rect(2,2,2,2,shirts[i]);rect(3,1,8,1,shirts[i]);rect(11,2,2,1,shirts[i])}
 if(i===1||i===3){oval(2,2,3,3,hair);rect(0,0,2,1,'#ffffff55')}
 g.restore()
}
function desk(x,y,a,i,t){
 g.save();g.translate(x,y)
 const work=a?.status==='Working',shirt=shirts[a?.avatar??i],bob=work?Math.round(Math.sin(t*7)*2):0
 oval(-3,28,83,34,'#34284e44')
 block(0,-85,92,5,64,lit,'#aca1d0',shadow)
 block(0,-85,5,91,64,lit,shadow,'#998fbe')
 for(let k=0;k<3;k++)rect(48+k*11,-53+k*5,9,10,['#ffe191','#71e3cb','#f49ac3'][k])
 block(57,-3,24,25,43,lit,'#b4acd5','#716797')
 line('#9e95bb',2,34,24,58,36,58,48,34,36)
 block(3,-35,7,5,55,lit,shadow,shadow)
 block(1,-48,47,96,7,'#f0edff','#cac2ea','#9085af')
 block(31,-16,13,19,3,shadow,shadow,dark)
 rect(30,-29,6,20,dark)
 g.save();g.translate(6,-69);g.transform(1,.5,0,1,0,0)
 rect(-3,-2,58,38,'#6b638e');rect(0,0,55,36,dark);rect(3,3,49,29,a?'#171938':'#393754')
 if(a?.lookout){
  for(let z=0;z<4;z++)line('#2b4a52',1,3,6+z*7,52,6+z*7)
  const pulse=[];for(let z=0;z<=12;z++)pulse.push(4+z*4,18-((z+Math.floor(t*4))%6===0?10:(z+Math.floor(t*4))%6===1?-7:0))
  line('#64edc1',2,...pulse)
 }else if(a)for(let z=0;z<5;z++)rect(7+z%3*3,7+z*5,9+(i*5+z*11+(work?Math.floor(t*3):0))%26,2,[shirt,'#958cff','#81c7fb'][z%3])
 g.restore()
 block(12,-8,13,31,2,'#a39bc0',shadow,shadow)
 for(let k=0;k<5;k++)line(lit,1,13+k*5,-6+k*2.5,4+k*5,-2+k*2.5)
 oval(69,0,8,4,'#a69cbc');rect(62,-11,12,11,shirt);oval(68,-11,6,3,lit);oval(68,-11,4,2,'#744963')
 if(a?.lookout){rect(-4,-101,8,12,shadow);oval(0,-103,9,7,Math.floor(t*2)%2?'#ff8f6b':'#b04f4a')}
 plant(-68,17,.65)
 for(let k=-1;k<2;k++)line(dark,4,-25,38,-25+k*21,53-Math.abs(k)*9)
 rect(-28,18,6,25,dark)
 if(a){
  line(dark,10,-19,9,7,19,9,35);line('#fffaff',7,6,36,17,36)
  rect(-41,-13,36,30,dark);rect(-39,-14,32,26,shirt)
  line(shirt,11,-24,-4,-10,5,4,0+bob);rect(0,-4+bob,11,9,'#ffbf99')
  face(-46,-50+bob,a.avatar,(Math.floor(t*5)+i*13)%26===1)
 }
 block(-36,-6,7,28,24,shadow,dark,'#403960')
 line('#78699c',4,-32,3,-15,12)
 g.restore()
}
function draw(ctx,page,area,hot,past){
 g=ctx
 ctx.clearRect(0,0,900,650);ctx.drawImage(studio(area),0,0);g=ctx
 const t=matchMedia('(prefers-reduced-motion: reduce)').matches?0:performance.now()/1000
 for(const i of [0,3,1,4,2,5]){
  const [x,y]=positions[i],lit=hot&&page[i]?.id===hot
  if(lit){ctx.save();ctx.shadowColor='#ffc273';ctx.shadowBlur=26;poly('#ffc27333',x,y-46,x+112,y+8,x-2,y+64,x-112,y+8);line('#ffc273',4,x,y-46,x+112,y+8,x-2,y+64,x-112,y+8,x,y-46);ctx.restore()}
  desk(x,lit?y-9:y,page[i],i,t)
 }
 if(past){ctx.save();ctx.globalCompositeOperation='source-atop';ctx.fillStyle='#2b1c4a66';ctx.fillRect(0,0,900,650);ctx.restore()}
}
const $=id=>document.getElementById(id)
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const tone=s=>({Working:'green',Watching:'green',Starting:'green',Lead:'green',Limit:'amber',Waiting:'amber',Queued:'amber',Error:'red',Cut:'red',Stopped:'red'})[s]||'purple'
const badge=s=>'<span class="state '+tone(s)+'"><i></i>'+esc(label(s))+'</span>'
