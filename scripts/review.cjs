const fs=require('node:fs'),p=require('node:path'),os=require('node:os')
const read=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''))
const save=(f,obj)=>fs.writeFileSync(f,JSON.stringify(obj,null,2))
function dep(name){return require(require.resolve(name,{paths:[__dirname,p.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}))}
const sharp=dep('sharp')
const esc=t=>String(t??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
async function collect(config,out){
  const cfg=read(config)
  if(!/^(https?:\/\/|file:\/\/\/)/i.test(cfg.url))throw Error('需要完整网址或 file:/// 地址')
  if(!cfg.name || !cfg.ready || !cfg.sizes?.length || cfg.sizes.some(pair=>pair.length!==2 || !pair.every(n=>Number.isInteger(n)&&n>0)) || new Set(cfg.sizes.map(String)).size!==cfg.sizes.length)throw Error('填写 name、ready 和不重复的 sizes')
  const url=new URL(cfg.url)
  if(url.username||url.password)throw Error('禁止包含凭据')
  fs.mkdirSync(p.dirname(out),{recursive:true})
  fs.mkdirSync(out)
  process.env.TEMP=process.env.TMP=process.env.TMPDIR=out
  const data={name:cfg.name||'网页验收',date:new Date().toLocaleString('zh-CN'),views:[],issues:[]}
  fs.copyFileSync(config,p.join(out,'config.json'))
  const browser=await dep('playwright').chromium.launch({channel:cfg.channel||'chrome',headless:true})
  try{
    for(const [width,height] of cfg.sizes){
      const page=await browser.newPage({viewport:{width,height},locale:cfg.locale||'zh-CN',reducedMotion:'reduce'})
      page.setDefaultTimeout(6000)
      const errors=new Set()
      page.on('pageerror',e=>errors.add('JS '+e.name))
      page.on('console',m=>{if(m.type()==='error'||(m.type()==='warning'&&/warn|error|exception/i.test(m.text())))errors.add('Console '+m.type())})
      page.on('response',r=>{if(r.status()>=400)errors.add(r.request().resourceType()+' HTTP '+r.status())})
      page.on('requestfailed',r=>errors.add(r.resourceType()+' '+r.failure()?.errorText))
      let failed=false
      for(const [i,state] of [{name:'初始页面'},...(cfg.steps||[])].entries()){
        const id=width+'x'+height+'-'+i, view={id,name:state.name||state.action,checks:{}}
        data.views.push(view)
        if(failed){view.block='前置步骤失败';continue}
        try{
          if(!i){
            const res=await page.goto(cfg.url,{waitUntil:'domcontentloaded',timeout:20000})
            if(res && !res.ok())throw Error('HTTP '+res.status())
          }else{
            if(!['hover','focus','click','fill','press','scrollIntoViewIfNeeded'].includes(state.action))throw Error('未知操作')
            const loc=page.locator(state.selector)
            if(['fill','press'].includes(state.action))await loc[state.action](state.value)
            else await loc[state.action]()
          }
          const expect=i?state.expect:cfg.ready
          if(expect)await page.locator(expect).waitFor({state:state.hidden?'hidden':'visible'})
          await page.evaluate(()=>Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,3000))]))
          await page.waitForTimeout(cfg.settle??350)
          if(!await page.locator('body').evaluate(e=>!!e.innerText.trim()||!!e.querySelector('img,svg,canvas,input,iframe')))view.block='疑似空白页面'
          const expected=state.scrollChecks??cfg.scrollChecks??[]
          const {rows,containers}=await page.evaluate(require('./scan.cjs'),expected)
          view.containers=containers
          if(expected.length || containers.some(c=>c.canScroll) || rows.some(r=>r.rule.startsWith('scroll-')))
            view.checks['滚动与末项可达性']=''
          if(errors.size)rows.push({rule:'runtime',title:'运行时或请求异常',detail:[...errors].join(' · '),level:'P2',target:'浏览器'})
          errors.clear()
          await page.screenshot({path:p.join(out,id+'.png'),fullPage:true,animations:'disabled',mask:(cfg.mask||[]).map(s=>page.locator(s))})
          view.image=true
          for(const row of rows)data.issues.push({...row,id:data.issues.length+1,view:id,status:'待复核'})
        }catch(e){view.block=e.name+' · 页面加载、操作或断言失败';failed=true;console.error(id,e.message.split('\n')[0].split(' at http')[0])}
      }
      await page.close()
      save(p.join(out,'issues.json'),data)
    }
  }finally{await browser.close()}
  await report(out)
}
async function report(out,base){
  const data=read(p.join(out,'issues.json')),items=data.issues
  const checks=['目标页面','视觉布局','交互','运行异常']
  const missing=[...(data.unverified||[])],old=base?read(p.join(base,'issues.json')):null
  if(!data.views.length || new Set(data.views.map(v=>v.id)).size!==data.views.length)throw Error('没有视口记录')
  if(old && JSON.stringify(read(p.join(out,'config.json')))!==JSON.stringify(read(p.join(base,'config.json'))))throw Error('复测配置不一致')
  const plan=p.join(out,'config.json')
  if(fs.existsSync(plan)){
    const cfg=read(plan)
    for(const [w,h] of cfg.sizes||[])for(const [i,step] of [{},...(cfg.steps||[])].entries()){
      const id=w+'x'+h+'-'+i, v=data.views.find(v=>v.id===id)
      if(!v)missing.push(id+' 缺少计划视图')
      else if((step.scrollChecks??cfg.scrollChecks)?.length && !v.containers?.some(c=>c.mode))
        missing.push(id+' 缺少专项容器数据')
    }
  }
  const ids=new Set()
  for(const item of items){
    if(!Number.isInteger(item.id)||ids.has(item.id)||!data.views.some(v=>v.id===item.view)||!/^P[0-3]$/.test(item.level)||!['待复核','确认','排除','建议'].includes(item.status))throw Error('检查问题编号、视图、等级或状态')
    ids.add(item.id)
    if(item.box && (!Array.isArray(item.box)||item.box.length!==4||!item.box.every(Number.isFinite)))throw Error('标注坐标无效')
    if(item.status==='待复核'||!item.note)missing.push('#'+item.id+' 需复核并记录依据')
  }
  const active=items.filter(x=>x.status==='确认')
  const blocks=active.some(x=>['P0','P1'].includes(x.level))
  let gallery=''
  for(const v of data.views){
    if(!/^\d+x\d+-\d+$/.test(v.id))throw Error('视图编号无效')
    if(v.block||!v.image)missing.push(v.id+' '+(v.block||'缺截图'))
    for(const key of checks)if(!v.checks?.[key]?.trim())missing.push(v.id+' '+key)
    if((v.containers?.some(c=>c.mode||c.canScroll)||Object.hasOwn(v.checks||{},'滚动与末项可达性'))&&!v.checks?.['滚动与末项可达性']?.trim())missing.push(v.id+' 滚动与末项可达性')
    const group=items.filter(x=>x.view===v.id && x.status!=='排除')
    const file=v.id+'.png',marked=v.id+'-marked.png'
    if(v.image){
      const img=sharp(p.join(out,file)),{width,height}=await img.metadata()
      const boxes=group.filter(x=>x.box).map(({id,box:[a,b,w,h]})=>{
        const x=Math.max(2,Math.min(width-4,a)),y=Math.max(2,Math.min(height-4,b))
        const l=Math.min(width-41,x),t=Math.max(0,y-23)
        return '<rect x="'+x+'" y="'+y+'" width="'+Math.max(1,Math.min(width-2-x,+w))+'" height="'+Math.max(1,Math.min(height-2-y,+h))+'" stroke="#e33142" stroke-width="3" fill="none"/><rect x="'+l+'" y="'+t+'" width="40" height="23" rx="4" fill="#e33142"/><text x="'+(l+5)+'" y="'+(t+17)+'" font-size="15" fill="white">#'+id+'</text>'
      }).join('')
      await img.composite([{input:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'">'+boxes+'</svg>')}]).png().toFile(p.join(out,marked))
    }
    const pic=(url,label)=>'<a href="'+url+'">'+label+'<img loading="lazy" src="'+url+'"></a>'
    gallery+='<article id="v'+v.id+'"><b>'+v.id+'　'+esc(v.name)+'</b><p>'+esc(v.block||group.length+' 条记录')+'</p><section>'+
      (old?.views.some(o=>o.id===v.id&&o.image)?pic('before/'+file,'修复前'):'')+(v.image?pic(marked,base?'复测标注':'标注截图')+pic(file,'原图'):'')+'</section>'+
      (v.containers?.length?'<details><summary>滚动容器尺寸（可用高度 / 滚动高度）</summary>'+v.containers.map(c=>'<p>'+esc(c.target)+' · '+esc(c.mode||'自动发现')+' · '+esc(c.clientHeight)+' / '+esc(c.scrollHeight)+' px · '+esc(c.overflowY)+'</p>').join('')+'</details>':'')+
      Object.entries(v.checks||{}).map(([k,t])=>'<p>'+esc(k)+'　'+esc(t)+'</p>').join('')+'</article>'
  }
  let diff=''
  const compared=new Map()
  if(old){
    fs.mkdirSync(p.join(out,'before'),{recursive:true})
    for(const v of old.views)if(v.image&&/^\d+x\d+-\d+$/.test(v.id))fs.copyFileSync(p.join(base,v.id+'.png'),p.join(out,'before',v.id+'.png'))
    for(const x of old.issues.filter(i=>i.status==='确认')){
      const note=data.retest?.[x.id]
      if(!/^已修复.{2,}/.test(note||'') && !items.some(i=>i.previous===x.id && i.status==='确认' && note))missing.push('原 #'+x.id+' 待复测确认')
      const key=(x.group||x.id)+' '+(note||'')
      if(!compared.has(key))compared.set(key,{title:x.title,note,ids:[]})
      compared.get(key).ids.push(x.id)
    }
  }
  for(const g of compared.values())diff+='\n- 原 #'+g.ids.join(', #')+' '+g.title+' — '+(g.note||'待人工核对')
  const groups=Object.values(Object.groupBy(items,x=>JSON.stringify([x.status,x.level,x.group||x.id])))
  const result=blocks?'未通过':missing.length?'验证不完整':active.some(x=>x.level==='P2')?'有条件通过':'通过'
  const summary='已确认 '+new Set(active.map(x=>x.group||x.id)).size+' 项（'+active.length+' 条记录）'+'　待复核 '+items.filter(x=>x.status==='待复核').length+'　建议 '+items.filter(x=>x.status==='建议').length+'　排除 '+items.filter(x=>x.status==='排除').length
  const describe=x=>'#'+x.id+' '+x.level+' · '+x.status+' · '+x.title
  const body=x=>[x.view,x.target,x.detail,x.note,x.fix].filter(Boolean).join(' ｜ ')
  const md='# '+data.name+' · '+result+'\n\n'+data.date+'　'+summary+'\n\n'+items.map(x=>'## '+describe(x)+'\n\n'+body(x)).join('\n\n')+'\n\n## 待验证\n'+missing.join('\n\n')+'\n\n## 复测\n'+diff+'\n\n'+data.views.map(v=>'### '+v.id+' '+v.name+'\n\n'+Object.entries(v.checks).map(([k,t])=>k+'　'+t).join('\n\n')+(v.image?'\n\n[查看标注]('+v.id+'-marked.png)':'')).join('\n\n')
  fs.writeFileSync(p.join(out,'report.md'),md)
  const html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>UI 验收报告</title><style>body{margin:auto;max-width:1120px;padding:4vw;background:#f3f6fa;color:#172945;font:15px/1.7 system-ui;overflow-wrap:anywhere}header,article{background:white;border-radius:14px;padding:22px;margin:14px 0}header{background:#122c49;color:white}h1{font-size:26px;margin:6px 0}h2{margin:32px 0 8px}small{color:#99dace}a{color:#1167ba;text-decoration:none}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:16px}img{width:100%;display:block;border:1px solid #dde5ee;margin-top:8px}p{color:#51627a;margin:6px 0}pre{white-space:pre-wrap;font:inherit}.P0,.P1{border-left:5px solid #d63e45}.P2{border-left:5px solid #e7a32d}.P3{border-left:5px solid #2285d5}select{padding:6px;border-radius:6px}</style><header><small>UI REVIEW　/　01　　 '+esc(data.date)+'</small><h1>'+esc(data.name)+'　·　'+result+'</h1>'+summary+'</header>'+
    (missing.length?'<details open><summary>待验证 ('+missing.length+')</summary>'+missing.map(esc).join('　/　')+'</details>':'')+
    (diff?'<h2>复测记录</h2><pre>'+esc(diff)+'</pre>':'')+
    '<h2>问题清单　<select onchange="document.querySelectorAll(\x27[data-level]\x27).forEach(e=>e.hidden=!!this.value && e.dataset.level!==this.value)"><option value="">全部等级</option><option>P0</option><option>P1</option><option>P2</option><option>P3</option></select></h2>'+
    groups.map(([x,...rest])=>'<article data-level="'+x.level+'" class="'+x.level+'"><a href="#v'+x.view+'"><b>'+esc(describe(x))+'</b></a><p>'+esc(body(x))+'</p>'+rest.map(i=>'<a href="#v'+i.view+'"> #'+i.id+' · '+i.view+'　</a>').join('')+'</article>').join('')+'<h2>页面证据</h2>'+gallery+'</html>'
  fs.writeFileSync(p.join(out,'report.html'),html)
  console.log(result,summary,p.join(out,'report.html'))
}
const [mode,a,b]=process.argv.slice(2)
if(mode==='scan'&&a&&b)collect(a,p.resolve(b)).catch(fail)
else if(mode==='report'&&a)report(p.resolve(a),b&&p.resolve(b)).catch(fail)
else fail(Error('node review.cjs scan config.json 新目录 | report 目录 [原始目录]'))
function fail(e){console.error(e.message);process.exitCode=1}
