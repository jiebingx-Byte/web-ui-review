// Runs inside an isolated test page. Coordinates use CSS pixels.
module.exports = function scan(expected=[]){
  const containers=[], seen=new Map(), required=new Map()
  for(const {selector,mode='auto'} of expected){
    const matches=document.querySelectorAll(selector)
    if(matches.length!==1 || !['fit','scroll','auto'].includes(mode) || required.has(matches[0]))
      throw Error('滚动检查需要唯一容器和 auto、fit 或 scroll')
    required.set(matches[0],mode)
  }
  const rows=[], vw=document.documentElement.clientWidth
  const rect=e=>{let {x,y,width:w,height:h}=e.getBoundingClientRect()
    return [x+scrollX,y+scrollY,w,h].map(Math.round)}
  function path(e){
    const p=[]
    while(e && e!==document.body && p.length<5){
      if(e.id && /^[\w-]+$/.test(e.id) && !/\d{7}/.test(e.id)){p.unshift('#'+CSS.escape(e.id));break}
      p.unshift(e.localName+':nth-child('+([...e.parentElement.children].indexOf(e)+1)+')')
      e=e.parentElement
    }
    return p.join(' > ')||'body'
  }
  function add(e,rule,title,detail,level='P2'){
    rows.push({rule,title,detail,level,target:path(e),box:rect(e)})
  }
  const root=document.scrollingElement||document.documentElement
  const overflow=root.scrollWidth-vw
  let edge=null
  const modal=document.querySelector('dialog:modal')
  // Estimate the bottom of rendered content, ignoring empty layout wrappers.
  function lastContent(container,top){
    let end=null, count=0
    const stack=[...container.children]
    while(stack.length){
      if(++count>3000)return null
      const item=stack.pop(), style=getComputedStyle(item)
      if(style.display==='none'||style.position==='fixed'||style.visibility==='hidden')continue
      if(item.children.length && !['auto','scroll','hidden','clip'].includes(style.overflowY)){
        for(const child of item.children)stack.push(child)
      }
      if(!item.getClientRects().length)continue
      if(!item.matches('button,input,select,textarea,img,svg,video,canvas,iframe,[contenteditable]') &&
        ![...item.childNodes].some(n=>n.nodeType===3 && n.textContent.trim()) &&
        !(item.scrollHeight>item.clientHeight && style.overflowY!=='visible'))continue
      const bottom=item.getBoundingClientRect().bottom-top-container.clientTop+container.scrollTop
      end=Math.max(end??bottom,bottom)
    }
    return end
  }
  function unclipped(e){
    for(let a=e.parentElement;a && a!==document.body;a=a.parentElement)
      if(getComputedStyle(a).overflowX!=='visible')return false
    return true
  }
  for(const e of document.body.querySelectorAll('*')){
    const b=e.getBoundingClientRect(),s=getComputedStyle(e)
    if(!b.width||!b.height||s.visibility!=='visible'||!e.checkVisibility({checkOpacity:true}))continue
    if(overflow>2 && b.right>vw+2 && unclipped(e) && (!edge || b.right>edge.getBoundingClientRect().right))edge=e
    if(modal && !modal.contains(e))continue
    const clipped=['hidden','clip'].includes(s.overflowY) && e.scrollHeight>e.clientHeight+2 &&
      e.childElementCount && s.webkitLineClamp==='none' && s.textOverflow!=='ellipsis' &&
      !e.matches('[aria-hidden=true], [inert], [hidden]') && e.clientHeight>0
    if(e instanceof HTMLElement && (required.has(e)||clipped||['auto','scroll','overlay'].includes(s.overflowY))){
      const dy=e.scrollHeight-e.clientHeight, canScroll=dy>0 && ['auto','scroll','overlay'].includes(s.overflowY)
      const gutter=Math.max(0,Math.round(e.offsetWidth-e.clientWidth-parseFloat(s.borderLeftWidth)-parseFloat(s.borderRightWidth)))
      const end=lastContent(e,b.top)
      const gap=end===null?null:Math.round(e.clientHeight-end)
      const mode=required.get(e)
      containers.push({target:path(e),mode,deltaY:dy,overflowX:s.overflowX,overflowY:s.overflowY,
        scrollWidth:e.scrollWidth,clientWidth:e.clientWidth,scrollHeight:e.scrollHeight,clientHeight:e.clientHeight,
        gutter,itemBottomGap:gap,canScroll})
      seen.set(e,canScroll)
      const info='可用高 '+e.clientHeight+'px，滚动高 '+e.scrollHeight+'px，overflow-y '+s.overflowY+'，槽宽 '+gutter+'px'
      if(mode==='fit' && (dy>0||s.overflowY==='scroll'))
        add(e,'scroll-fit','短内容容器出现溢出或强制滚动条',info)
      else if(mode==='scroll' && !canScroll)
        add(e,'scroll-required','未形成预期的纵向滚动，请核对数据与末项可达性',info)
      else if((!mode || mode==='auto') && dy>2 && !canScroll && (mode || (clipped && gap!==null && gap < -2)))
        add(e,'scroll-clipped','内容超出但容器不能直接纵向滚动',info+'，请核对末项或替代入口')
      else if((!mode || mode==='auto') && ((s.overflowY==='scroll' && dy<=0) || (canScroll && gap>8)))
        add(e,'scroll-empty','疑似多余的纵向滚动条',info+(gap===null?'':'，已识别内容下方剩余 '+gap+'px'))
      if(canScroll)for(let a=e.parentElement;a;a=a.parentElement){
        if(seen.get(a)){add(e,'scroll-nested','父子容器均可纵向滚动',info+'，外层 '+path(a));break}
      }
    }
    if(e.matches('img') && e.complete && !e.naturalWidth && (e.currentSrc||e.getAttribute('src')))
      add(e,'image','图片加载失败','图片有可见尺寸，解码宽度为 0')
    if(e instanceof HTMLElement && s.textOverflow!=='ellipsis' && s.webkitLineClamp==='none' && !e.matches('input,select,textarea') &&
        [...e.childNodes].some(n=>n.nodeType===3 && n.textContent.trim())){
      const dx=e.scrollWidth-e.clientWidth,dy=e.scrollHeight-e.clientHeight
      if((dx>2 && ['hidden','clip'].includes(s.overflowX))||(dy>2 && ['hidden','clip'].includes(s.overflowY)))
        add(e,'clip','文字可能被裁切','超出容器宽 '+Math.max(0,dx)+'px，高 '+Math.max(0,dy)+'px')
    }
    if(e.matches('button,a[href],input,select,textarea,[role=button]')&&!e.matches(':disabled,[aria-disabled=true]') &&
       s.pointerEvents!=='none' && b.left>=0 && b.right<=vw && b.top>=0 && b.bottom<=innerHeight){
      const hits=[.2,.5,.8].map(k=>document.elementFromPoint(b.left+b.width*k,b.top+b.height/2))
      if(hits.every(h=>h && !e.contains(h) && !h.contains(e)))
        add(e,'cover','控件可能被遮挡','三个采样点均无法命中，中心点命中 '+path(hits[1]),'P1')
    }
  }
  if(!modal && overflow>2)add(edge||document.body,'overflow','页面出现横向溢出','文档比可用视口宽 '+overflow+'px，框选为候选元素','P1')
  for(const e of required.keys())if(!seen.has(e))throw Error('滚动检查容器不可见或不在当前弹窗内')
  return {rows,containers}
}
