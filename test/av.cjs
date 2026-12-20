'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');

module.exports=async function verifyAV(page){
  // Use two unmistakably different tones. Nothing comes from the host's devices.
  await page.evaluate(async()=>{
    const ctx=new AudioContext({sampleRate:48000});
    await ctx.resume();
    const osc=ctx.createOscillator(),dest=ctx.createMediaStreamDestination();
    osc.frequency.value=100;osc.connect(dest);osc.start();
    const canvas=document.createElement('canvas');canvas.width=224;canvas.height=126;
    const g=canvas.getContext('2d'),stream=canvas.captureStream(24);
    stream.addTrack(dest.stream.getAudioTracks()[0]);
    const rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8,opus'}),parts=[];
    const done=new Promise(ok=>rec.onstop=ok);
    rec.ondataavailable=e=>parts.push(e.data);rec.start();
    for(let i=0;i<44;i++){
      g.fillStyle='#16bf77';g.fillRect(0,0,224,126);
      g.fillStyle='#103539';g.fillRect((i*6)%224,0,10,126);
      await new Promise(ok=>setTimeout(ok,60));
    }
    rec.stop();await done;stream.getTracks().forEach(t=>t.stop());osc.stop();await ctx.close();
    const samples=48000*9;
    const data=new ArrayBuffer(44+2*samples),view=new DataView(data);
    const ascii=(i,s)=>[...s].forEach((c,j)=>view.setUint8(i+j,c.charCodeAt(0)));
    const word=(i,v)=>view.setUint16(i,v,true),dword=(i,v)=>view.setUint32(i,v,true);
    ascii(0,'RIFF');dword(4,36+samples*2);ascii(8,'WAVEfmt ');dword(16,16);
    word(20,1);word(22,1);dword(24,48000);dword(28,96000);word(32,2);word(34,16);
    ascii(36,'data');dword(40,2*samples);
    for(let i=0;i<samples;i++)view.setInt16(44+i*2,Math.round(19000*Math.sin(2*Math.PI*5000*i/48000)),true);
    window.testClip=new File(parts,'green.webm',{type:'video/webm'});
    window.testSong=new File([data],'high.wav',{type:'audio/wav'});
    window.dropFiles=(id,...files)=>{
      const bag=new DataTransfer();files.forEach(f=>bag.items.add(f));
      const el=id?document.getElementById(id):window;
      el.dispatchEvent(new DragEvent('drop',{dataTransfer:bag,bubbles:true,cancelable:true}));
    };
    dropFiles('pad7',testClip);
  });
  await page.waitForFunction(()=>document.querySelector('#pad7 .lab').textContent==='green.webm');
  await page.click('#left');await page.click('#pad7');
  const expectSignal=async mode=>{
    await page.waitForFunction(m=>{
      const l=document.getElementById('low').value,h=document.getElementById('high').value;
      if(m==='bass')return l>.54&&h<.035;
      if(m==='pair')return l<.08&&h>.075;
      if(m==='both')return l>.54&&h>.075;
      if(m==='silent')return l<.06&&h<.03;
    },mode,{timeout:6500});
  };
  await expectSignal('bass');
  await page.evaluate(()=>dropFiles('pad12',testSong,testClip));
  await page.waitForSelector('#pad12.paired');
  await page.click('#pad12');await page.waitForTimeout(300);await expectSignal('bass');
  await page.evaluate(()=>{const f=document.getElementById('mix');f.value='50';f.dispatchEvent(new Event('input'))});
  await expectSignal('both');
  await page.click('#right');await expectSignal('pair');
  await page.click('#mute1');await expectSignal('silent');
  await page.click('#mute1');await expectSignal('pair');
  await page.click('#pause1');await expectSignal('silent');
  assert.equal(await page.getAttribute('#pause1','aria-pressed'),'true');
  await page.click('#pause1');await expectSignal('pair');
  await page.keyboard.press('m');await expectSignal('silent');await page.keyboard.press('m');await expectSignal('pair');
  await page.click('#save');await page.waitForFunction(()=>document.getElementById('msg').textContent.includes('保存しました'));
  await page.click('#pad8');await page.click('#restore');
  await page.waitForFunction(()=>document.getElementById('msg').textContent.includes('復元しました'));
  assert.equal(await page.textContent('#track1'),'♫ high.wav');await expectSignal('pair');
  console.log('PASS: embedded audio, paired replacement, A/B crossfade, pause/resume, deck and master mutes, paired set restore');

  await page.click('#left');
  await page.evaluate(()=>dropFiles(null,testSong));
  await expectSignal('both');
  const t=await page.evaluate(()=>document.getElementById('music').currentTime);
  await page.click('#pad0');await page.waitForTimeout(250);
  assert.ok(await page.evaluate(()=>document.getElementById('music').currentTime)>t,'BGM lost its position');
  await page.click('#pad7');await expectSignal('both');
  await page.click('#rec');await page.waitForTimeout(1650);
  const result=page.waitForEvent('download');await page.click('#rec');
  const movie=await fs.readFile(await (await result).path());
  assert.ok(movie.length>3500,'empty recording');
  // Decode the exported WebM independently and check for both original tones.
  const analysis=await page.evaluate(async b64=>{
    const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
    const url=URL.createObjectURL(new Blob([bytes],{type:'video/webm'}));
    const v=document.createElement('video');v.src=url;
    const ctx=new AudioContext(),meter=ctx.createAnalyser();meter.fftSize=4096;meter.smoothingTimeConstant=0;
    ctx.createMediaElementSource(v).connect(meter);
    await ctx.resume();await v.play();
    const data=new Uint8Array(meter.frequencyBinCount),peaks=[0,0];
    for(let i=0;i<15&&!v.ended;i++){
      await new Promise(ok=>setTimeout(ok,60));meter.getByteFrequencyData(data);
      [100,5000].forEach((hz,k)=>{
        const idx=Math.round(hz*meter.fftSize/ctx.sampleRate);
        peaks[k]=Math.max(peaks[k],...data.slice(idx-2,idx+3));
      });
    }
    const result={width:v.videoWidth,height:v.videoHeight,peaks};
    v.pause();await ctx.close();URL.revokeObjectURL(url);return result;
  },movie.toString('base64'));
  console.log('Decoded export',analysis);
  assert.equal(analysis.width,960);assert.equal(analysis.height,540);
  assert.ok(analysis.peaks.every(x=>x>130),'missing tone in recorded audio');
  await page.click('#endMusic');await expectSignal('bass');
  await page.evaluate(()=>dropFiles('pad7',testSong));
  await page.waitForSelector('#pad7.paired');await expectSignal('pair');
  await page.click('#pad7',{button:'right'});await page.getByText('曲を外す',{exact:false}).click();
  await expectSignal('bass');
  console.log('PASS: continuous BGM, recorded embedded track + independent BGM, add/remove soundtrack on a live pad');
};
