import {passed} from './data.js'
export function practice(host,tasks,previous,onAnswer,mathText){
 if(['gain','window','filter'].includes(tasks[0].type))return signalLab(host,tasks,previous,onAnswer,mathText)
 const root=document.createElement('section')
 host.replaceChildren(root)
 root.className='lc-practice'
 root.innerHTML=`<style>
.lc-practice{color:#eef4ff;font:inherit;display:grid;gap:13px;max-width:440px}
.lc-practice p{margin:0;line-height:1.65}.lc-practice .lc-kicker{color:#7fe8e8;font-size:11px;letter-spacing:.15em;font-weight:650}.lc-practice strong{font-size:17px}
.lc-practice .lc-choices{display:flex;gap:7px;flex-wrap:wrap}.lc-practice button{font:inherit;font-size:13px;cursor:pointer;color:#eaf1ff;border:1px solid #527393;border-radius:9px;background:#111f37;padding:7px 11px}.lc-practice button[aria-pressed=true]{color:#0a1726;background:#8ae5e6;border-color:#8ae5e6}.lc-practice button:focus-visible{outline:2px solid #fff;outline-offset:2px}
.lc-practice svg{width:100%;background:#0b1326;border:1px solid #314664;border-radius:12px;display:block;max-height:168px}
.lc-practice .lc-notes{font-size:12px;color:#bfcee4}.lc-practice .lc-feedback{font-size:13px;min-height:1.6em;color:#d9e5ff}.lc-practice .lc-feedback[data-right=true]{color:#91eee2}.lc-practice .lc-feedback[data-right=false]{color:#ffc7ce}
@media(max-height:800px){.lc-practice{gap:8px;scroll-margin-top:10px}.lc-practice svg{max-height:138px}.lc-practice button{padding:5px 9px}}
.lc-practice .lc-reasons button{text-align:left;width:100%}
.lc-practice [data-total]{font-size:12px;color:#ffca76}
.lc-practice [data-total][data-done=true]{color:#77ebbd}
.lc-practice [data-active-line]{animation:traceLine .5s ease-out}
@keyframes traceLine{from{stroke-dasharray:0 360}to{stroke-dasharray:360 360}}
</style>
<p class="lc-kicker">变式验证 <span data-total></span></p>
<div class="lc-choices" data-tabs></div>
<svg viewBox="0 0 300 143" role="img">
<path d="M24 108H280" stroke="#476388"/>
<path d="M52 50L148 108L244 50" fill="none" stroke="#476388" stroke-dasharray="4 4"/>
<path data-secant stroke="#ffbd87" stroke-width="2" stroke-dasharray="5 4"/>
<path data-active-line fill="none" stroke="#84ede1" stroke-width="3"/>
<circle cx="148" cy="108" r="4" fill="#ffa78b"/>
<g fill="#e1e8ff" font-size="12" text-anchor="middle">
<text x="150" y="21"></text><text x="52" y="130"></text><text x="148" y="130"></text><text x="244" y="130"></text>
<text x="87" y="96"></text><text x="212" y="96"></text></g></svg>
<strong data-question></strong>
<div class="lc-choices"><button data-answer="yes">可以应用</button><button data-answer="no">不能应用</button></div>
<p class="lc-notes">选择你的理由</p>
<div class="lc-choices lc-reasons"></div>
<p class="lc-feedback" data-feedback aria-live="polite"></p>`
 const q=s=>root.querySelector(s)
 const records=tasks.map((_,i)=>({...previous?.[i]}))
 const reasons={inside:'尖点在开区间内，该点不可导',end:'闭区间连续，尖点只在端点，开区间内可导',continuous:'只要连续，就能保证处处可导',fermat:'极小值点的左右导数不同，导数不存在',minimum:'取得极小值，导数就一定存在'}
 const label=t=>t.type==='fermat'?'极小值点 '+t.k:'['+(t.k-1)+', '+(t.k+(t.type==='end'?0:1))+']'
 let active=0
 function button(group,key,value,title){
   const b=document.createElement('button')
   b.type='button';b.dataset[key]=value;b.textContent=title;q(group).append(b)
 }
 tasks.forEach((t,i)=>button('[data-tabs]','case',i,label(t)))
 function graph(){
   const t=tasks[active],end=t.type==='end',fermat=t.type==='fermat'
   const desc='f(x) = '+t.formula+'   ·   尖点 x = '+t.k
   q('svg').setAttribute('aria-label',desc)
   const values=[desc,t.k-1,t.k,t.k+1,'−'+t.slope,'+'+t.slope]
   root.querySelectorAll('svg text').forEach((e,i)=>e.textContent=values[i])
   const line=q('[data-active-line]')
   line.setAttribute('d','M52 50L148 108'+(end?'':'L244 50'))
   line.replaceWith(line.cloneNode())
   q('[data-secant]').setAttribute('d',fermat?'':end?'M52 50L148 108':'M52 50H244')
   q('[data-question]').textContent=fermat?'能用费马定理推出 f′('+t.k+') = 0 吗？':'在 '+label(t)+' 上能用拉格朗日中值定理吗？'
   q('.lc-reasons').replaceChildren()
   for(const key of fermat?['minimum','fermat','continuous']:['inside','continuous','end'])button('.lc-reasons','reason',key,reasons[key])
 }
 function paint(){
   const t=tasks[active],r=records[active],right=passed(t,r)
   const count=tasks.filter((t,i)=>passed(t,records[i])).length
   const total=q('[data-total]'),done=count===tasks.length
   total.textContent=done?'本次验证通过':count+' / '+tasks.length+' 已通过'
   total.dataset.done=done
   for(const b of root.querySelectorAll('button')){
     const key=Object.keys(b.dataset)[0]
     b.setAttribute('aria-pressed',String(b.dataset[key]===(key==='case'?String(active):r[key])))
   }
   const feedback=q('[data-feedback]')
   feedback.dataset.right=r.answer&&r.reason?String(right):''
   feedback.textContent=!r.answer?'先判断定理是否适用。':!r.reason?'还需要选出理由。':right?'答对了。'+reasons[t.type]+'。'+(done?'':' 请切换到另一题继续。'):'再看一下。比较尖点的位置和两侧斜率。'
   return done
 }
 root.onclick=e=>{
   const b=e.target.closest('button')
   if(!b)return
   if('case' in b.dataset){active=Number(b.dataset.case);graph();paint();return}
   const key=Object.keys(b.dataset)[0]
   records[active][key]=b.dataset[key]
   const done=paint()
   const lines=tasks.map((t,i)=>{
     const r=records[i]
     return 'f(x)='+t.formula+' · '+label(t)+' · '+(t.type==='fermat'?'费马定理':'拉格朗日中值定理')+' · '+({yes:'可以应用',no:'不能应用'}[r.answer]||'未判断')+' · '+(reasons[r.reason]||'未选理由')+'（'+(passed(t,r)?'正确':'待验证')+'）'
   })
   onAnswer(structuredClone(records),lines.join('\n'),done)
 }
 graph();paint()
}

