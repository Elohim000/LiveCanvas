// Model output is data. Resolve aliases only against a detached project copy.
function ensure(ok,message='计划格式不正确'){if(!ok)throw Error(message)}
function field(value,label,max){
 ensure(typeof value==='string'&&value.trim(),'模型计划缺少有效的「'+label+'」')
 const text=value.trim()
 ensure(text.length<=max,'模型计划的「'+label+'」有 '+text.length+' 字，超过 '+max+' 字上限')
 return text
}
// A question suspends the whole plan, even when the model also proposed moves.
function clarification(plan){
 const action=plan.actions.find(a=>a?.tool==='ask_user')
 return action?field(action.question,'补充问题',300):''
}
function compile({project,aliases,canvas,result,goal,node,link}){
 const next=structuredClone(project), plan=result.plan, steps=[], changed=[],links=[]
 const refs=new Map([...aliases].map(([id,key])=>[id,next.nodes.find(n=>n.id===key)]))
 const get=id=>{const n=refs.get(id);ensure(n,'计划引用了不存在的对象 '+String(id).slice(0,30));return n}
 const moves=new Map(),fresh=new Set()
 const operations=[]
 let edgeStart=0
 function log(n,text,source,tool){
   steps.push({id:n.id,text,source:source?.id})
   operations.push({id:n.id,text,tool,edges:links.slice(edgeStart)})
   edgeStart=links.length
 }
 const create=(id,n)=>{
   ensure(!refs.has(id)&&!next.nodes.some(x=>x.title===n.title&&x.kind===n.kind),'重复的编号或卡片名称，请改为复用已有知识点')
   fresh.add(n);refs.set(id,n);next.nodes.push(n)
 }
 function wire(a,b,label){
   ensure(a!==b,'不能连接自身')
   if(next.edges.some(e=>e.a===a.id&&e.b===b.id&&e.label===label))return false
   const e=link(a.id,b.id,label);next.edges.push(e);links.push(e);return true
 }
 const raw=JSON.stringify(plan,null,2)
 ensure(raw.length<=30000&&Array.isArray(plan.actions)&&plan.actions.length>0&&plan.actions.length<=36)
 const summary=field(plan.summary,"计划摘要",500)
 for(const a of plan.actions){
   ensure(a&&typeof a==='object')
   switch(a.tool){
    case 'create_concept':{
      ensure(/^C[1-9]\d?$/.test(a.id)&&typeof a.id==='string'&&[...fresh].filter(n=>n.kind==='concept').length<6)
      const source=get(a.source)
      const excerpts=canvas.nodes.find(r=>r.id===a.source)?.excerpts||[]
      const normalize=s=>s.replace(/\s/g,'')
      let q
      if(a.evidence_id!==undefined){
        q=excerpts.find(excerpt=>excerpt.id===a.evidence_id)?.text
        ensure(q,'知识点引用了无效的原文编号，请重新规划')
      }else{
        q=field(a.quote,"原文摘录",12000)
        ensure(excerpts.some(excerpt=>normalize(excerpt.text).includes(normalize(q))),
          '知识点的摘录未匹配发送给模型的原文')
      }
      const normalizedQuote=normalize(q)
      const page=(source.pages||[]).findIndex(p=>normalize(p.text).includes(normalizedQuote))
      ensure(normalizedQuote.length>=2&&(page>=0||normalize(source.body).includes(normalizedQuote)),
        '知识点的摘录未匹配画板原文')
      const n=node(field(a.title,"知识点标题",80),field(a.body,"知识点说明",500),'concept')
      n.refs=[source.id];n.quote=q
      create(a.id,n)
      log(n,'创建知识点 · '+n.title+'\n'+n.body+'\n依据 '+source.title+(page>=0?' 第 '+(page+1)+(source.format==='docx'?' 段':' 页'):'')+'「'+q+'」',source,a.tool)
      break
    }
    case 'group_nodes':{
      ensure(typeof a.id==='string'&&/^G[1-9]\d?$/.test(a.id)&&Array.isArray(a.nodes)&&a.nodes.length>=2&&a.nodes.length<=24)
      const members=a.nodes.map(get)
      ensure(new Set(members).size===members.length&&!a.nodes.some(k=>k.startsWith('G')),'组内成员重复或存在嵌套')
      const n=node('分组 · '+field(a.label,"分组名称",60),members.map(x=>x.title).join('、'),'note')
      n.refs=members.map(x=>x.id);n.planGroup=true;create(a.id,n)
      for(const m of members)wire(m,n,'属于')
      log(n,n.title+'\n'+n.body,null,a.tool);break
    }
    case 'connect_nodes':{
      const from=get(a.from),to=get(a.to),relation=field(a.relation,"连线说明",80)
      if(wire(from,to,relation))log(to,'连线 · '+from.title+' → '+to.title+'（'+relation+'）',null,a.tool)
      break
    }
    case 'move_node':{
      const n=get(a.id)
      ensure([a.col,a.row].every(v=>Number.isInteger(v)&&v>=0&&v<=7)&&!moves.has(n),'位置超出范围或重复移动')
      ensure(!project.strokes.length||fresh.has(n),'画板有手绘，禁止移动原卡。请要求模型只排新卡。')
      moves.set(n,[a.col,a.row]);break
    }
    default:throw Error('未允许的工具，整批计划已拦截')
   }
 }
 for(const n of fresh)if(!moves.has(n))moves.set(n,[n.kind==='note'?2:1,0])
 const fixed=next.nodes.filter(n=>!moves.has(n))
 const start=fixed.length?Math.max(...fixed.map(n=>n.x+n.w))+110:0
 const labelWidth=Math.max(130,...links.map(e=>Math.min(320,Array.from(e.label).length*14+32)))
 const w=Math.max(280,...[...moves.keys()].map(n=>n.w))+labelWidth
 const h=Math.max(170,...[...moves.keys()].map(n=>n.h))+65
 const occupied=new Set()
 for(const [n,[col,row]] of moves){
   let y=row
   while(occupied.has(col+','+y))y++
   occupied.add(col+','+y)
   n.x=start+col*w;n.y=y*h
   ensure(Math.abs(n.x)<1e7&&Math.abs(n.y)<1e7)
   changed.push(n);log(n,'排版 · '+n.title+' → 第 '+(col+1)+' 列，第 '+(y+1)+' 行'+(y!==row?'（避让重叠）':''),null,'move_node')
 }
 ensure(steps.length<=60&&steps.every(t=>t.text.length<=2000),'步骤说明过长，请缩小范围')
 ensure(steps.length&&next.nodes.length<=1000&&next.edges.length<=5000,'无新增操作或超出画板容量')
 const record={goal,steps,summary,raw,model:result.model||result.requested,elapsed:result.elapsed,at:Date.now()}
 next.planHistory=[record,...(next.planHistory||[])].slice(0,20)
 return {next,record,changed,links,operations}
}

