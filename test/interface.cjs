'use strict';
const assert=require('node:assert/strict');
module.exports=async function checkUI(page){

  async function checkRender(kind){
    const sample=await page.screenshot({type:'jpeg',quality:60,fullPage:false});
    if(process.env.CI)for(const line of sample.toString('base64').match(/.{1,3500}/g))console.log('RENDER'+kind+' '+line);
  }
  const theme=()=>page.getAttribute('html','data-theme');
  const assertPads=async()=>{
    const metrics=await page.evaluate(()=>{
      const pads=document.getElementById('pad15').getBoundingClientRect();
      const bar=document.querySelector('footer').getBoundingClientRect();
      return [Math.ceil(pads.bottom),Math.floor(bar.top),innerHeight];
    });
    console.log('Visible pads / footer / height',metrics);
    assert.ok(metrics[0]<=metrics[1]+1&&metrics[0]<=metrics[2]);
  };
  const bounds=async()=>{
    const results=await page.evaluate(()=>{
      const bad=[...document.querySelectorAll('button:not(.pad),.slide,.titlebar,.toolbar,.mixbar,.transport,.audio,.pad .marker,.cap,footer')]
        .filter(el=>el.getClientRects().length&&el.scrollWidth>el.clientWidth+2).map(el=>[el.id||el.className,el.clientWidth,el.scrollWidth]);
      return {viewport:innerWidth,doc:document.documentElement.scrollWidth,bad};
    });
    console.log('UI bounds',JSON.stringify(results));
    assert.ok(results.doc<=results.viewport+1);
    assert.deepEqual(results.bad,[]);
  };
  await page.emulateMedia({colorScheme:'light'});
  await page.waitForSelector('html[data-theme=light]');
  await page.evaluate(()=>window.scrollTo(0,0));
  await checkRender('Light');
  await bounds();
  await page.screenshot({path:'preview.png',fullPage:true});
  await page.click('#viewMenu');
  await page.click('[data-choice=dark]');
  assert.equal(await theme(),'dark');
  assert.equal(await page.getAttribute('#viewMenu','aria-expanded'),'false');
  await page.reload();
  await page.waitForSelector('#pad15');
  assert.equal(await theme(),'dark');
  await page.waitForTimeout(320);
  await checkRender('Dark');
  await page.screenshot({path:'preview-dark.png',fullPage:true});
  await page.click('#fileMenu');
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.getAttribute('#viewMenu','aria-expanded'),'true');
  await page.keyboard.press('Escape');
  assert.equal(await page.getAttribute('#viewMenu','aria-expanded'),'false');
  assert.notEqual(await page.getAttribute('#black','aria-pressed'),'true');
  await page.click('#themeQuick');assert.equal(await theme(),'light');
  await page.click('#viewMenu');await page.click('[data-choice=system]');
  await page.emulateMedia({colorScheme:'dark'});
  await page.waitForSelector('html[data-theme=dark]');
  await page.emulateMedia({colorScheme:'light'});
  await page.waitForSelector('html[data-theme=light]');
  await page.click('#playMenu');await page.click('[data-command=pause0]');
  assert.equal(await page.getAttribute('#pause0','aria-pressed'),'true');
  await page.click('#pause0');
  await page.keyboard.press('F1');
  await page.waitForSelector('#popup[open]');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#popup:not([open])',{state:'attached'});
  await page.keyboard.press('g');
  await page.waitForSelector('#createPanel.floating');
  await page.keyboard.press('Escape');
  assert.equal(await page.isVisible('#createPanel'),false);
  assert.notEqual(await page.getAttribute('#black','aria-pressed'),'true');
  await page.setViewportSize({width:1366,height:768});
  await page.waitForTimeout(180);
  await checkRender('Laptop');
  await bounds();await assertPads();
  await page.setViewportSize({width:1280,height:720});await page.click('#perform');
  await page.waitForTimeout(200);await bounds();await assertPads();
  await page.click('#perform');
  for(const [width,height] of [[1920,1080],[1152,800],[1024,768],[800,1024],[390,844]]){
    await page.setViewportSize({width,height});await page.waitForTimeout(100);await bounds();
  }
  await page.setViewportSize({width:1440,height:960});
  await page.evaluate(()=>window.scrollTo(0,0));
  console.log('PASS: Windows menus, key routing, light/dark/system preference, dialogs, compact and large displays');
};