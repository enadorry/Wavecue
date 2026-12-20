function Services(C,request,wait,loadImage,randomName){
  const comfy='http://127.0.0.1:8188',ollama='http://127.0.0.1:11434';
  const schema={type:'object',properties:{
    kind:{type:'integer',minimum:0,maximum:7},hue:{type:'integer',minimum:0,maximum:359},
    speed:{type:'number',minimum:.15,maximum:3},density:{type:'integer',minimum:8,maximum:96},pulse:{type:'number',minimum:0,maximum:1}},
    required:['kind','hue','speed','density','pulse'],additionalProperties:false};
  async function run(opt,report){
    const prompt=String(opt.prompt||'').trim().slice(0,3000);
    if(!prompt)throw Error('映像の説明を入力してください');
    if(opt.mode==='ollama'){
      report('Ollama が配色と動きを設計中');
      const model=String(opt.model||'').trim();
      if(!model)throw Error('Ollamaのモデル名を入力してください');
      const response=await request(ollama+'/api/generate',{model,prompt,stream:false,format:schema,
        system:'Design a reactive VJ scene. Only JSON. kind index: 0 tunnel, 1 ripples, 2 aurora ribbons, 3 landscape, 4 star flight, 5 eclipse, 6 glitch city, 7 oscilloscope. hue degrees, speed 1 is medium, density 8-96, pulse 0-1 for bass reactivity. Choose the parameters based on the user description.'});
      const obj=JSON.parse(response.response);
      if(!schema.required.every(k=>Number.isFinite(obj?.[k])))throw Error('Ollamaの回答形式を確認してください');
      return {scene:C.scene(obj)};
    }
    if(opt.mode==='comfy'){
      report('ワークフローを確認中');
      let graph=C.workflow(opt.graph,prompt,opt.image?'wavecue.png':'');
      if(opt.image){
        const form=loadImage(opt.image,randomName());
        const up=await request(comfy+'/upload/image',form);
        if(!up.name)throw Error('画像を登録できませんでした');
        graph=C.workflow(opt.graph,prompt,up.name);
      }
      const r=await request(comfy+'/prompt',{prompt:graph});
      if(!r.prompt_id)throw Error('ComfyUIがワークフローを受理できませんでした');
      const id=encodeURIComponent(r.prompt_id);
      for(let n=0;n<1200;n++){
        report('ComfyUI 待機・生成中  '+(n*3)+' 秒  /  '+id.slice(0,8));
        await wait(3000);
        const h=(await request(comfy+'/history/'+id))[r.prompt_id];
        if(!h)continue;
        if(h.status?.status_str==='error')throw Error('ComfyUIの実行エラーです。キュー履歴を確認してください');
        if(!h.outputs||h.status?.completed===false)continue;
        const f=C.findVideo(h.outputs);
        const q=new URLSearchParams({filename:f.filename,subfolder:f.subfolder||'',type:f.type||'output'});
        return {video:await request(comfy+'/view?'+q,null,'',true),ext:/\.webm$/i.test(f.filename)?'webm':'mp4'};
      }
      throw Error('待機時間を超えました。ComfyUIの履歴を確認してください');
    }
    if(opt.mode==='fal'){
      const key=String(opt.key||'').trim();
      if(opt.confirm!==true||!key||/[\r\n]/.test(key))throw Error('falのAPIキーと送信確認が必要です');
      report('fal に送信中');
      const job=await request('https://queue.fal.run/fal-ai/wan/v2.2-5b/text-to-video',
        {prompt,num_frames:81,frames_per_second:24,aspect_ratio:'16:9',resolution:'720p',enable_safety_checker:true,enable_output_safety_checker:true},key);
      const status=C.falURL(job.status_url),result=C.falURL(job.response_url);
      for(let n=0;n<600;n++){
        await wait(3000);
        const state=await request(status,null,key);
        if(state.error||state.status==='FAILED')throw Error('falで失敗しました。再送前に履歴を確認してください');
        if(state.status==='COMPLETED'){
          const answer=await request(result,null,key);
          report('完成した動画を取得中');
          return {video:await request(C.falURL(answer.video?.url,true),null,'',true),ext:'mp4'};
        }
        report((state.status==='IN_QUEUE'?'fal 順番待ち':'fal 生成中')+'  /  '+(3*n+3)+' 秒');
      }
      throw Error('待機時間を超えました。fal の履歴を確認してください');
    }
    throw Error('未対応の生成方法です');
  }
  return run;
}