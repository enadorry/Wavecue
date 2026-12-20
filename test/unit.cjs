'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
function read(f){return fs.readFileSync('src/'+f,'utf8')}
const load=(file,name)=>new Function(read(file)+'\nreturn '+name)();
const C=load('core.js','Core')(),Art=load('visuals.js','Art'),Services=load('providers.js','Services');
const desk=read('desk.js'),html=read('desk.html');
new Function(desk);
const ids=[...html.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]);
assert.equal(new Set(ids).size,ids.length,'duplicate id');
for(const [,id] of desk.matchAll(/\$\('([a-zA-Z0-9]+)'\)/g))assert.ok(ids.includes(id),'missing '+id);
assert.deepEqual(C.midi([0x91,45,100]),{code:'N2/45',cc:false,value:100,press:true});
assert.equal(C.midi([0x90,60,0]).press,false);
assert.equal(C.midi([0x80,60,64]).press,false);
assert.equal(C.midi([0xb0,15,100]).cc,true);
assert.equal(C.midi([0xf8]),null);
assert.deepEqual(C.assign({foo:'mix',bar:'left'},'bar','mix'),{bar:'mix'});
for(const [x,step,want] of [[1.05,1,2],[1.01,1/3,4/3],[4,4,4],[7.91,4,8],[1.1,0,1.1]])assert.ok(Math.abs(C.quantize(x,step)-want)<1e-6);
assert.equal(C.quick('青色の高速トンネル').kind,0);
assert.equal(C.quick('赤い海').hue,356);
assert.equal(C.scene({kind:100,speed:-7}).speed,.15);
const graph={p:{class_type:'CLIPTextEncode',inputs:{text:'Art {{prompt}}'}},n:{class_type:'CLIPTextEncode',inputs:{text:'negative'}},i:{class_type:'LoadImage',inputs:{image:'{{image}}'}}};
assert.throws(()=>C.workflow({nodes:[]},'test'));
assert.throws(()=>C.workflow(graph,'test'));
const model=C.workflow(graph,'$&','still.png');
assert.equal(model.p.inputs.text,'Art $&');assert.equal(model.n.inputs.text,'negative');
assert.equal(model.i.inputs.image,'still.png');assert.equal(graph.i.inputs.image,'{{image}}');
assert.equal(C.findVideo({a:{gifs:[{filename:'v.webm'}]}}).filename,'v.webm');
assert.throws(()=>C.findVideo({a:{images:[{filename:'v.png'}]}}));
assert.throws(()=>C.falURL('https://queue.fal.run.evil.example/fal-ai/wan/requests/3'));
assert.throws(()=>C.falURL('http://v3.fal.media/movie.mp4',true));
assert.throws(()=>C.falURL('https://example.com',true));
const dummy={canvas:{width:1920,height:1080}};
let calls=0;
const ctx=new Proxy(dummy,{get(t,k){if(k in t)return t[k];return (...xs)=>{calls++;for(const x of xs)if(typeof x==='number')assert.ok(Number.isFinite(x));return {addColorStop(){}}}}});
for(let k=0;k<8;k++)for(const level of [0,.5,1])Art(ctx,C.scene({kind:k,density:56,hue:350}),10,level,level,level?new Uint8Array(1024):null);
assert.ok(calls>10000);
async function tests(){
  const run=(method)=>Services(C,method,async()=>{},()=>({image:true}),()=>'random');
  const none=run(()=>{throw Error('unexpected request')});
  await assert.rejects(()=>none({mode:'fal',prompt:'hello',key:'test'},()=>{}),/確認/);
  const llm=await run(async(url,data)=>{
    assert.ok(url.endsWith('/api/generate'));assert.equal(data.stream,false);
    return {response:JSON.stringify({kind:8,speed:20,density:3,pulse:1,hue:2})}
  })({mode:'ollama',model:'example',prompt:'light'},()=>{});
  assert.equal(llm.scene.kind,7);assert.equal(llm.scene.speed,3);
  const local=await run(async(url,data)=>{
    if(url.endsWith('/upload/image'))return {name:'seed.png'};
    if(url.endsWith('/prompt')){assert.equal(data.prompt.i.inputs.image,'seed.png');return {prompt_id:'abc'}}
    if(url.endsWith('/history/abc'))return {abc:{outputs:{v:{images:[{filename:'sample.mp4'}]}}}};
    assert.ok(url.includes('/view?filename=sample.mp4'));return 'ok';
  })({mode:'comfy',graph,prompt:'test',image:'fake'},()=>{});
  assert.equal(local.video,'ok');
  let tries=0;const result='https://queue.fal.run/fal-ai/wan/requests/abc';
  const cloud=await run(async(url,data,key,binary)=>{
    if(binary){assert.equal(key,'');return 'data'}
    assert.equal(key,'fake');
    if(data)return {response_url:result,status_url:result+'/status'};
    if(url===result+'/status')return {status:++tries>1?'COMPLETED':'IN_QUEUE'};
    assert.equal(url,result);return {video:{url:'https://v3.fal.media/movie.mp4'}};
  })({mode:'fal',prompt:'test',key:'fake',confirm:true},()=>{});
  assert.equal(tries,2);assert.equal(cloud.video,'data');
  console.log('PASS: DOM references, MIDI, beat sync, all 8 scenes, workflow substitution, three mocked AI integrations, external host checks');
}
tests().catch(e=>{console.error(e);process.exitCode=1});
