'use strict';
const {spawn}=require('node:child_process');
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const app=spawn('dist/Wavecue.exe',[],{windowsHide:true,env:{...process.env,WAVECUE_SMOKE:'1'}});
let browser,page;
async function run(){
  const url=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Launch timeout')),20000);
    let lines='';
    app.on('error',reject);app.stderr.on('data',s=>console.error(s.toString()));
    app.on('exit',code=>{clearTimeout(timer);reject(Error('Unexpected app exit '+code))});
    app.stdout.on('data',s=>{
      lines+=s.toString();const match=lines.match(/http:\/\/127\.0\.0\.1:47831\/[a-f0-9-]+\//);
      if(match){clearTimeout(timer);resolve(match[0])}
    });
  });
  assert.equal((await fetch(url+'start',{method:'POST'})).status,403);
  assert.equal((await fetch(url+'ping',{method:'POST',headers:{Origin:new URL(url).origin,'X-Wavecue':'1'}})).status,200);
  browser=await chromium.launch({channel:'msedge',headless:true});
  page=await browser.newPage({viewport:{width:1440,height:960},acceptDownloads:true});
  page.setDefaultTimeout(15000);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)});
  page.on('console',m=>{if(m.type()==='error')console.error(m.text().replaceAll(url,'[local]/'))});
  await page.addInitScript(()=>{
    const input={state:'connected',name:'Test controller'};
    window.sendTestMIDI=(...data)=>input.onmidimessage({data,target:input});
    Object.defineProperty(navigator,'requestMIDIAccess',{value:async()=>({inputs:new Map([['input',input]])})});
  });
  page.on('dialog',dialog=>dialog.accept());
  await page.goto(url);
  await page.waitForSelector('#pad15');
  assert.equal(await page.locator('.pad').count(),16);
  await page.waitForTimeout(650);
  const pixels=()=>page.evaluate(()=>{
    const c=document.getElementById('screen'),p=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    let sum=0;for(let i=0;i<p.length;i+=4*193)sum+=p[i]+p[i+1]+p[i+2];return sum;
  });
  assert.ok(await pixels()>3000,'program blank');
  await page.screenshot({path:'preview.png',fullPage:true});
  const key=code=>page.keyboard.press(code);
  await key('2');await key('w');
  assert.equal(await page.locator('#pad1').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('#pad9').getAttribute('aria-pressed'),'true');
  await key('ArrowRight');assert.equal(await page.inputValue('#mix'),'100');
  await key('Escape');await page.waitForTimeout(300);assert.equal(await pixels(),0);
  await key('Escape');await page.waitForTimeout(300);assert.ok(await pixels()>2000);
  await page.click('#midi');await page.click('#learn');await page.click('#pad2');
  await page.evaluate(()=>{window.sendTestMIDI(144,33,110);window.sendTestMIDI(144,33,100)});
  assert.equal(await page.locator('#pad2').getAttribute('aria-pressed'),'true');
  await page.click('#learn');await page.click('#mix');
  await page.evaluate(()=>{window.sendTestMIDI(176,45,32);window.sendTestMIDI(176,45,0)});
  assert.equal(await page.inputValue('#mix'),'0');
  await page.fill('#prompt','青い星空');await page.click('#make');
  assert.ok((await page.locator('#job').textContent()).includes('追加'));
  await page.click('#pad4');assert.ok((await page.locator('#name0').textContent()).includes('青い星空'));
  await page.evaluate(async()=>{
    const canvas=document.createElement('canvas');canvas.width=160;canvas.height=90;
    const ctx=canvas.getContext('2d');ctx.fillStyle='orange';ctx.fillRect(0,0,160,90);
    const png=await new Promise(ok=>canvas.toBlob(ok));
    const stream=canvas.captureStream(20),rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'}),chunks=[];
    const done=new Promise(ok=>rec.onstop=ok);
    rec.ondataavailable=e=>chunks.push(e.data);rec.start();
    for(let f=0;f<12;f++){ctx.fillStyle='rgb(60,60,'+f*18+')';ctx.fillRect(0,0,160,90);await new Promise(ok=>setTimeout(ok,70))}
    rec.stop();await done;stream.getTracks().forEach(t=>t.stop());
    const bag=new DataTransfer();
    bag.items.add(new File([png],'test.png',{type:'image/png'}));
    bag.items.add(new File(chunks,'test.webm',{type:'video/webm'}));
    window.dispatchEvent(new DragEvent('drop',{dataTransfer:bag}));
  });
  await page.waitForFunction(()=>document.getElementById('msg').textContent.startsWith('2 件'));
  await page.click('#pad6');
  assert.equal(await page.textContent('#name0'),'test.webm');
  await page.click('#save');await page.waitForFunction(()=>document.getElementById('msg').textContent.includes('保存しました'));
  await page.click('#pad0');await page.click('#restore');
  await page.waitForFunction(()=>document.getElementById('msg').textContent.includes('復元しました'));
  assert.equal(await page.textContent('#name0'),'test.webm');
  await page.selectOption('#size','960');
  const outPromise=page.waitForEvent('popup');
  await page.click('#output');const popup=await outPromise;
  await popup.waitForSelector('canvas');
  assert.equal(await popup.locator('button').count(),0);
  await popup.close();
  await page.click('#rec');await page.waitForTimeout(950);
  const download=page.waitForEvent('download');await page.click('#rec');
  assert.ok((await download).suggestedFilename().endsWith('.webm'));
  for(const [width,height] of [[1366,768],[1000,730],[720,1050]]){
    await page.setViewportSize({width,height});
    await page.waitForTimeout(240);
    const layout=await page.evaluate(()=>({window:innerWidth,doc:document.documentElement.scrollWidth,pads:document.getElementById('pad15').getBoundingClientRect().bottom}));
    console.log('Layout',layout);
    assert.ok(layout.doc<=width+1);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: EXE boot, local request guards, Edge rendering, hotkeys, blackout, simulated MIDI, prompt, drop, WebM, set restore, output, recording, responsive width');
}
run().catch(async e=>{
  console.error(e.stack);process.exitCode=1;
  if(page)await page.screenshot({path:'preview-error.png',fullPage:true}).catch(()=>{});
}).finally(async()=>{if(browser)await browser.close();app.kill()});