const labs={
 gain:{name:'时变增益',expr:'T[x](n)=n\\,x(n)',question:'这个系统是时不变系统吗？',why:'两条路径的增益分别为 n 与 n−m',other:'输入向右平移，增益 n 也一定跟着平移',hint:'m = 1 时看 n = 1。先移位得到 1，后移位得到 0。'},
 window:{name:'滑动求和',expr:'T[x](n)=\\sum_{k=n-1}^{n+1}x(k)',question:'滑动求和系统是时不变系统吗？',why:'换元后求和上下限同时平移，求和项变回 x(k)',other:'这个输入下图像重合，足以证明任意输入都成立',hint:'令 r = k−m，上下限变为 n−1−m 和 n+1−m，求和项是 x(r)。'},
 filter:{name:'频率响应',expr:'H(e^{j\\omega})=\\frac{1+2e^{-j\\omega}+e^{-j2\\omega}}{1-0.5e^{-j\\omega}}',question:'这个系统能完全消除 ω = π 的分量吗？',why:'此时分子为零，而分母为 1.5',other:'此时分母为零，因此输出为零',hint:'代入 e⁻ʲπ = −1，分子为 1−2+1，分母为 1+0.5。'}
}
function signalLab(host,tasks,previous,onAnswer,mathText){
 const root=document.createElement('section')
 root.className='lc-practice dsp'
 host.replaceChildren(root)
 root.innerHTML='<div class="lab-title">离散信号 · 交互变式 <span data-total></span></div><div class="lab-tabs"></div><div class="equation"></div><svg viewBox="0 0 400 166" role="img"></svg><label><output></output><input type="range"><b></b></label><div class="derive"></div><strong></strong><div class="choices"><button data-answer="yes">是</button><button data-answer="no">否</button></div><div class="reasons"></div><div data-feedback aria-live="polite"></div>'
 const q=s=>root.querySelector(s),slider=q('input')
 const records=tasks.map((t,i)=>({...previous?.[i]}))
 let active=0
 function buttons(parent,key,items){
   q(parent).replaceChildren()
   for(const [value,text] of items){
     const b=document.createElement('button')
     b.dataset[key]=value;b.textContent=text;q(parent).append(b)
   }
 }
 function formula(sel,code){
   q(sel).textContent='$'+'\\displaystyle '+code+'$';mathText(q(sel))
 }
 function plot(){
   const type=tasks[active].type,m=Number(slider.value)
   const teal='#74f2dc',peach='#ffb988'
   let html=''
   const line=(x,y,X,Y,c='#2a4258')=>html+='<path d="M'+x+' '+y+'L'+X+' '+Y+'" stroke="'+c+'"/>'
   const dot=(x,y,c)=>html+='<circle cx="'+x+'" cy="'+y+'" r="3.4" fill="'+c+'"/>'
   const label=(x,y,s,c='#9db3c7')=>html+='<text x="'+x+'" y="'+y+'" fill="'+c+'" font-size="11">'+s+'</text>'
   for(let i=0;i<=4;i++)line(30,26+i*29,378,26+i*29)
   if(type==='filter'){
     const mag=w=>(2+2*Math.cos(w))/Math.sqrt(1.25-Math.cos(w))
     const x=30+348*m/100,w=m*Math.PI/100
     for(let j=0;j<=4;j++){label(24+j*87,159,['0','π/4','π/2','3π/4','π'][j]);label(12,30+j*29,8-2*j)}
     const path=Array.from({length:201},(_,i)=>(i?'L':'M')+(30+348*i/200)+' '+(142-mag(i*Math.PI/200)*14.5)).join('')
     html+='<path d="'+path+' L378 142H30Z" fill="#70e6d316"/><path d="'+path+'" fill="none" stroke="'+teal+'" stroke-width="2.4"/>'
     line(x,22,x,142,peach);dot(x,142-mag(w)*14.5,peach)
     label(30,15,'| H |   ·   幅频特性',teal)
     label(253,15,'ω / π = '+(m/100).toFixed(2),peach)
     q('output').textContent='ω = '+(m/100).toFixed(2)+'π'
     q('b').textContent='增益 '+mag(w).toFixed(2)
     formula('.derive','|H|=\\frac{2+2\\cos\\omega}{\\sqrt{1.25-\\cos\\omega}}\\approx '+mag(w).toFixed(2))
   }else{
     const x=n=>n===0?1:n===1?.5:n===2?-.5:0
     const gain=type==='gain'
     const T=(n,shift)=>gain?n*x(n-shift):x(n-1-shift)+x(n-shift)+x(n+1-shift)
     const samples=Array.from({length:11},(_,i)=>[i-4,T(i-4,m),T(i-4-m,0)])
     const peak=Math.max(1,...samples.flatMap(([,a,b])=>[Math.abs(a),Math.abs(b)]))
     label(26,15,'●  先移位再过系统',teal);label(211,15,'●  先过系统再移位',peach)
     label(3,31,peak);label(4,88,0);label(0,146,-peak)
     line(25,84,385,84,'#668495')
     for(const [i,a,b] of samples){
       const X=34+(i+4)*34
       label(X-4,159,i)
       for(const [v,c,dx] of [[a,teal,-4],[b,peach,4]]){
         const y=84-v*56/peak
         line(X+dx,84,X+dx,y,c);dot(X+dx,y,c)
       }
     }
     label(388,159,'n')
     q('output').textContent='时移 m = '+m
     q('b').textContent='最大差 '+Math.max(...samples.map(([,a,b])=>Math.abs(a-b))).toFixed(1)
     const shift=m>0?'n-'+m:m<0?'n+'+(-m):'n'
     formula('.derive',(gain?'n\\,x(n-m)\\quad '+(m?'\\ne':'=')+'\\quad (n-m)\\,x(n-m)':'\\sum_{k=n-1}^{n+1}x(k-m)=\\sum_{r=n-1-m}^{n+1-m}x(r)').replaceAll('k-m','k'+shift.slice(1)).replaceAll('n-m',shift).replaceAll('1-m','1'+shift.slice(1)))
   }
   q('svg').innerHTML=html
   q('svg').setAttribute('aria-label',labs[type].name+' '+q('output').textContent+' '+q('b').textContent)
 }
 function show(){
   const {type}=tasks[active],lab=labs[type],freq=type==='filter'
   buttons('.lab-tabs','case',tasks.map((t,i)=>[i,labs[t.type].name]))
   formula('.equation',lab.expr+(freq?'':'\\quad x[0:2]=(1,0.5,-0.5)'))
   slider.min=freq?0:-2;slider.max=freq?100:2;slider.step=1
   slider.value=records[active].value??(freq?50:1)
   slider.setAttribute('aria-label',freq?'扫频':'输入时移')
   q('strong').textContent=lab.question
   const choices=[[type,lab.why],['sample',lab.other]]
   buttons('.reasons','reason',type==='gain'?choices:choices.reverse())
   plot();paint()
 }
 function paint(){
   const record=records[active],t=tasks[active],right=passed(t,record)
   const count=tasks.filter((v,i)=>passed(v,records[i])).length
   q('[data-total]').textContent=count===tasks.length?'本次验证通过':count+' / '+tasks.length+' 已通过'
   for(const b of root.querySelectorAll('button')){
     const key=Object.keys(b.dataset)[0]
     b.setAttribute('aria-pressed',String(b.dataset[key]===(key==='case'?String(active):record[key])))
   }
   const feedback=q('[data-feedback]')
   feedback.textContent=!record.answer?'拖动滑块观察，再选结论和理由。':!record.reason?'再选一个理由。':right?'答对了。'+labs[t.type].hint:'再试一次。'+labs[t.type].hint
   feedback.dataset.right=right
   return count===tasks.length
 }
 function save(){
   const lines=tasks.map(({type},i)=>{
     const lab=labs[type],r=records[i]
     return lab.name+' · $'+lab.expr+'$ · '+lab.question+({yes:'是',no:'否'}[r.answer]||'未答')+' · '+(r.reason===type?lab.why:r.reason?lab.other:'未选理由')+'（'+(passed({type},r)?'正确':'待验证')+'）'
   })
   onAnswer(structuredClone(records),lines.join('\n'),paint())
 }
 slider.oninput=plot
 slider.onchange=()=>{records[active].value=Number(slider.value);if(records.some(r=>r.answer||r.reason))save()}
 root.onclick=e=>{
   const b=e.target.closest('button')
   if(!b)return
   if('case' in b.dataset){active=Number(b.dataset.case);show();return}
   const key=Object.keys(b.dataset)[0]
   records[active][key]=b.dataset[key];save()
 }
 show()
}