const defaultGoal='依据原文提炼知识点，每份有完整证据的资料至少创建一个知识点，均衡分配名额。按主题分组，不强行关联不同学科。仅引用完整支持结论的片段，缺字公式不做推断。建立有意义的连线，并将相关卡片分列排版。'

export function plannerUI(api){
 const {state,el,btn,info,popup,modal,post,visible,find,modelInput,jump,actions,warn,apply}=api
 function block(text){
   const p=el('p',text);p.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.6;user-select:text'
   return p
 }
 function fold(title,text){
   const d=el('details');d.append(el('summary',title),block(text));return d
 }
 function history(){
   popup('工作记录',true)
   modal.append(info(state().project.name+' · '+(state().project.planHistory?.length||0)+' 次规划'))
   for(const r of state().project.planHistory||[]){
     const d=el('details');d.open=modal.querySelectorAll('details').length===0
     d.append(el('summary',new Date(r.at).toLocaleString()+' · '+r.model+' · '+r.elapsed+' 秒'),block(r.goal+'\n'+r.summary))
     for(const t of r.steps){
       const b=btn(t.text,()=>{const n=find(t.id);if(n){modal.close();jump(n)}else warn('该对象已删除')},'item')
       b.style.whiteSpace='pre-wrap';d.append(b)
       if(t.source&&find(t.source))d.append(btn('查看原始依据',()=>{modal.close();jump(find(t.source))},'aqua'))
     }
     if(r.review)d.append(block(r.review))
     for(const c of r.checks||[]){
       if(c.issue)d.append(fold('修正 · '+c.title,c.issue+'\n原说明 · '+c.original+'\n新说明 · '+c.body+'\n依据 · '+c.quote))
     }
     d.append(fold('查看原始操作计划',r.raw));modal.append(d,el('hr'))
   }
 }
 function snapshot(project,sources,scope,goal){
     const aliases=new Map(),reverse=new Map()
     const items=modelInput(sources,goal)
     const nodes=[]
     function push(n,id,content){
       aliases.set(id,n.id);reverse.set(n.id,id)
       nodes.push({id,title:n.title,kind:n.kind,x:Math.round(n.x),y:Math.round(n.y),...content})
     }
     sources.forEach((n,i)=>{
       const original=[n.body,...(n.pages||[]).map(p=>p.text)]
       const budget=Math.floor(13000/sources.length)
       const body=items[i].body
       // Keep neighbouring lines together on slides, but never cite broken glyphs.
       const chunks=body.split(/【\d+】|\r?\n\s*\r?\n|�+/)
       const candidates=chunks.flatMap(s=>s.trim().match(/[\s\S]{1,220}/gu)||[])
       const clean=[...new Set(candidates.map(text=>text.trim()))]
         .filter(text=>text.length>=2&&original.some(value=>value.includes(text)))
       let limit=Math.min(clean.length,Math.floor(100/sources.length))
       let selected
       do{
         selected=Array.from({length:limit},(_,j)=>clean[Math.round(j*(clean.length-1)/Math.max(1,limit-1))])
         limit--
       }while(selected.join('').length>budget)
       const excerpts=selected.map((text,j)=>({id:'E'+(j+1),text}))
       push(n,'S'+(i+1),{excerpts,...(body.includes('�')?{warning:'部分公式缺字，仅采用完整可读的原文，不推测缺失符号'}:{})})
     })
     scope.filter(n=>!sources.includes(n)).slice(0,24).forEach((n,i)=>push(n,'N'+(i+1),{text:n.body.slice(0,120)}))
     const edges=project.edges.filter(e=>reverse.has(e.a)&&reverse.has(e.b)).slice(0,40).map(e=>[reverse.get(e.a),e.label,reverse.get(e.b)])
     return {aliases,canvas:{nodes,edges}}
 }

 // Keep the draft out of IndexedDB and the undo stack until every step completes.
 let active=null
 let failed=false
 const panel=el('div')
 panel.id='agent-controls'
 panel.hidden=true
 const bubble=el('div')
 bubble.id='agent-bubble'
 bubble.hidden=true
 document.body.append(panel,bubble)

 function clearFailure(){
   if(!failed)return
   failed=false
   panel.hidden=true
   document.body.classList.remove('agent-working')
 }
 function interrupt(){
   clearFailure()
   if(active)active.stop()
 }
 function command(){
   if(active){active.edit();return}
   const {project,selected,arranging,gesture}=state()
   if(arranging||gesture)return
   const sources=visible().filter(n=>(!selected.length||selected.includes(n.id))&&['source','note'].includes(n.kind)&&!n.planGroup)
   if(!sources.length||sources.length>8){warn('请选中 1–8 份资料或笔记');return}
   const ids=sources.map(n=>n.id)
   const alive=()=>state().project.id===project.id&&ids.every(id=>find(id))
   const job=controls(defaultGoal,ids,alive,warn)
   job.edit('',true)
 }
 window.addEventListener('keydown',e=>{
   if(modal.open||e.target.matches('input,textarea,select'))return
   if(e.key==='Enter'&&e.altKey){
     e.preventDefault()
     command()
   }else if(active&&e.key==='Escape'){
     e.preventDefault();e.stopImmediatePropagation();interrupt()
   }else if(active?.playing&&e.code==='Space'){
     e.preventDefault();e.stopImmediatePropagation();active.pause()
   }
 },true)

 function controls(goal,ids,alive,progress){
   clearFailure()
   const status=el('span')
   status.setAttribute('role','status')
   const input=el('input')
   input.maxLength=600
   input.setAttribute('aria-label','修改本次目标')
   const job={playing:false,paused:false,editing:false,cancelled:false,finish:false}
   job.skipped=new Promise(resolve=>{job.skip=resolve})
   job.stopped=new Promise(resolve=>{job.release=resolve})
   job.say=(stage,text)=>{
     bubble.replaceChildren(el('small','✦  '+stage),el('span',text))
     if(!bubble.hidden)return
     bubble.hidden=false
     function follow(){
       if(active!==job||bubble.hidden)return
       api.followBubble(bubble)
       requestAnimationFrame(follow)
     }
     follow()
   }
   function show(){
     job.editing=false
     job.paused=false
     panel.replaceChildren(status)
     if(job.playing)panel.append(pauseButton)
     panel.append(btn('改目标',job.edit,'aqua'))
     if(job.playing)panel.append(btn(job.reviewing?'跳过复核':'直接完成',()=>{job.finish=true;job.paused=false;job.skip()}))
     panel.append(btn('取消',job.stop))
   }
   job.message=text=>{status.textContent=text;status.title=text}
   job.stop=()=>{
     if(job.cancelled)return
     job.cancelled=true
     job.close()
     progress('已取消本轮规划 · 已保留原资料',true)
   }
   job.close=()=>{
     if(active!==job)return
     active=null
     job.release()
     if(job.playing)api.endDraft()
     api.clearBubble()
     panel.hidden=bubble.hidden=true
     document.body.classList.remove('agent-working','agent-playing')
   }
   job.pause=()=>{
     if(job.editing)return
     job.paused=!job.paused
     pauseButton.textContent=job.paused?'继续':'暂停'
   }
   const pauseButton=btn('暂停',job.pause)
   job.edit=(question='',quick=false)=>{
     if(job.editing){input.focus();return}
     job.editing=job.paused=true
     const asking=typeof question==='string'&&question.length>0
     if(asking)job.say('需要你确认',question)
     input.value=asking||quick?'':goal
     input.placeholder=asking?'补充依据或说明':quick?'想让我做什么？':'输入新的目标'
     const submit=()=>{
       if(!alive()||job.cancelled||!input.value.trim())return
       const revised=asking?goal.slice(0,180)+'\n问题：'+question.slice(0,130)+'\n补充：'+input.value.trim():input.value.trim()
       if(revised.length>600){warn('请缩短补充内容，合计最多 600 字');return}
       job.cancelled=true
       job.close()
       onImport(ids,alive,progress,revised)
     }
     panel.replaceChildren(el('span',asking?question:quick?'发送至星辰 MaaS · '+ids.length+' 份资料':'新的目标'),input,btn(asking?'补充并继续':quick?'开始规划':'重新规划',submit,'prime'))
     if(!asking&&!quick)panel.append(btn('返回',()=>{pauseButton.textContent='暂停';show()}))
     panel.append(btn('取消',job.stop))
     input.onkeydown=e=>{
       if(e.isComposing)return
       if(e.key==='Enter')submit()
       if(e.key==='Escape'){pauseButton.textContent='暂停';asking||quick?job.stop():show()}
     }
     input.focus();input.select()
   }
   active=job
   panel.hidden=false
   document.body.classList.add('agent-working')
   show()
   job.review=()=>{
     job.reviewing=true
     show()
   }
   job.begin=()=>{
     job.playing=true
     document.body.classList.add('agent-playing')
     show()
   }
   return job
 }

 // Verify the rendered transaction, then send only this batch's cited passages.
 async function reviewDraft(compiled,draft,job,valid){
   const {next,record,operations,links}=compiled
   const actual=new Map(draft.nodes.map(n=>[n.id,n]))
   const wired=new Set(draft.edges.map(e=>e.id))
   ensure(links.every(e=>wired.has(e.id)),'连线执行不完整')
   for(const target of compiled.changed){
     const current=actual.get(target.id)
     ensure(current&&current.x===target.x&&current.y===target.y,'卡片位置与计划不一致')
   }
   const created=operations.filter(op=>op.tool==='create_concept').map(op=>actual.get(op.id))
   if(!created.length)return
   record.review='已跳过模型复核'
   if(job.finish)return
   const concepts=created.map((n,i)=>({
     id:'C'+(i+1),title:n.title,body:n.body,quote:n.quote,
     relations:links.filter(e=>e.a===n.id||e.b===n.id).slice(0,8).map(e=>[
       actual.get(e.a).title.slice(0,80),e.label,actual.get(e.b).title.slice(0,80)
     ])
   }))
   job.say('星火 · 复核','我正在对照原文检查 '+concepts.length+' 个知识点，准备自测题。')
   api.drawDraft(draft)
   job.review()
   job.message('正在对照原文复核 '+concepts.length+' 个知识点，生成自测题…')
   const request={phase:'review',goal:record.goal,canvas:{concepts}}
   try{
     const result=await Promise.race([post('/agent/plan',request),job.stopped,job.skipped])
     while(valid()&&job.paused)await new Promise(resolve=>setTimeout(resolve,80))
     if(!valid()||job.finish)return
     ensure(Array.isArray(result.checks)&&result.checks.length===concepts.length,'复核数量不符')
     const checks=concepts.map((c,i)=>{
       const item=result.checks.find(x=>x?.id===c.id)
       ensure(item,'复核对象不符')
       const issue=item.issue?field(item.issue,'修正原因',300):''
       const replacement=item.replacement?field(item.replacement,'修正说明',500):''
       ensure(Boolean(issue)===Boolean(replacement),'修正说明与原因不完整')
       const n=created[i]
       const changed=replacement&&replacement.trim()!==n.body.trim()
       return {id:n.id,source:n.refs[0],title:n.title,quote:n.quote,original:n.body,body:changed?replacement:n.body,
         issue:changed?issue:'',question:field(item.question,'自测题',300),answer:field(item.answer,'参考答案',500)}
     })
     const fixes=checks.filter(c=>c.issue)
     for(const c of fixes){
       const n=actual.get(c.id)
       n.body=c.body
       next.nodes.find(item=>item.id===c.id).body=c.body
       job.message('修正「'+c.title+'」 · '+c.issue)
       job.say('星火 · 修正',c.title+' · '+c.issue)
       api.drawDraft(draft)
       api.pointDraft(draft,[n],{edges:[],wave:n.id},1,0)
       let remaining=850,previous=performance.now()
       while(valid()&&!job.finish&&(remaining>0||job.paused)){
         const now=await new Promise(requestAnimationFrame)
         if(!job.paused)remaining-=Math.min(64,now-previous)
         previous=now
         if(valid())api.pointDraft(draft,[n],{edges:[],wave:n.id},1,Math.min(1,(850-remaining)/300))
       }
       if(!valid())return
     }
     if(fixes.length&&!job.finish)await api.mergeDraft(draft,job,valid)
     record.checks=checks
     record.review='复核 '+checks.length+' 项 · 修正 '+fixes.length+' 项 · '+result.elapsed+' 秒'
   }catch(e){
     while(valid()&&job.paused)await new Promise(resolve=>setTimeout(resolve,80))
     record.review='复核未完成 · '+e.message
   }
 }

 async function execute(compiled,job,alive){
   const {next,record,operations}=compiled
   const {project:original,version}=state()
   const draft={...original,scope:[],nodes:original.nodes.map(n=>({...n})),edges:[...original.edges]}
   const targets=new Map(next.nodes.map(n=>[n.id,n]))
   const valid=()=>{
     if(job.cancelled||!alive()||state().project!==original)return false
     if(state().version===version)return true
     job.stop()
     warn('画板有新的修改，本轮已停止')
     return false
   }
   job.begin()
   api.beginDraft(draft,next)
   const title=id=>targets.get(id).title.replace(/^分组 · /,'').slice(0,22)
   // Only adjacent, independent operations share a flight.
   for(let index=0;index<operations.length;){
     if(!valid())return false
     const op=operations[index],batch=[op]
     while(batch.length<3&&op.tool!=='group_nodes'&&operations[index+batch.length]?.tool===op.tool){
       batch.push(operations[index+batch.length])
     }
     const end=index+batch.length
     const range=(index+1)+(batch.length>1?'–'+end:'')+' / '+operations.length
     const target=targets.get(op.id),edge=op.edges[0],label=op.text.split('\n')[0]
     const creating=op.tool==='create_concept',move=op.tool==='move_node'
     const speech=creating?target.body.split(/(?<=[。！？])/)[0]
       :op.tool==='group_nodes'?'把 '+target.refs.length+' 项归到「'+title(op.id)+'」：'+target.body
       :op.tool==='connect_nodes'?'「'+title(edge.a)+'」 → 「'+title(edge.b)+'」：'+edge.label
       :batch.length>1?'并排整理 '+batch.map(a=>'「'+title(a.id)+'」').join('、'):'把「'+title(op.id)+'」放到白板'+label.split(' → ')[1]
     job.message(range+' · '+(batch.length>1?({create_concept:'提炼知识点',move_node:'排版',connect_nodes:'建立关系'})[op.tool]+' × '+batch.length:label))
     job.say('星火 · '+range+(creating?' · '+title(target.refs[0]):''),speech)
     const items=batch.map(action=>{
       const dest=targets.get(action.id)
       let n=draft.nodes.find(n=>n.id===action.id)
       if(!n){
         const source=creating&&draft.nodes.find(n=>n.id===dest.refs[0])
         n={...dest,x:source?source.x:dest.x,y:source?source.y:dest.y}
         draft.nodes.push(n)
       }
       draft.edges.push(...action.edges)
       return {n,dest,x:n.x,y:n.y}
     })
     const edges=batch.flatMap(a=>a.edges)
     const duration=creating?920:move?410:570
     let elapsed=0,previous=performance.now()
     api.drawDraft(draft)
     api.pointDraft(draft,items.map(item=>item.n),{edges,tool:op.tool,wave:index},0,0)
     do{
       const now=await new Promise(requestAnimationFrame)
       if(!valid())return false
       if(!job.paused)elapsed+=Math.min(64,now-previous)
       previous=now
       const t=job.finish?1:Math.min(1,elapsed/duration)
       const u=Math.max(0,(t-.36)/.64),ease=u*u*(3-2*u)
       if(move||creating)for(const {n,dest,x,y} of items){
         n.x=t===1?dest.x:x+(dest.x-x)*ease
         n.y=t===1?dest.y:y+(dest.y-y)*ease-32*Math.sin(ease*Math.PI)
       }
       api.pointDraft(draft,items.map(item=>item.n),{edges,tool:op.tool,wave:index},ease,Math.min(1,t/.36))
     }while(elapsed<duration&&!job.finish)
     index=end
   }
   if(!job.finish)await api.mergeDraft(draft,job,valid)
   if(!valid())return false
   while(valid()&&job.paused)await new Promise(resolve=>setTimeout(resolve,80))
   if(!valid())return false
   await reviewDraft(compiled,draft,job,valid)
   if(!valid())return false
   next.view=draft.view
   record.at=Date.now()
   job.close()
   apply(next)
   return true
 }

 let automaticQueue=Promise.resolve()
 function onImport(ids,alive,progress,initial=defaultGoal){
   const sourcesStamp=sources=>JSON.stringify(sources.map(n=>[
     n.id,n.title,n.body,n.revision,n.x,n.y,n.w,n.h,n.pages?.map(p=>p.text)
   ]))
   async function run(){
     const batches=[]
     for(let offset=0;offset<ids.length;offset+=8)batches.push({keys:ids.slice(offset,offset+8)})
     while(batches.length){
       const {keys,followup}=batches.shift()
       while(alive()&&active)await new Promise(resolve=>setTimeout(resolve,120))
       if(!alive())return
       const batch=keys.map(find)
       const before=sourcesStamp(batch)
       const project=state().project
       const task=followup?'上轮遗漏了这些资料。请从可读原文补充知识点，证据不足就提问。'+initial:initial
       const goal=project.strokes.length?task.slice(0,570)+' 画板已有手绘，只能移动新建卡片。':task
       const {aliases,canvas}=snapshot(project,batch,batch,goal)
       const job=controls(initial,keys,alive,progress)
       const valid=()=>alive()&&!job.cancelled
       const idle=async()=>{
         while(valid()&&(job.editing||modal.open||state().gesture||state().arranging||state().tour||document.hidden)){
           await new Promise(resolve=>setTimeout(resolve,120))
         }
         return valid()
       }
       job.say(followup?'星火 · 补充遗漏资料':'星火 · 规划','正在分析「'+batch[0].title.slice(0,28)+'」'+(batch.length>1?'等 '+batch.length+' 份资料':'')+'，梳理知识点和关系。')
       job.message('正在请求模型规划 '+batch.length+' 份资料')
       try{
         let result,busyRetries=0,retriedConnection=false
         while(!result){
           if(!valid())return
           ensure(before===sourcesStamp(keys.map(find)),'资料已编辑或移动，本批未应用')
           try{
             result=await Promise.race([post('/agent/plan',{goal,canvas}),job.stopped])
             if(!valid())return
           }catch(e){
             if(e.code==='busy'&&busyRetries<30){
               busyRetries++
               job.say('等待模型','上一轮还在处理，这批资料已排队。')
               job.message('上一轮推理仍在运行 · 排队中')
               await new Promise(resolve=>setTimeout(resolve,3000))
             }else if(['maas_timeout','maas_network'].includes(e.code)&&!retriedConnection){
               retriedConnection=true
               job.say('重新连接','正在重试本次规划。')
               job.message(e.message+' 正在自动重试一次…')
               await new Promise(resolve=>setTimeout(resolve,2000))
             }else throw e
           }
         }
         if(!await idle())return
         ensure(before===sourcesStamp(keys.map(find)),'资料已编辑或移动，本批未应用')
         const question=clarification(result.plan)
         if(question){
           job.edit(question)
           await idle()
           return
         }
         const compiled=compile({...api,project:state().project,aliases,canvas,result,goal})
         const cited=new Set(result.plan.actions.filter(a=>a.tool==='create_concept').map(a=>aliases.get(a.source)))
         const missing=keys.filter(id=>!cited.has(id))
         if(initial===defaultGoal&&missing.length){
           const retry=!followup&&keys.length>1
           const note=(retry?'安排补充规划':'未提炼出知识点')+' · '+missing.map(id=>find(id).title).join('、')
           compiled.record.summary+='\n'+note
           if(retry)batches.unshift({keys:missing,followup:true})
           else warn(note)
         }
         if(!await execute(compiled,job,alive))return
         progress('AI 规划完成 · '+(compiled.record.review||'已排版 '+compiled.changed.length+' 张'),true)
       }catch(e){
         if(valid()){
           job.close()
           const message='AI 规划未应用 · '+e.message
           progress(message,true)
           const retry=()=>{
             clearFailure()
             if(!alive()){warn('原资料已变化，请重新选取');return}
             onImport(keys,alive,progress,initial)
           }
           failed=true
           panel.replaceChildren(el('span',message),btn('重试本轮',retry,'aqua'),btn('关闭',clearFailure))
           panel.hidden=false
           document.body.classList.add('agent-working')
           return
         }
       }finally{job.close()}
     }
   }
   automaticQueue=automaticQueue.catch(()=>{}).then(run)
 }
 function start(initial='',ids=null){
   if(active){modal.close();active.edit();return}
   const {project,selected}=state()
   popup('AI 规划画板',true)
   const keys=ids||selected
   const scope=visible().filter(n=>!keys.length||keys.includes(n.id))
   const sources=scope.filter(n=>['source','note'].includes(n.kind)&&!n.planGroup)
   if(!sources.length||sources.length>8){
     modal.append(block('请导入或选中 1–8 份原始资料或笔记。拖入新文件后会自动规划。'),btn('返回幽灵菜单',actions));return
   }
   const input=el('textarea');input.id='plan-goal';input.maxLength=600
   input.value=initial||defaultGoal
   input.style.minHeight='76px'
   const context=el('div'),status=block(''),preview=el('section')
   status.setAttribute('role','status')
   function refresh(){
     const {canvas}=snapshot(project,sources,scope,input.value)
     context.replaceChildren(fold('查看发送内容 · '+sources.length+' 份资料及 '+(canvas.nodes.length-sources.length)+' 个关联对象',JSON.stringify(canvas,null,2)))
     preview.replaceChildren();status.textContent=''
   }
   const send=btn('发送并生成计划',async()=>{
     if(!input.value.trim()||send.disabled)return
     const goal=input.value.trim(),before=stamp()
     const {aliases,canvas}=snapshot(project,sources,scope,goal)
     preview.replaceChildren();send.disabled=true;input.readOnly=true
     status.textContent='正在等待 spark-x2.6-4b 返回操作计划…'
     try{
       const result=await post('/agent/plan',{goal,canvas})
       if(!modal.open||!send.isConnected||state().project!==project)return
       ensure(before===stamp(),'资料已变化，请重新打开规划窗口')
       const plan=result.plan
       status.textContent=(result.model||result.requested)+' · '+result.elapsed+' 秒 · 尚未修改画板'
       const question=clarification(plan)
       if(question){
         preview.append(block('幽灵想确认：'+question),btn('补充说明',()=>{
           input.value=(goal+'\n关于「'+question+'」的补充：').slice(0,550);refresh();input.focus()
         }));return
       }
       const compiled=compile({...api,project,aliases,canvas,result,goal})
       const {record,changed,links}=compiled
       const atPreview=stamp()
       const confirm=btn('确认执行 · 可整批撤销',async()=>{
         if(project!==state().project||atPreview!==stamp()||state().gesture||state().arranging){
           confirm.disabled=true;status.textContent='画板已变化，请重新规划。';return
         }
         confirm.disabled=true
         modal.close()
         const alive=()=>state().project.id===project.id&&sources.every(n=>find(n.id))
         const job=controls(goal,sources.map(n=>n.id),alive,warn)
         try{
           if(await execute(compiled,job,alive))warn('已执行 · 排版 '+changed.length+' 张，新增 '+links.length+' 条关系')
         }catch(e){warn(e.message)}finally{job.close()}
       },'prime')
       preview.append(block(record.summary),info('按下方顺序核对。新布局放在未移动卡片的右侧。'))
       record.steps.forEach((step,i)=>preview.append(block((i+1)+'. '+step.text)))
       preview.append(fold('查看模型原始计划',record.raw),confirm,btn('放弃计划',()=>modal.close()))
       send.textContent='重新生成'
     }catch(e){status.textContent='未执行 · '+e.message}
     finally{send.disabled=false;input.readOnly=false}
   },'prime')
   function stamp(){
     return JSON.stringify([project.nodes.map(n=>[n.id,n.title,n.body,n.x,n.y,n.w,n.h,n.revision,n.pages?.map(p=>p.text)]),project.edges,project.strokes.length,project.pendingReviews?.map(r=>r.id)])
   }
   input.oninput=refresh
   modal.append(info('星辰 MaaS · 只发送目标、标题、文字节选和布局关系。执行后会复核本轮知识点并生成自测题。图片使用 OCR，原图不上传。'),input,context,send,btn('取消',()=>modal.close()),status,preview)
   refresh()
 }
 return {command,start,onImport,history,interrupt}
}
