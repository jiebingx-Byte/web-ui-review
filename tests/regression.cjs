// Local fixtures only. Run with node tests/regression.cjs
const assert=require('node:assert/strict')
const path=require('node:path'),os=require('node:os')
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}))
const scan=require('../scripts/scan.cjs')
async function test(){
  const browser=await chromium.launch({channel:'chrome'})
  let count=0
  try{
    const p=await browser.newPage()
    for(const [width,height] of [[390,844],[1366,768],[1920,1080]]){
      await p.setViewportSize({width,height})
      const rows=n=>'<div>row</div>'.repeat(n)
      async function check(tag,style,body,want,mode){
        await p.setContent('<!doctype html><style>*{box-sizing:border-box;margin:0;padding:0}div,td{height:24px}table{border-collapse:collapse}#test{display:block;height:120px;width:240px;overflow:auto;'+style+'}</style><'+tag+' id="test">'+body+'</'+tag+'>')
        const result=await p.evaluate(scan,mode?[{selector:'#test',mode}]:[])
        assert.deepEqual(result.rows.map(x=>x.rule),want,tag+' '+style+' '+mode)
        count++
      }
      await check('section','',rows(2),[],'fit')
      await check('section','',rows(5),[],'auto')
      await check('section','',rows(10),[],'scroll')
      await p.evaluate(()=>document.querySelector('#test').replaceChildren(document.createTextNode('short')))
      const restored=await p.evaluate(scan,[{selector:'#test',mode:'auto'}])
      assert.equal(restored.containers[0].deltaY,0)
      assert.deepEqual(restored.rows,[])
      count++
      await check('aside','',rows(1)+'<section style="height:100%">'+rows(2)+'</section>',['scroll-empty'])
      await check('article','overflow:hidden',rows(10),['scroll-clipped'])
      await check('section','overflow:scroll',rows(1),['scroll-empty'])
      await check('section','overflow:clip',rows(10),['scroll-required'],'scroll')
      await check('aside','',rows(7),['scroll-fit'],'fit')
      await check('section','',rows(6)+'<section style="height:50px;overflow:auto">'+rows(8)+'</section>',['scroll-nested'])
      await check('section','','<table style="width:500px"><tr><td>wide</td></tr></table>',[])
      await check('dialog','',rows(8),[],'auto')
      await check('section','','<article style="width:30px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">long long long</article>',[])
    }
    console.log(count+' fixture checks passed')
  } finally {await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
