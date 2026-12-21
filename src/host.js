function launch(){
  const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
  const {randomUUID}=require('node:crypto'),{spawn}=require('node:child_process');
  const origin='http://127.0.0.1:47831',token=randomUUID();
  const base='/'+token+'/', nonce=randomUUID().replaceAll('-','');
  const html='<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 32 32%22%3E%3Crect width=%2232%22 height=%2232%22 rx=%226%22 fill=%22%230067c0%22/%3E%3Cpath d=%22M4 24L10 8M12 24L18 8%22 stroke=%22%23ffffff%22 stroke-width=%224%22/%3E%3Cpath d=%22M20 24L26 8%22 stroke=%22%23a7edff%22 stroke-width=%224%22/%3E%3C/svg%3E"><title>Wavecue</title><style>'+STYLE+
    '</style></head><body>'+MARKUP+'<script nonce="'+nonce+'">'+Core.toString()+'\n'+Art.toString()+'\n'+AudioMixer.toString()+'\n'+WindowUI.toString()+'\n('+Desk.toString()+')();</script></body></html>';
  let last=Date.now(),job=null,docOpen=false,pageId=null,timer;
  async function request(url,data=null,key='',media=false){
    const headers={};let body;
    if(key)headers.Authorization='Key '+key;
    if(data instanceof FormData)body=data;
    else if(data!==null){headers['Content-Type']='application/json';body=JSON.stringify(data)}
    let r;
    try{
      r=await fetch(url,{method:data===null?'GET':'POST',headers,body,redirect:'error',signal:AbortSignal.timeout(180000)});
    }catch(e){
      throw Error(url.startsWith('http://127.0.0.1')?'ローカルの生成サービスを確認してください。接続先 '+new URL(url).host:'falに接続できません。再送前に履歴を確認してください');
    }
    if(!r.ok){
      if(key)throw Error('fal HTTP '+r.status+'  キー・残高・生成履歴を確認してください');
      throw Error('生成サービス HTTP '+r.status+'  '+(await r.text()).slice(0,180));
    }
    if(!media)return r.json();
    const limit=256*1024*1024,arr=[];let size=0;
    for await(const b of r.body){size+=b.byteLength;if(size>limit)throw Error('受信上限は256MBです');arr.push(b)}
    if(!size)throw Error('空の動画です');
    return Buffer.concat(arr);
  }
  function loadImage(s,name){
    const match=/^data:image\/(png|jpeg|webp);base64,/.exec(s);
    if(!match)throw Error('PNG、JPEG、WebPを指定してください');
    const form=new FormData();
    form.append('image',new Blob([Buffer.from(s.slice(match[0].length),'base64')],{type:'image/'+match[1]}),name+'.'+match[1]);
    return form;
  }
  const generate=Services(Core(),request,ms=>new Promise(done=>setTimeout(done,ms)),loadImage,randomUUID);
  async function body(req){
    const chunks=[];let size=0;
    for await(const b of req){size+=b.length;if(size>16*1024*1024)throw Error('送信サイズが大きすぎます');chunks.push(b)}
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }
  const app=http.createServer(async(req,res)=>{
    const reply=(n,x,m='application/json')=>{
      res.writeHead(n,{'Content-Type':m,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
        'Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});
      res.end(m==='application/json'?JSON.stringify(x):x);
    };
    try{
      if(req.headers.host!==origin.slice(7)||!req.url.startsWith(base)||(req.headers.origin&&req.headers.origin!==origin))return reply(403,{});
      const route=req.url.slice(base.length),post=req.method==='POST';
      if(!route&&req.method==='GET'){
        if(req.headers['sec-fetch-site']==='cross-site')return reply(403,{});
        last=Date.now();docOpen=true;pageId=randomUUID();
        const page=html.replace('<head>','<head><meta name="wavecue-page" content="'+pageId+'">');
        return reply(200,page,'text/html; charset=utf-8');
      }
      if(!post||req.headers.origin!==origin||req.headers['x-wavecue']!=='1')return reply(403,{});
      // A keepalive message from the previous document can arrive after a reload.
      if(route==='closing'&&req.headers['x-wavecue-page']!==pageId)return reply(200,{ok:true});
      last=Date.now();
      if(route==='ping')return reply(200,{ok:true});
      if(route==='closing'){
        const closing=last,closingPage=pageId;
        setTimeout(()=>{if(pageId===closingPage&&last===closing&&(!job||job.done)){app.close();app.closeAllConnections();clearInterval(timer)}},2500);
        return reply(200,{ok:true});
      }
      if(route==='start'){
        if(job&&!job.done)return reply(409,{error:'別の生成を実行中です'});
        const data=await body(req);
        if(job&&!job.done)return reply(409,{error:'別の生成を実行中です'});
        const j=job={id:randomUUID(),done:false,status:'開始中'};
        generate(data,s=>j.status=s).then(result=>{j.result=result;j.status='完成'}).catch(e=>{j.error=e.message||'生成に失敗しました'}).finally(()=>{j.done=true});
        return reply(200,{id:j.id});
      }
      if(route==='status'&&job)return reply(200,{id:job.id,status:job.status,done:job.done,error:job.error,scene:job.result?.scene,ext:job.result?.ext});
      if(route==='media'&&job?.result?.video)return reply(200,job.result.video,'video/'+job.result.ext);
      return reply(404,{error:'生成履歴がありません'});
    }catch(e){reply(400,{error:e.message})}
  });
  app.on('error',err=>{console.error('Wavecue を起動できません。既に起動中か、ポート 47831 が使用中です。',err.code);process.exitCode=1});
  app.listen(47831,'127.0.0.1',()=>{
    const dirs=[process.env['ProgramFiles(x86)'],process.env.ProgramFiles,process.env.LOCALAPPDATA].filter(Boolean);
    const exe=['Microsoft/Edge/Application/msedge.exe','Google/Chrome/Application/chrome.exe']
      .flatMap(e=>dirs.map(d=>path.join(d,e))).find(p=>fs.existsSync(p));
    const url=origin+base;
    console.log('Wavecue  •  この画面は使用中に閉じないでください。\n自動で開かない場合はEdgeで次を開きます。\n'+url);
    if(exe&&process.env.WAVECUE_SMOKE!=='1'){
      const child=spawn(exe,['--app='+url,'--window-size=1390,900'],{stdio:'ignore',windowsHide:false});
      child.on('error',()=>console.error('Edgeで上のURLを開いてください'));child.unref();
    }
    timer=setInterval(()=>{
      if(Date.now()-last>(docOpen?150000:300000)&&(!job||job.done)){clearInterval(timer);app.close();app.closeAllConnections()}
    },10000);
  });
}