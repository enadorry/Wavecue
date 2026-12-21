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
  const badResponses=[];
  page.on('requestfailed',r=>{
    const error=r.failure()?.errorText;
    if(r.url().startsWith(url)&&error!=='net::ERR_ABORTED')badResponses.push(error+' '+r.url().slice(url.length));
  });
  page.on('response',r=>{if(r.status()>=400)badResponses.push(r.status()+' '+new URL(r.url()).pathname.replace(new URL(url).pathname,'/'))});
  await page.goto(url);
  await page.waitForSelector('#pad15');
  assert.equal(await page.locator('.pad').count(),16);
  await page.waitForTimeout(650);
  const pixels=()=>page.evaluate(()=>{
    const c=document.getElementById('screen'),p=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    let sum=0;for(let i=0;i<p.length;i+=4*193)sum+=p[i]+p[i+1]+p[i+2];return sum;
  });
  assert.ok(await pixels()>3000,'program blank');
  await require('./interface.cjs')(page);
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
  await key('g');await page.waitForSelector('#createPanel.floating');
  await page.fill('#prompt','青い星空');await page.click('#make');
  assert.ok((await page.locator('#job').textContent()).includes('追加'));
  await page.click('#hideCreate');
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
  await page.click('#showCreate');
  await page.selectOption('#mode','comfy');
  const graph={1:{class_type:'CLIPTextEncode',inputs:{text:'a tunnel'}},2:{class_type:'CLIPTextEncode',inputs:{text:'poor quality'}},3:{class_type:'LoadImage',inputs:{image:'reference.png'}}};
  await page.setInputFiles('#graph',{name:'test.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(graph))});
  await page.waitForSelector('#promptNode',{state:'visible'});
  assert.equal(await page.locator('#promptNode option').count(),3);
  assert.equal(await page.locator('#imageNode option').count(),2);
  await page.selectOption('#mode','quick');
  await page.click('#hideCreate');
  const wav=Buffer.alloc(44+44100*2*5);
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(44100,24);wav.writeUInt32LE(88200,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
  for(let i=0;i<(wav.length-44)/2;i++)wav.writeInt16LE(Math.round(31000*Math.sin(2*Math.PI*100*i/44100)),44+i*2);
  await page.selectOption('#source','file');
  const chooser=page.waitForEvent('filechooser');await page.click('#audioOn');
  await (await chooser).setFiles({name:'bass.wav',mimeType:'audio/wav',buffer:wav});
  await page.waitForFunction(()=>document.querySelector('#audioOn.on')&&document.getElementById('low').value>.54&&document.getElementById('high').value<.12,null,{timeout:8000});
  await page.click('#audioOff');
  console.log('PASS: audio input and 100 Hz FFT, ComfyUI API graph selectors');
  await page.click('#pad6');
  assert.equal(await page.textContent('#name0'),'test.webm');
  await page.selectOption('#duration','1');await page.click('#auto');
  await page.waitForFunction(()=>document.getElementById('mix').value==='100');
  await page.click('#left');
  await page.selectOption('#quant','1');await page.click('#pad8');
  await page.waitForFunction(()=>document.getElementById('pad8').getAttribute('aria-pressed')==='true');
  await page.selectOption('#quant','0');
  console.log('PASS: floating creation, automatic fade and beat-quantized cue');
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
  await require('./av.cjs')(page);
  for(const [width,height] of [[1366,768],[1000,730],[720,1050]]){
    await page.setViewportSize({width,height});
    await page.waitForTimeout(240);
    const layout=await page.evaluate(()=>({window:innerWidth,doc:document.documentElement.scrollWidth,pads:document.getElementById('pad15').getBoundingClientRect().bottom}));
    console.log('Layout',layout);
    assert.ok(layout.doc<=width+1);
    if(width===1366){
      await page.click('#perform');await page.waitForTimeout(180);
      const ok=await page.evaluate(()=>({pads:document.getElementById('pad15').getBoundingClientRect().bottom,bar:document.querySelector('footer').getBoundingClientRect().top}));
      console.log('Performance layout',ok);assert.ok(ok.pads<=ok.bar);
      await page.click('#perform');
    }
  }
  console.log('HTTP issues',badResponses);assert.deepEqual(badResponses,[]);
  assert.deepEqual(errors,[]);
  console.log('PASS: EXE boot, local request guards, Edge rendering, hotkeys, blackout, simulated MIDI, prompt, drop, WebM, set restore, output, recording, responsive width');
}
run().catch(async e=>{
  console.error(e.stack);process.exitCode=1;
  if(page)await page.screenshot({path:'preview-error.png',fullPage:true}).catch(()=>{});
}).finally(async()=>{if(browser)await browser.close();app.kill()});
