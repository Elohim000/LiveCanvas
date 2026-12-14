import {node,link,topicKey} from './data.js'

export async function post(path,data){
 const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
 if(response.status===413)throw Error('资料超过 32 MB，请减少附件')
 if(response.status===404)throw Error('请重启 8766 上的 LiveCanvas 服务')
 const result=await response.json()
 if(!response.ok)throw Object.assign(Error(result.error||'读取失败'),{code:result.code})
 return result
}

export function documentText(n){
 return (n.pages||[]).map((p,i)=>p.text?'【'+(i+1)+'】'+p.text:'').filter(Boolean).join('\n')
}

export function modelInput(items,goal=''){
 const size=Math.floor(26000/items.length)
 return items.map(n=>{
   if(n.src)return {title:n.title,src:n.src,body:[n.body,documentText(n)&&'本地 OCR（可能有误，请对照原图）\n'+documentText(n)].filter(Boolean).join('\n').slice(0,size)}
   if(!n.pages)return {title:n.title,src:n.src,body:n.body.slice(0,size)}
   const note=n.body&&!/^((仅前 )?\d+ (页|段) · )/.test(n.body)?n.body.slice(0,500)+'\n':''
   const full=note+documentText(n)
   if(full.length<=size)return {title:n.title,src:'',body:full}
   const context=goal+' '+items.filter(x=>x!==n).map(x=>x.body+' '+documentText(x)).join(' ')
   const keywords=new Set([...topics(context),...goal.split(/[，。、？\s]+/).filter(s=>s.length>1)])
   const ranked=n.pages.map((p,i)=>({i,text:'【'+(i+1)+'】'+p.text,
     score:(/时不变/.test(context)&&/时不变系统|时不变性/.test(p.text)?12:0)+[...keywords].reduce((s,k)=>s+(p.text.includes(k)?Math.min(k.length,12):0),0)}))
   let left=size-note.length
   const pages=[]
   for(const p of ranked.sort((a,b)=>b.score-a.score||a.i-b.i)){
     if(left<12)break
     const text=p.text.slice(0,Math.min(left-1,Math.max(800,Math.floor(size/3))))
     pages.push({i:p.i,text});left-=text.length+1
   }
   return {title:n.title,src:'',body:note+pages.sort((a,b)=>a.i-b.i).map(p=>p.text).join('\n')}
 })
}

