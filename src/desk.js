function Desk(){
  'use strict';
  const C=Core(),$=id=>document.getElementById(id),node=tag=>document.createElement(tag);
  const ui=WindowUI();
  function fillSlider(el){
    const ratio=(+el.value-Number(el.min))/(+el.max-Number(el.min));
    el.style.setProperty('--fill',(100*ratio).toFixed(2)+'%');
  }
  const msg=s=>$('msg').textContent=String(s);
  const report=e=>msg(e?.message||String(e));
  const act={},ranges={},pads=[],slots=Array(16).fill(null),active=[0,8],pending=[null,null];
  const codes='12345678QWERTYUI',deck=i=>i<8?0:1;
  const title=i=>(deck(i)?'B':'A')+(1+i%8)+' ・ '+codes[i];
  const decks=[$('view0'),$('view1')],draw=decks.map(x=>x.getContext('2d',{alpha:false}));
  const screen=$('screen'),out=screen.getContext('2d',{alpha:false});
  const tmp=node('canvas'),mix=tmp.getContext('2d',{alpha:false}),history=node('canvas'),past=history.getContext('2d',{alpha:false});
  let phase=0,t0=performance.now(),tempo=128,fade=null,taps=[],manualBlack=false,hold=false,mirror=false,invert=false;
  let touchIndex=-1,output=null,projector=null,recording=null,recStream=null,jobBusy=false,jobSlot=-1,latest=null;
  let sound=null,audioCtx=null,stream=null,sourceNode=null,inputAnalyser=null,trackURL='',low=0,high=0,freq=null,allMuted=false;
  let learn=false,target='',midi=null,bindings={},restoreBusy=false;
  try{bindings=JSON.parse(localStorage.getItem('wavecue-midi-v1')||'{}')||{}}catch{}
  const fmt=(id,v)=>id.startsWith('speed')?Number(v).toFixed(2)+'×':id==='hue'?v+'°':v+'%';
  function range(parent,id,text,min,max,value,step=1){
    const lab=node('label'),cap=node('span'),el=node('input'),v=node('output');
    cap.textContent=text;el.type='range';el.id=id;el.min=min;el.max=max;el.step=step;el.value=value;el.dataset.act=id;
    el.setAttribute('aria-label',text);lab.className='slide';lab.append(cap,el,v);$(parent).append(lab);
    el.oninput=()=>{v.textContent=fmt(id,el.value);fillSlider(el)};el.oninput();
    ranges[id]=el;
  }
  for(let d=0;d<2;d++){
    range('control'+d,'level'+d,'明るさ',0,100,100);
    range('control'+d,'speed'+d,'速度',.25,2,1,.05);
    range('control'+d,'zoom'+d,'拡大',100,200,100);
    range('control'+d,'volume'+d,'音量',0,100,85);
  }
  range('fx','hue','色相',0,359,0);range('fx','echo','残像',0,92,0);range('fx','master','出力',0,100,100);
  range('soundSliders','react','音反応',0,150,65);
  range('mixVolume','audioMaster','全体音量',0,100,90);
  ranges.mix=$('mix');fillSlider(ranges.mix);
  const val=id=>+ranges[id].value;
  const set=(id,value)=>{const el=ranges[id];el.value=value;el.oninput?.()};
  const bind=(id,fn)=>{act[id]=fn;$(id).onclick=fn};
  const on=(id,b)=>{$(id).classList.toggle('on',b);$(id).setAttribute('aria-pressed',String(b))};
  function size(){
    const w=+$('size').value,h=w*9/16;
    for(const canvas of [screen,tmp,history,...decks]){canvas.width=w;canvas.height=h}
    $('outputInfo').textContent=w+' × '+h;
    if(projector){projector.canvas.width=w;projector.canvas.height=h}
    hold=false;on('hold',false);
  }
  $('size').onchange=size;size();
  function fit(ctx,source,z=1){
    const w=ctx.canvas.width,h=ctx.canvas.height,sw=source.videoWidth||source.naturalWidth||source.width,sh=source.videoHeight||source.naturalHeight||source.height;
    if(!sw||!sh)return;
    const k=Math.max(w/sw,h/sh)*z;
    ctx.drawImage(source,(w-sw*k)/2,(h-sh*k)/2,sw*k,sh*k);
  }
  function sync(){
    pads.forEach((b,i)=>{
      const playing=!!slots[i]&&active[deck(i)]===i,waiting=pending[deck(i)]?.i===i;
      b.classList.toggle('live',playing);b.classList.toggle('wait',waiting);
      b.setAttribute('aria-pressed',String(playing));
      const m=b.querySelector('.marker');m.hidden=!playing&&!waiting;m.classList.toggle('paused',playing&&paused[deck(i)]);
      m.textContent=waiting?'予約':paused[deck(i)]?'停止中':'再生中';b.classList.toggle('empty',!slots[i]);b.classList.toggle('paired',!!slots[i]?.track);
      const text=slots[i]?.name||'追加';b.querySelector('.lab').textContent=text;b.title=title(i)+'  '+text+(slots[i]?.track?'  ♫ '+slots[i].track.file.name:'');
    });
    $('count').textContent=slots.filter(Boolean).length+' / 16';
    for(let d=0;d<2;d++){
      const item=slots[active[d]];
      $('name'+d).textContent=item?.name||'空き';$('name'+d).title=item?.name||'空き';
      $('pause'+d).dataset.icon=paused[d]?'play':'pause';
      $('pause'+d).textContent=paused[d]?'再生':'一時停止';on('pause'+d,paused[d]);
      const t=$('track'+d);
      t.textContent=item?.track?'♫ '+item.track.file.name:item?.video?'動画の音':item?.scene?'CG':'画像';
      t.title=t.textContent;
    }
  }
  function thumb(i){
    const s=slots[i],c=pads[i].querySelector('canvas'),g=c.getContext('2d');
    g.fillStyle='#11141b';g.fillRect(0,0,c.width,c.height);
    if(s?.scene)Art(g,s.scene,2,.32,.25);
    else if(s?.media)fit(g,s.media);
    else{g.fillStyle='#485164';g.fillRect(89,53,14,2);g.fillRect(95,47,2,14)}
  }
  function updateSound(){
    if(!sound)return;
    sound.update(val('mix')/100,$('blend').value!=='source-over',
      [0,1].map(d=>muted[d]?0:val('volume'+d)/100),
      allMuted?0:val('audioMaster')/100);
  }
  function enableSound(){
    if(!sound){
      sound=AudioMixer();
      audioCtx=sound.context;freq=new Uint8Array(sound.analyser.frequencyBinCount);
      updateSound();
    }
    sound.unlock().catch(report);
    return sound;
  }
  for(const id of ['volume0','volume1','audioMaster'])ranges[id].addEventListener('input',updateSound);
  $('blend').addEventListener('change',updateSound);
  const muted=[false,false],paused=[false,false];
  for(let d=0;d<2;d++){
    bind('mute'+d,()=>{muted[d]=!muted[d];on('mute'+d,muted[d]);updateSound()});
    bind('pause'+d,()=>{
      const item=slots[active[d]];
      if(!item)return;
      paused[d]=!paused[d];
      if(paused[d])pauseItem(item);
      else startItem(item,d,false);
      sync();
    });
  }
  function refreshLive(){
    $('live').textContent=(manualBlack?'暗転中':'出力プレビュー')+(allMuted?' ・ 消音中':'');
    $('live').classList.toggle('off',manualBlack);
  }
  bind('muteAll',()=>{
    allMuted=!allMuted;on('muteAll',allMuted);
    $('muteAll').textContent=allMuted?'消音解除':'全消音';
    refreshLive();
    updateSound();
  });
  function pauseItem(item){
    if(item?.video)item.media.pause();
    item?.track?.media.pause();
  }
  function startItem(item,d,restart){
    if(!item.video&&!item.track)return;
    const bus=enableSound();
    const media=[];
    if(item.video){
      if(item.track){item.media.muted=true;bus.disconnect(item.media)}
      else bus.route(item.media,d);
      media.push(item.media);
    }
    if(item.track){bus.route(item.track.media,d);media.push(item.track.media)}
    for(const el of media){
      el.playbackRate=val('speed'+d);
      if(restart)el.currentTime=0;
    }
    // Trigger both decoders in the same task, including on a quantized cue.
    Promise.all(media.map(el=>el.play())).catch(e=>{
      if(slots[active[d]]!==item||paused[d]||e.name==='AbortError')return;
      pauseItem(item);paused[d]=true;sync();msg('再生できません。パッドをクリックして再試行してください　'+e.message);
    });
  }
  function go(i){
    const d=deck(i),s=slots[i];pending[d]=null;
    const prev=slots[active[d]];
    if(prev!==s)pauseItem(prev);
    active[d]=i;paused[d]=false;
    if(s){s.time=0;startItem(s,d,true)}
    sync();
  }
  function cue(i,mouse=false){
    if(restoreBusy)return;
    if(!slots[i]){if(mouse)pick(i);else msg(title(i)+' は空きパッドです');return}
    const q=+$('quant').value,d=deck(i);
    if(q){pending[d]={i,at:C.quantize(phase,q)};sync()}else go(i);
  }
  function release(el,url){
    if(el){
      sound?.disconnect(el);el.onloadeddata=el.onerror=null;
      el.pause();el.removeAttribute('src');el.load();
    }
    if(url)URL.revokeObjectURL(url);
  }
  function dropMedia(s){
    if(s?.track)release(s.track.media,s.track.url);
    release(s?.video?s.media:null,s?.url);
  }
  function put(i,s){
    const d=deck(i);
    if(pending[d]?.i===i)pending[d]=null;
    dropMedia(slots[i]);slots[i]=s;thumb(i);
    if(active[d]===i)go(i);else sync();
  }
  function isAudio(f){
    return f.type.startsWith('audio/')||/\.(mp3|wav|aac|flac|m4a|oga|opus|ogg)$/i.test(f.name);
  }
  function loaded(el,url,event,name){
    return new Promise((ok,bad)=>{
      const end=err=>{clearTimeout(timer);el[event]=el.onerror=null;err?bad(err):ok()};
      const fail=()=>end(Error('読込失敗　'+name+'　対応形式を確認してください'));
      const timer=setTimeout(fail,25000);
      el[event]=()=>end();el.onerror=fail;el.src=url;
    });
  }
  async function prepareTrack(file){
    if(!isAudio(file))throw Error('音楽ファイルを選んでください');
    const url=URL.createObjectURL(file),media=node('audio');
    media.preload='auto';media.loop=true;
    try{await loaded(media,url,'onloadeddata',file.name)}
    catch(e){release(media,url);throw e}
    media.onerror=()=>msg('音楽の再生エラー　'+file.name);
    return {media,url,file};
  }
  async function prepare(file){
    const video=file.type.startsWith('video/')||/\.(webm|mp4|m4v|mov|ogv)$/i.test(file.name);
    if(!video&&!file.type.startsWith('image/'))throw Error('動画または画像を選んでください');
    const url=URL.createObjectURL(file),media=node(video?'video':'img');
    if(video){media.muted=true;media.loop=true;media.playsInline=true;media.preload='auto'}
    const item={name:file.name,file,media,url,video,time:0};
    try{
      await loaded(media,url,video?'onloadeddata':'onload',file.name);
      media.onerror=()=>msg('再生エラー　'+file.name);
      return item;
    }catch(e){media.onerror=null;dropMedia(item);throw e}
  }
  function pick(i=-1){touchIndex=i;$('files').value='';$('files').click()}
  function empty(avoidActive=false){return slots.findIndex((s,i)=>!s&&i!==jobSlot&&(!avoidActive||!active.includes(i)))}
  async function setTrack(i,file){
    const old=slots[i];
    if(restoreBusy||jobSlot===i)return msg('使用中のパッドです');
    if(old?.track&&file&&!confirm('このパッドの曲を入れ替えますか？'))return;
    const track=file?await prepareTrack(file):null;
    if(restoreBusy||slots[i]!==old||jobSlot===i){
      if(track)release(track.media,track.url);
      return msg('パッドが変わりました。もう一度選んでください');
    }
    const item=old||{...library[7],time:0};
    if(old?.track)release(old.track.media,old.track.url);
    item.track=track;slots[i]=item;thumb(i);
    if(active[deck(i)]===i)go(i);else sync();
    msg(title(i)+(file?' に音楽を設定　'+file.name:' の追加音楽を外しました'));
  }
  async function addFiles(list,start=-1){
    if(restoreBusy||!list.length)return;
    const tracks=list.filter(isAudio),visuals=list.filter(f=>!isAudio(f));
    if(!visuals.length&&tracks.length===1){
      if(start<0)await connect('file',tracks[0]);
      else await setTrack(start,tracks[0]).catch(report);
      return;
    }
    if(tracks.length&&visuals.length&&tracks.length!==visuals.length)
      return msg('映像と曲は同じ数で追加するか、パッドごとに曲を重ねてください');
    let count=0,failed=[],skipped=0;
    for(let j=0;j<Math.max(visuals.length,tracks.length);j++){
      const i=j===0&&start>=0?start:empty();
      if(i<0||i===jobSlot){skipped++;continue}
      const prev=slots[i],f=visuals[j],song=tracks[j];
      if(prev&&!confirm(title(i)+' の「'+prev.name+'」を置き換えますか？'))continue;
      let item;
      try{
        item=f?await prepare(f):{...library[7],time:0};
        if(song)item.track=await prepareTrack(song);
        if(slots[i]!==prev||i===jobSlot||restoreBusy){dropMedia(item);skipped++;continue}
        put(i,item);count++;
      }catch(e){dropMedia(item);failed.push(e.message)}
    }
    msg(count+' 件を追加'+(tracks.length?'　♫ パッドで映像と曲を同時再生':'')+
      (skipped?'　空き不足・競合 '+skipped+' 件':'')+(failed.length?'　'+failed.join(', '):''));
  }
  let pairIndex=-1;
  $('pairFile').onchange=()=>{
    const file=$('pairFile').files[0];if(file&&pairIndex>=0)setTrack(pairIndex,file).catch(report);
  };
  $('files').onchange=()=>addFiles([...$('files').files],touchIndex);
  $('add').onclick=()=>pick();
  window.addEventListener('dragover',e=>e.preventDefault());
  window.addEventListener('drop',e=>{e.preventDefault();if(e.dataTransfer.files.length)addFiles([...e.dataTransfer.files])});
  function open(title,content){
    $('title').textContent=title;$('detail').replaceChildren();
    $('popup').dataset.type=title.startsWith('Wavecue')?'guide':title.startsWith('MIDI')?'midi':'pad';content($('detail'));
    if(!$('popup').open)$('popup').showModal();
  }
  $('close').onclick=()=>$('popup').close();
  function actionBox(root,text,fn){
    const btn=node('button');btn.textContent=text;
    btn.dataset.icon=text.startsWith('CG')?'frame':text.startsWith('パッド')?'remove':text.startsWith('素材')?'save':text.startsWith('曲')?'note':'open';
    btn.onclick=()=>{$('popup').close();fn()};root.append(btn);
  }
  function edit(i){
    if(restoreBusy||jobSlot===i)return;
    open(title(i)+'  '+(slots[i]?.name||'空き'),box=>{
      actionBox(box,'動画・画像・音楽を読み込む',()=>pick(i));
      if(slots[i]){
        actionBox(box,slots[i].track?'曲を変更':'曲を重ねる',()=>{pairIndex=i;$('pairFile').value='';$('pairFile').click()});
        if(slots[i].track)actionBox(box,'曲を外す　'+slots[i].track.file.name,()=>setTrack(i,null).catch(report));
      }
      if(slots[i]){
        actionBox(box,'パッドから外す',()=>{if(confirm('パッドを空にしますか？')){put(i,null);const d=deck(i);if(active[d]===i){const next=slots.findIndex((s,j)=>s&&deck(j)===d);if(next>=0)go(next)}}});
        if(slots[i].file)actionBox(box,'素材を保存',()=>download(slots[i].file,slots[i].name));
      }
      library.forEach((s,j)=>actionBox(box,'CG　'+s.name,()=>put(i,{...library[j],time:0})));
    });
  }
  for(let i=0;i<16;i++){
    const b=node('button');b.className='pad';b.id='pad'+i;b.dataset.act=b.id;
    b.innerHTML='<canvas width="192" height="108"></canvas><kbd>'+codes[i]+'</kbd><span class="marker" hidden></span><span class="lab"></span>';
    b.onclick=()=>cue(i,true);act[b.id]=()=>cue(i);
    b.oncontextmenu=e=>{e.preventDefault();edit(i)};
    b.ondragover=e=>{e.preventDefault();b.classList.add('drag')};
    b.ondragleave=()=>b.classList.remove('drag');
    b.ondrop=e=>{e.preventDefault();e.stopPropagation();b.classList.remove('drag');addFiles([...e.dataTransfer.files],i)};
    $('pads'+deck(i)).append(b);pads.push(b);
    $('dest').add(new Option(title(i),String(i)));
  }
  const library=C.kinds.map((name,k)=>({name,scene:C.scene({kind:k,hue:[174,222,293,324,215,29,351,163][k],density:[39,27,43,32,40,58,48,32][k]}),time:0}));
  [0,1,2,3,8,9,10,11].forEach((i,k)=>slots[i]={...library[[0,2,3,4,5,6,1,7][k]]});
  pads.forEach((_,i)=>thumb(i));sync();
  function setTempo(x){
    tempo=C.clamp(x,40,240);$('bpm').value=tempo;
  }
  $('bpm').onchange=()=>setTempo(+$('bpm').value||128);
  bind('tap',()=>{
    const t=performance.now();if(t-taps.at(-1)>1700)taps=[];
    taps.push(t);taps=taps.slice(-6);
    if(taps.length>1)setTempo(Math.round(60000*(taps.length-1)/(t-taps[0])));
    phase=Math.round(phase);
  });
  $('quant').onchange=()=>{if(!+$('quant').value)for(const p of pending)if(p)go(p.i)};
  $('mix').oninput=()=>{fillSlider(ranges.mix);fade=null;on('auto',false);updateSound()};
  bind('left',()=>set('mix',0));bind('right',()=>set('mix',100));
  bind('auto',()=>{fade={start:phase,len:+$('duration').value,from:val('mix'),to:val('mix')<50?100:0};on('auto',true)});
  bind('black',()=>{manualBlack=!manualBlack;on('black',manualBlack);refreshLive()});
  bind('mirror',()=>{mirror=!mirror;on('mirror',mirror)});
  bind('hold',()=>{hold=!hold;on('hold',hold)});
  bind('invert',()=>{invert=!invert;on('invert',invert)});
  $('reset').onclick=()=>{mirror=invert=hold=false;for(const id of ['mirror','hold','invert'])on(id,false);set('echo',0);set('hue',0);$('blend').value='source-over'};
  const music=$('music');
  function detachInput(){
    if(stream){for(const t of stream.getTracks()){t.onended=null;t.stop()}stream=null}
    sourceNode?.disconnect();sourceNode=null;inputAnalyser=null;
    on('audioOn',!!trackURL);
  }
  function detachMusic(){
    if(trackURL){release(music,trackURL);trackURL=''}
    $('bgmPanel').hidden=true;$('musicName').textContent='';
    on('audioOn',!!stream);
  }
  function pickMusic(){$('audioFile').value='';$('audioFile').click()}
  $('addMusic').onclick=pickMusic;
  $('endMusic').onclick=()=>{detachMusic();if(!stream)$('source').value='internal'};
  bind('musicToggle',()=>{
    if(!trackURL)return;
    if(music.paused){enableSound();music.play().catch(report)}else music.pause();
  });
  music.onplay=()=>$('musicToggle').textContent='一時停止';
  music.onpause=()=>$('musicToggle').textContent='再生';
  bind('loopMusic',()=>{music.loop=!music.loop;on('loopMusic',music.loop)});
  async function connect(kind,file){
    try{
      if(kind==='internal'){detachInput();detachMusic();msg('動画音とBPMで動作中');return}
      const bus=enableSound();
      if(kind==='file'){
        detachMusic();
        trackURL=URL.createObjectURL(file);music.src=trackURL;
        music.preload='auto';bus.route(music,2);
        $('musicName').textContent=file.name;$('musicName').title=file.name;
        $('bgmPanel').hidden=false;
        if(!stream)$('source').value='file';
        await music.play();
        on('audioOn',true);msg('BGM 再生中　'+file.name+'　パッドを切り替えても曲は続きます');
        return;
      }
      detachInput();
      const media=kind==='pc'?await navigator.mediaDevices.getDisplayMedia({video:true,audio:true})
        :await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
      stream=media;
      if(!media.getAudioTracks().length)throw Error('音声の共有をオンにして再接続してください');
      for(const t of media.getTracks())t.onended=()=>{if(stream===media)detachInput()};
      sourceNode=audioCtx.createMediaStreamSource(media);
      inputAnalyser=audioCtx.createAnalyser();inputAnalyser.fftSize=2048;inputAnalyser.smoothingTimeConstant=.68;
      inputAnalyser.minDecibels=-82;inputAnalyser.maxDecibels=-15;sourceNode.connect(inputAnalyser);
      on('audioOn',true);msg('音反応の入力　'+$('source').selectedOptions[0].textContent+'（録画対象外）');
    }catch(e){
      if(kind==='file'&&e.name==='AbortError')return;
      if(kind==='file')detachMusic();else detachInput();report(e);
    }
  }
  $('audioOn').onclick=()=>{const v=$('source').value;if(v==='file')pickMusic();else connect(v)};
  $('audioOff').onclick=()=>{detachInput();detachMusic();$('source').value='internal';msg('BGMと外部入力を解除しました。動画の音は各デッキで調整できます')};
  $('audioFile').onchange=()=>{const file=$('audioFile').files[0];if(file)connect('file',file)};
  function analyze(dt){
    let bass=Math.exp(-5.7*(phase%1))*.52,treble=.17;
    const anyClip=active.some((i,d)=>!paused[d]&&(slots[i]?.track||slots[i]?.video));
    const analyser=inputAnalyser||((anyClip||!music.paused)?sound?.analyser:null);
    if(analyser){
      analyser.getByteFrequencyData(freq);
      const band=(a,b)=>{
        const i=Math.max(1,Math.round(a*2048/audioCtx.sampleRate)),end=Math.min(freq.length,Math.round(b*2048/audioCtx.sampleRate));
        let sum=0;for(let k=i;k<end;k++)sum+=freq[k]*freq[k];
        return Math.sqrt(sum/Math.max(1,end-i))/255;
      };
      bass=band(35,175);treble=band(2800,10000);
      if(!inputAnalyser&&!bass&&!treble&&music.paused&&!active.some(i=>slots[i]?.track))
        bass=Math.exp(-5.7*(phase%1))*.52;
    }else if(freq)freq.fill(0);
    low+=(bass-low)*(1-Math.exp(-dt*(bass>low?32:9)));high+=(treble-high)*(1-Math.exp(-dt*18));
  }
  function drawDeck(d,dt,pulse,top){
    const s=slots[active[d]],g=draw[d],rate=val('speed'+d);
    const idle=!paused[d]&&(d===1?val('mix')===0:val('mix')===100&&$('blend').value==='source-over');
    const w=idle&&!fade?Math.min(640,screen.width):screen.width,h=w*9/16;
    if(g.canvas.width!==w){g.canvas.width=w;g.canvas.height=h}
    if(!s){g.fillStyle='#000';g.fillRect(0,0,w,h);return}
    if(!paused[d]){
      s.time+=dt*rate;
      if(s.track){
        const track=s.track.media;
        if(track.playbackRate!==rate)track.playbackRate=rate;
        // Let the song run continuously even when the video loop is shorter.
        if(s.video&&Number.isFinite(s.media.duration)&&s.media.duration>0&&!s.media.seeking&&track.readyState>=2){
          const target=track.currentTime%s.media.duration;
          const drift=Math.abs(s.media.currentTime-target);
          if(Math.min(drift,Math.abs(s.media.duration-drift))>.12)s.media.currentTime=target;
        }
      }
    }
    if(s.scene){
      if(!paused[d]||s.time===0)Art(g,s.scene,s.time,pulse,top,val('react')>0&&sound&&(inputAnalyser||!music.paused||s.track||active.some(i=>slots[i]?.video))?freq:null);
    }
    else{
      if(s.video){
        if(s.media.playbackRate!==rate)s.media.playbackRate=rate;
        if(s.media.readyState<2)return;
      }
      g.fillStyle='#000';g.fillRect(0,0,w,h);fit(g,s.media,1+.085*pulse);
    }
  }
  let hasHistory=false;
  function composite(pulse){
    const w=screen.width,h=screen.height,x=val('mix')/100,mode=$('blend').value,normal=mode==='source-over';
    mix.globalCompositeOperation='source-over';mix.globalAlpha=1;mix.fillStyle='#000';mix.fillRect(0,0,w,h);
    for(let d=0;d<2;d++){
      mix.globalAlpha=val('level'+d)/100*(d?x:normal?1-x:1);
      if(d)mix.globalCompositeOperation=normal?'lighter':mode;
      const z=val('zoom'+d)/100;
      if(mix.globalAlpha>0)fit(mix,decks[d],z);
    }
    mix.globalAlpha=1;mix.globalCompositeOperation='source-over';
    const echo=val('echo')/100;
    if(echo>0){
      if(hasHistory){mix.globalAlpha=echo;fit(mix,history,1.009+.012*pulse);mix.globalAlpha=1}
      past.drawImage(tmp,0,0);hasHistory=true;
    }else hasHistory=false;
  }
  function program(){
    const w=screen.width,h=screen.height;
    out.fillStyle='#000';out.fillRect(0,0,w,h);
    if(!manualBlack){
      out.save();out.globalAlpha=val('master')/100;
      if(invert||val('hue'))out.filter='hue-rotate('+val('hue')+'deg) invert('+(invert?1:0)+')';
      if(mirror){
        out.drawImage(tmp,0,0,w/2,h,0,0,w/2,h);out.translate(w,0);out.scale(-1,1);out.drawImage(tmp,0,0,w/2,h,0,0,w/2,h);
      }else out.drawImage(tmp,0,0);
      out.restore();
    }
    if(output){
      if(output.closed){output=null;projector=null;on('output',false)}
      else if(projector)projector.drawImage(screen,0,0);
    }
  }
  let frames=0,stamp=t0,tick=0,lastDraw=-100;
  function frame(now){
    requestAnimationFrame(frame);
    if(now<lastDraw-.65)return;
    lastDraw=lastDraw<now-17?now+1000/60:lastDraw+1000/60;const elapsed=Math.max(0,(now-t0)/1000),dt=Math.min(.1,elapsed);t0=now;
    phase+=elapsed*tempo/60;
    for(const p of pending)if(p&&phase>=p.at)go(p.i);
    if(fade){
      const u=C.clamp((phase-fade.start)/fade.len);
      ranges.mix.value=fade.from+(fade.to-fade.from)*u*u*(3-2*u);
      fillSlider(ranges.mix);
      if(u>=1){fade=null;on('auto',false)}
    }
    updateSound();analyze(dt);const pulse=C.clamp(low*val('react')/100),top=C.clamp(high*val('react')/100);
    for(let d=0;d<2;d++)drawDeck(d,dt,pulse,top);
    if(!hold)composite(pulse);
    program();frames++;
    if(now>=tick){
      tick=now+60;$('low').value=low;$('high').value=high;
      [...$('beats').children].forEach((el,i)=>el.classList.toggle('hot',Math.floor(phase)%4===i));
      for(let d=0;d<2;d++){
        const s=slots[active[d]],el=s?.track?.media||(s?.video?s.media:null),progress=el?el.currentTime/(el.duration||1):s?phase%4/4:0;
        $('pos'+d).style.width=(100*C.clamp(progress))+'%';
      }
    }
    if(now-stamp>=1000){$('fps').textContent=Math.round(frames*1000/(now-stamp))+' fps';frames=0;stamp=now}
  }
  $('output').onclick=()=>{
    if(output&&!output.closed){output.focus();return}
    output=window.open('','wavecue-output','popup,width=960,height=540');
    if(!output){msg('別画面を開けませんでした。ポップアップを許可してください');return}
    const doc=output.document;
    doc.title='Wavecue — PROGRAM';doc.body.style.cssText='margin:0;background:black;overflow:hidden;';
    const c=doc.createElement('canvas');c.width=screen.width;c.height=screen.height;
    c.style.cssText='display:block;width:100vw;height:100vh;object-fit:contain;cursor:none';
    doc.body.replaceChildren(c);projector=c.getContext('2d',{alpha:false});
    c.ondblclick=()=>{if(doc.fullscreenElement)doc.exitFullscreen();else c.requestFullscreen().catch(report)};
    output.addEventListener('keydown',e=>{if(e.code!=='Escape')keys(e)});
    on('output',true);msg('別画面を投影先へ移動し、ダブルクリックで全画面表示');
  };
  function download(blob,name){
    const a=node('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  }
  $('rec').onclick=()=>{
    if(recording){if(recording.state!=='inactive')recording.stop();return}
    try{
      const bus=enableSound();
      const parts=[];recStream=screen.captureStream(60);
      recStream.addTrack(bus.recordingTrack());
      const type=['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(m=>MediaRecorder.isTypeSupported(m));
      if(!type)throw Error('この環境でWebMを録画できません');
      recording=new MediaRecorder(recStream,{mimeType:type,videoBitsPerSecond:14000000,audioBitsPerSecond:192000});
      let bytes=0;
      recording.ondataavailable=e=>{
        if(e.data.size){parts.push(e.data);bytes+=e.data.size}
        if(bytes>500*1024*1024&&recording?.state==='recording'){msg('500 MB で録画を区切りました');recording.stop()}
      };
      recording.onerror=e=>report(e.error);
      recording.onstop=()=>{
        if(parts.length)download(new Blob(parts,{type:'video/webm'}),'Wavecue-'+Date.now()+'.webm');
        stopRecord();
      };
      recording.start(1000);on('rec',true);$('rec').textContent='録画停止';$('size').disabled=true;msg('音声付きで録画中（動画・曲・BGM、約500 MBまで）');
    }catch(e){stopRecord();report(e)}
  };
  function stopRecord(){
    recStream?.getTracks().forEach(t=>t.stop());recording=null;recStream=null;on('rec',false);$('rec').textContent='録画';$('size').disabled=false;
  }
  function learnMode(value){
    if(value&&!midi){msg('先に MIDI 接続 を押してください');return}
    learn=value;target='';on('learn',value);document.body.classList.toggle('learning',value);
    document.querySelectorAll('.target').forEach(el=>el.classList.remove('target'));
    msg(value?'割り当てるパッド、ボタン、スライダーを選択':'演奏モード');
  }
  $('learn').onclick=()=>learnMode(!learn);
  function actName(id){
    if(id.startsWith('pad'))return title(+id.slice(3));
    const el=$(id),d=id.match(/^(level|speed|zoom|volume)([01])$/);
    return (d?(d[2]==='0'?'A ':'B '):'')+(el?.getAttribute('aria-label')||el?.textContent||id);
  }
  function remember(){try{localStorage.setItem('wavecue-midi-v1',JSON.stringify(bindings));return true}catch{return false}}
  for(const name of ['pointerdown','click']){
    document.addEventListener(name,e=>{
      if(!learn)return;
      const el=e.target.closest('[data-act]');if(!el)return;
      e.stopPropagation();e.preventDefault();
      if(name==='pointerdown')return;
      document.querySelectorAll('.target').forEach(x=>x.classList.remove('target'));
      el.classList.add('target');target=el.dataset.act;
      msg(actName(target)+' に対応させる'+(ranges[target]?'つまみ・フェーダー（CC）を動かしてください':'ボタンを押してください'));
    },true);
  }
  const lastCC=new Map();
  function receive(e){
    const m=C.midi(e.data);if(!m)return;
    const key=(e.target?.name||'MIDI')+' · '+m.code;
    $('midiInfo').textContent=key+'  '+m.value;
    const prev=lastCC.get(key)||0;if(m.cc)lastCC.set(key,m.value);
    if(learn){
      if(!target||(!m.press&&!m.cc))return;
      if(ranges[target]&&!m.cc){msg('スライダーには CC を割り当ててください');return}
      if(!ranges[target]&&m.cc&&m.value<64){msg('ボタン用CCは64以上でオンになります');return}
      const name=actName(target);bindings=C.assign(bindings,key,target);
      const saved=remember();learnMode(false);msg(key+' → '+name+(saved?'　割当済み':'　今回のみ有効'));return;
    }
    const id=bindings[key];if(!id)return;
    const el=ranges[id];
    if(el&&m.cc){
      set(id,Number(el.min)+(Number(el.max)-Number(el.min))*m.value/127);
    }else if(m.cc?prev<64&&m.value>=64:m.press)act[id]?.();
  }
  function scanMidi(){
    const ports=[...midi.inputs.values()].filter(p=>p.state!=='disconnected');
    for(const p of ports)p.onmidimessage=receive;
    on('midi',ports.length>0);$('midiInfo').textContent=ports.length?ports.map(p=>p.name).join(' / '):'MIDI機器の接続待ち';
  }
  $('midi').onclick=async()=>{
    try{
      if(midi){midi.onstatechange=null;for(const p of midi.inputs.values()){p.onmidimessage=null;p.close().catch(()=>{})}midi=null;learnMode(false);lastCC.clear();on('midi',false);$('midiInfo').textContent='MIDI 未接続';return}
      if(!navigator.requestMIDIAccess)throw Error('EdgeまたはChromeで開いてください');
      midi=await navigator.requestMIDIAccess({sysex:false});midi.onstatechange=scanMidi;scanMidi();msg('割当 を押して、画面上の割当先を選んでください');
    }catch(e){report(e)}
  };
  $('mapping').onclick=()=>open('MIDI 割当',box=>{
    if(!Object.keys(bindings).length){box.textContent='MIDI 接続 → 割当 → 操作したい部分をクリック → 実機を操作';return}
    for(const [k,v] of Object.entries(bindings)){
      const row=node('div');row.className='row';row.textContent=k+'  →  '+actName(v);
      const btn=node('button');btn.textContent='解除';btn.onclick=()=>{delete bindings[k];remember();row.remove()};
      row.append(btn);box.append(row);
    }
  });
  function showCreator(show){
    $('createPanel').classList.toggle('floating',show);on('showCreate',show);
    $('createPanel').hidden=!show;
    $('showCreate').setAttribute('aria-expanded',String(show));
    if(show)$('prompt').focus({preventScroll:true});
    else if($('createPanel').contains(document.activeElement))$('showCreate').focus({preventScroll:true});
  }
  $('showCreate').onclick=()=>showCreator(!$('createPanel').classList.contains('floating'));
  $('hideCreate').onclick=$('cancelCreate').onclick=()=>showCreator(false);
  $('perform').onclick=()=>{
    showCreator(false);
    const live=document.body.classList.toggle('play');on('perform',live);
    $('perform').textContent=live?'編集に戻る':'演奏モード';
    on('perform',live);
    if(live)window.scrollTo(0,0);
  };
  document.addEventListener('change',e=>{
    if(e.target.tagName==='SELECT'||e.target.type==='number')e.target.blur();
  });
  function keys(e){
    if(ui.handleKeys(e))return;
    if(e.isComposing||e.repeat||e.ctrlKey||e.metaKey||e.altKey||$('popup').open)return;
    if(e.code==='Escape'&&learn){learnMode(false);e.preventDefault();return}
    if(e.code==='Escape'){e.preventDefault();act.black();return}
    if(learn||/TEXTAREA|SELECT/.test(e.target.tagName)||e.target.tagName==='INPUT'&&e.target.type!=='range'||e.target.tagName==='AUDIO')return;
    if(e.code==='KeyT'&&e.shiftKey){e.preventDefault();act.tap();return}
    if(e.code==='KeyG'){e.preventDefault();$('showCreate').click();return}
    if(e.code==='KeyF'){$('perform').click();return}
    const code=e.code.replace(/^(Key|Digit)/,''),i=code.length===1?codes.indexOf(code):-1;
    const id={Space:'auto',ArrowLeft:'left',ArrowRight:'right',KeyZ:'mirror',KeyX:'invert',KeyC:'hold',KeyM:'muteAll'}[e.code];
    if(i>=0){e.preventDefault();cue(i)}
    else if(id&&!(e.target.type==='range'&&e.code.startsWith('Arrow'))){e.preventDefault();act[id]()}
  }
  window.addEventListener('keydown',keys);
  function dbOp(data){
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open('Wavecue',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('sets');
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{
        const db=req.result;
        try{
          const tx=db.transaction('sets',data?'readwrite':'readonly'),store=tx.objectStore('sets');
          const op=data?store.put(data,'current'):store.get('current');
          tx.oncomplete=()=>{db.close();resolve(op.result)};
          tx.onabort=()=>{db.close();reject(tx.error||Error('保存を中断しました'))};
        }catch(e){db.close();reject(e)}
      };
    });
  }
  $('save').onclick=async()=>{
    if(restoreBusy||jobBusy)return msg('処理が終わってから保存してください');
    if(!confirm('このブラウザの保存セットを現在の16パッドで更新します。動画とパッドに重ねた曲も含まれます。'))return;
    $('save').disabled=true;
    try{
      const data={clips:slots.map(s=>s&&{name:s.name,scene:s.scene,file:s.file,song:s.track?.file}),active:[...active],tempo,muted:[...muted],
        quant:$('quant').value,duration:$('duration').value,blend:$('blend').value,mirror,invert,
        sliders:Object.fromEntries(Object.keys(ranges).map(id=>[id,val(id)]))};
      await dbOp(data);msg('このブラウザに保存しました。独立BGM・外部入力・APIキーは含みません');
    }catch(e){msg('保存失敗。空き容量を確認してください　'+e.message)}finally{$('save').disabled=false}
  };
  $('restore').onclick=async()=>{
    if(jobBusy||restoreBusy)return msg('処理が完了するまでお待ちください');
    if(!confirm('保存したセットに戻します。編集中のセットは置き換わり、選択中の動画と曲が再生されます。'))return;
    restoreBusy=true;const items=[];
    try{
      const saved=await dbOp();
      if(!saved)throw Error('保存されているセットはありません');
      msg('セット読込中…');
      for(const s of saved.clips){
        const item=!s?null:s.file?await prepare(s.file):{scene:C.scene(s.scene),name:s.name,time:0};
        items.push(item);if(s?.song)item.track=await prepareTrack(s.song);
      }
      pending.fill(null);fade=null;slots.forEach(dropMedia);
      for(let i=0;i<16;i++){slots[i]=items[i];thumb(i)}
      setTempo(saved.tempo);$('quant').value=saved.quant;$('duration').value=saved.duration;$('blend').value=saved.blend;
      for(const [k,v] of Object.entries(saved.sliders))if(ranges[k])set(k,v);
      mirror=saved.mirror;invert=saved.invert;hold=false;on('hold',false);on('mirror',mirror);on('invert',invert);
      for(let d=0;d<2;d++){
        muted[d]=!!saved.muted?.[d];on('mute'+d,muted[d]);
        if(!saved.sliders.hasOwnProperty('volume'+d))set('volume'+d,85);
      }
      if(!Object.hasOwn(saved.sliders,'audioMaster'))set('audioMaster',90);
      updateSound();
      for(let d=0;d<2;d++){active[d]=saved.active[d];go(active[d])}
      msg('保存セットを復元しました');
    }catch(e){for(const item of items)if(item&&!slots.includes(item))dropMedia(item);report(e)}
    finally{restoreBusy=false}
  };
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  async function post(path,data={},binary=false){
    const res=await fetch(path,{method:'POST',headers:{'X-Wavecue':'1','Content-Type':'application/json'},body:JSON.stringify(data)});
    if(binary&&res.ok)return res.blob();
    const r=await res.json();if(!res.ok)throw Error(r.error||'接続エラー');return r;
  }
  function imageData(file){
    return new Promise((ok,bad)=>{
      if(file.size>9*1024*1024){bad(Error('開始画像は9MB以内にしてください'));return}
      const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=()=>bad(reader.error);reader.readAsDataURL(file);
    });
  }
  let selectedGraph=null;
  $('graph').onchange=async()=>{
    const file=$('graph').files[0];
    selectedGraph=null;$('promptLabel').hidden=true;$('imageLabel').hidden=true;
    $('promptNode').replaceChildren();$('imageNode').replaceChildren();
    if(!file)return;
    try{
      if(file.size>2*1024*1024)throw Error('2 MB以下のAPI形式JSONを選んでください');
      const graph=JSON.parse(await file.text());
      if(file!==$('graph').files[0])return;
      if(!graph||graph.nodes||typeof graph!=='object'||Array.isArray(graph))throw Error('API形式のJSONが必要です');
      const prompts=[],images=[];let markedText=false,markedImage=false;
      for(const [id,n] of Object.entries(graph)){
        if(!n?.inputs||typeof n.class_type!=='string')throw Error('ノードの形式を確認してください');
        const name=String(n._meta?.title||n.class_type).slice(0,42);
        for(const [key,v] of Object.entries(n.inputs)){
          if(typeof v!=='string')continue;
          if(v.includes('{{prompt}}'))markedText=true;
          if(v==='{{image}}')markedImage=true;
          const label='#'+id+' '+name+' / '+key;
          if(key==='image'&&n.class_type.startsWith('LoadImage'))images.push([id,key,label]);
          else if(/^(text|prompt|positive|text_g|text_l|string|value|positive_prompt)$/i.test(key))prompts.push([id,key,label+'　'+v.slice(0,30)]);
        }
      }
      const fill=(id,rows,empty)=>{
        const select=$(id);select.add(new Option(empty,''));
        for(const [key,k,label] of rows)select.add(new Option(label,JSON.stringify([key,k])));
        if(rows.length===1)select.selectedIndex=1;
      };
      if(!markedText&&!prompts.length)throw Error('正の入力が見つかりません。JSONに {{prompt}} を入れてください');
      if(!markedText){fill('promptNode',prompts,'正の入力を選択');$('promptLabel').hidden=false}
      if(!markedImage&&images.length){fill('imageNode',images,'画像の入力を選択');$('imageLabel').hidden=false}
      selectedGraph={graph,markedText,markedImage};
      $('graphNote').textContent=(markedText?'{{prompt}} を差し替えます。':'指定した欄のみ文章を置き換えます。')+' 既存の画像入力は開始画像を選んだ時だけ差し替えます。';
    }catch(e){$('graphNote').textContent=e.message}
  };
  function buildGraph(image){
    if(!selectedGraph)throw Error('API形式JSONを読み込んでください');
    const {graph,markedText,markedImage}=selectedGraph,copy=structuredClone(graph);
    const apply=(id,tag)=>{
      const s=$(id).value;
      if(!s)throw Error(id==='promptNode'?'正の入力を選んでください':'LoadImage の入力を選んでください');
      const [nodeId,key]=JSON.parse(s);
      if(!Object.hasOwn(copy,nodeId)||!Object.hasOwn(copy[nodeId].inputs,key))throw Error('該当の入力がありません');
      copy[nodeId].inputs[key]=tag;
    };
    if(!markedText)apply('promptNode','{{prompt}}');
    if(image&&!markedImage)apply('imageNode','{{image}}');
    return copy;
  }
  $('mode').onchange=()=>{
    const mode=$('mode').value;
    for(const m of ['ollama','comfy','fal'])$('opt'+m).hidden=m!==mode;
    if(mode!=='fal')$('key').value='';
    $('make').textContent=mode==='fal'?'料金を確認して送信':mode==='quick'?'作成':'生成';
  };
  $('getvideo').onclick=()=>{if(latest)download(latest,latest.name)};
  $('make').onclick=async()=>{
    if(jobBusy||restoreBusy)return;
    const mode=$('mode').value,prompt=$('prompt').value.trim(),i=+$('dest').value<0?empty(true):+$('dest').value;
    if(!prompt){$('prompt').focus();return msg('作りたい映像の説明を入力してください')}
    if(i<0)return msg('空きパッドがありません。追加先を選択してください');
    const old=slots[i];
    if(active[deck(i)]===i)return msg('再生中のパッドには生成できません。別の追加先を選んでください');
    if(old&&!confirm(title(i)+' の「'+old.name+'」を生成後に置き換えますか？'))return;
    const opt={mode,prompt};
    const status=t=>{
      $('job').textContent=t;
      if(!$('createPanel').classList.contains('floating')&&/に追加|生成　|生成完了/.test(t))msg(t);
    };
    if(mode==='fal'){
      if(!$('key').value.trim())return status('fal キーを入力してください');
      if(!confirm('fal に文章を送り、有料の Wan 2.2 5B（720p・81フレーム）を1件実行します。料金はfalの契約によります。送信しますか？'))return;
      opt.confirm=true;opt.key=$('key').value.trim();$('key').value='';
    }
    jobSlot=i;jobBusy=true;$('make').disabled=true;$('mode').disabled=true;
    try{
      let scene,clip;
      if(mode==='quick')scene=C.quick(prompt);
      else{
        if(mode==='comfy'){
          const file=$('graph').files[0],img=$('init').files[0];
          if(!file||file.size>2*1024*1024)throw Error('2MB以内のAPI形式JSONを指定してください');
          opt.graph=buildGraph(img);
          if(img)opt.image=await imageData(img);
        }
        if(mode==='ollama')opt.model=$('model').value.trim();
        status('生成を開始しています…');
        const start=await post('start',opt);delete opt.key;
        while(true){
          await sleep(1250);const state=await post('status');
          if(state.id!==start.id)throw Error('他の生成に切り替わりました');
          if(state.error)throw Error(state.error);
          status(state.status);if(!state.done)continue;
          if(state.scene)scene=C.scene(state.scene);
          else{
            const blob=await post('media',{},true);
            latest=new File([blob],'Wavecue-'+Date.now()+'.'+state.ext,{type:blob.type});$('getvideo').hidden=false;
            clip=await prepare(latest);
          }
          break;
        }
      }
      let dest=i;
      if(slots[dest]!==old||active[deck(dest)]===dest||pending[deck(dest)]?.i===dest)dest=empty(true);
      if(dest<0){
        if(clip)dropMedia(clip);
        throw Error(clip?'生成完了。追加先が使用中です。「生成動画を保存」で保存してください':'追加先が使用中です。空きパッドを用意してください');
      }
      const name=(mode==='quick'?'CG ':mode==='ollama'?'AI ':'')+prompt.slice(0,30);
      put(dest,clip||{name,scene,time:0});
      status(title(dest)+' に追加　'+name+'　/　押すと再生');$('prompt').blur();
    }catch(e){status('生成　'+e.message+(mode==='fal'?'　再送前にfalの履歴をご確認ください。':''))}
    finally{jobSlot=-1;jobBusy=false;$('make').disabled=false;$('mode').disabled=false}
  };
  $('prompt').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&$('mode').value!=='fal')$('make').click()});
  $('help').onclick=()=>open('Wavecue  /  操作ガイド',box=>{
    for(const text of [
      '動画や画像をパッドへドロップ。右クリックで内蔵CGの選択、取り外し、ファイルの保存ができます。動画は音声付きでループします。',
      '動画と曲をまとめて同じパッドにドロップすると、元音声に代えて曲が流れます。パッドへの曲の追加は右クリックでも可能です。上部の BGM ならパッドを変えても曲は続きます。',
      'デッキの一時停止は映像と曲に連動。各段の消音で片方だけ、M で全体の音を消します。暗転や静止エフェクトでは音は止まりません。',
      '上段 1～8 はA、下段 Q W E R T Y U I はB。← → で片側へ、Space で自動フェード。通常以外の合成ではBをAに重ねます。',
      'Shift+T を曲に合わせてタップ。切替タイミングを選ぶと、押したパッドを指定の拍で呼び出します。音量解析とBPMは独立しています。',
      '「表示」でライト・ダーク・Windows 同期を選択できます。Ctrl+O で素材を追加、Ctrl+S で保存、Ctrl+Shift+O で復元します。',
      'G で映像生成を開きます。F で設定欄を隠して演奏モードにします。Z はミラー、X は色反転、C は静止。操作画面の Esc で暗転と復帰。別画面はダブルクリックで全画面表示。',
      'オーディオから音源を選んで接続。PC音声共有は画面共有ダイアログで音声もオンにします。画面の映像は取り込みません。録画には動画音・重ねた曲・BGMが入ります。マイクとPC共有は解析専用です。',
      'MIDI 接続 → 割当 → 画面のパッドやフェーダーを選ぶ → 実機を操作。割当は機器名、チャンネル、NoteまたはCC番号ごとに保存します。',
      '即興CG は色や動きのキーワードを使います。AIでCG設計 はローカルのOllama、動画生成はComfyUIまたは有料のfalを使います。',
      'セット保存はこのブラウザの1枠です。重ねた曲も保存します。独立BGM・音声接続とAPIキーは保存されません。閉じる前に必要な素材や録画を保存してください。'
    ]){const p=node('p');p.textContent=text;box.append(p)}
  });
  window.addEventListener('beforeunload',e=>{if(recording||jobBusy){e.preventDefault();e.returnValue=true}});
  window.addEventListener('pagehide',()=>{
    const pageId=document.querySelector('meta[name="wavecue-page"]').content;
    fetch('closing',{method:'POST',headers:{'X-Wavecue':'1','X-Wavecue-Page':pageId},keepalive:true}).catch(()=>{});
    if(output&&!output.closed)output.close();stream?.getTracks().forEach(t=>t.stop())});
  setInterval(()=>post('ping').catch(()=>msg('ローカル接続が切れました。生成するには Wavecue を再起動してください')),15000);
  requestAnimationFrame(frame);
}