// Local links are literal references, never generated diagnoses.
const vocabulary='时不变 线性系统 因果性 稳定性 频率响应 差分方程 离散时间系统 傅里叶变换 卷积 单位采样响应 DTFT BIBO 拉格朗日中值定理 罗尔定理 费马定理 微分中值定理 泰勒公式 泰勒展开 导数 极限 可导 连续 极值 极小值 绝对值 单调性 定积分 不定积分 微分方程 矩阵 特征值 特征向量 线性无关 概率 随机变量 正态分布 方差 期望 置信区间 假设检验 线性回归 梯度下降 机器学习 神经网络 反向传播 注意力机制 深度学习 大语言模型 数据结构 时间复杂度 二叉树 操作系统 计算机网络 动量守恒 能量守恒 牛顿第二定律 电磁感应'.split(' ')
function topics(text){
 const terms=vocabulary.filter(k=>text.includes(k))
 const heads=[...text.matchAll(/(?:^|\n)(?:#{1,6}\s*|第[一二三四五六七八九十\d]+[章节]\s*|[0-9]+[.、]\s*|【)([^【】\n。！？]{2,24})/g)].map(m=>m[1].trim())
 return [...new Set([...terms,...heads].filter(t=>t.length>=2))]
}
export function indexSources(project,sources){
 const added=[],edges=[]
 const known=new Map(project.nodes.filter(n=>n.kind==='concept').map(n=>[topicKey(n.title),n]))
 const x=Math.max(...project.nodes.map(n=>n.x+n.w))+130
 const y=Math.min(...sources.map(n=>n.y))
 for(const n of sources){
   const pages=n.pages||[{text:n.body}]
   const full=pages.map(p=>p.text).join('\n')
   const candidates=topics(full)
   if(n.pages&&!candidates.length){
     for(const p of pages){
       const heading=p.text.split('\n')[0].trim()
       if(heading.length>=3&&heading.length<=28&&!/^[\d\W]+$/.test(heading))candidates.push(heading)
     }
   }
   for(const name of [...new Set(candidates)].slice(0,5)){
     const page=pages.findIndex(p=>p.text.includes(name))
     if(page===-1)continue
     let topic=known.get(topicKey(name))
     if(!topic){
       if(added.length>=16)continue
       const line=pages[page].text.split('\n').find(l=>l.includes(name)&&!l.includes('�'))||('第 '+(page+1)+' 页 · '+name)
       topic=node(name,line.slice(0,160),'concept')
       topic.literal=true
       topic.x=x+Math.floor(added.length/4)*335;topic.y=y+added.length%4*220
       known.set(topicKey(name),topic);added.push(topic)
     }
     if(topic.refs.includes(n.id))continue
     topic.refs.push(n.id)
     const label=n.src?'OCR 提及':n.pages?'第 '+(page+1)+(n.format==='docx'?' 段':' 页'):'原文提及'
     edges.push(link(n.id,topic.id,label))
   }
 }
 project.nodes.push(...added);project.edges.push(...edges)
 return {added,edges}
}

// Include scanned evidence alongside imperfect OCR without changing the S-number mapping.
export async function withScans(items,docs){
 return Promise.all(docs.map(async(d,i)=>{
   const scanned=(items[i].pages||[]).map((p,j)=>({...p,num:j+1})).filter(p=>p.ocr&&p.preview).slice(0,3)
   if(!scanned.length||d.src)return d
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
   const images=await Promise.all(scanned.map(async p=>{const img=new Image();img.src=p.preview;await img.decode();return img}))
   const w=Math.max(...images.map(img=>img.width))
   canvas.width=w*images.length;canvas.height=Math.max(...images.map(img=>img.height))+36
   ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#17233a';ctx.font='22px sans-serif'
   images.forEach((img,j)=>{ctx.fillText('PDF · '+scanned[j].num,j*w+16,26);ctx.drawImage(img,j*w,36)})
   return {...d,src:canvas.toDataURL('image/jpeg',.9),body:'附扫描页原图。下方 OCR 可能有误，quote 请用连续文字，公式无法辨认时注明。\n'+d.body}
 }))
}

export async function autoAnalyze(items,alive,progress,goal=''){
 const config=await post('/analysis/ready',{})
 if(!alive())return
 if(config.agent==='offline'&&!config.model)return null
 if(items.length>8)throw Error('本地整理完成 · 单次模型核对限 8 份')
 const docs=await withScans(items,modelInput(items,goal))
 if(!alive())return
 if(goal)docs[0].goal=goal
 if(config.agent==='offline'){
   progress('讯飞开放平台正在核对资料')
   return {result:await post('/analysis/public',{items:docs,model:config.model}),origin:'讯飞开放平台 · '+config.model}
 }
 const {key}=await post('/mcp/auto',docs)
 try{
   let failures=0
   for(let i=0;i<570&&alive();i++){
     let r
     try{r=await post('/mcp/check',{key});failures=0}
     catch(e){
       if(!(e instanceof TypeError)||++failures>4)throw e
       progress('本地服务连接中断 · 正在恢复 '+failures+'/4')
       await new Promise(resolve=>setTimeout(resolve,1500));continue
     }
     if(!alive())return
     if(r.state==='done')return {result:r.result,origin:'AStudio MCP'}
     const state=r.queued?(i>35?'仍在排队 · 请确认 AStudio 正在等待下一批':'等待 AStudio 接收'):
       r.read===items.length?'已读取全部资料 · 等待模型提交':'AStudio 已读取 '+r.read+' / '+items.length+' 份'
     progress(state,r.seen||[])
     await new Promise(resolve=>setTimeout(resolve,1000))
   }
   if(alive())throw Error('MCP 等待超时 · 本地整理已保留')
 }finally{post('/mcp/cancel',{key}).catch(()=>{})}
}
