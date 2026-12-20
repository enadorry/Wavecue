function Core(){
  const clamp=(n,lo=0,hi=1)=>Math.min(hi,Math.max(lo,Number.isFinite(+n)?+n:lo));
  const kinds=['航路','波紋','光の帯','稜線','星雲','音の環','走査線','波形'];
  function scene(o={}){
    return {kind:Math.round(clamp(o.kind,0,7)),hue:Math.round(clamp(o.hue,0,359)),speed:clamp(o.speed??1,.15,3),density:Math.round(clamp(o.density??32,8,96)),pulse:clamp(o.pulse??.8)};
  }
  function quick(s){
    let h=37;
    for(const c of s)h=(Math.imul(h,31)+c.codePointAt(0))>>>0;
    const match=(list,fallback)=>list.find(([r])=>r.test(s))?.[1]??fallback;
    const kind=match([[/トンネル|航路|飛|通路|tunnel|warp|道/i,0],[/水|湖|海|雨|波紋|water|ocean|rain/i,1],[/布|リボン|風|帯|aurora|silk|ribbon/i,2],[/地形|山|地平|格子|grid|mountain/i,3],[/星|宇宙|粒|銀河|star|galaxy/i,4],[/環|輪|日食|月|太陽|ring|circle|eclipse/i,5],[/ノイズ|グリッチ|都市|glitch|街|city/i,6],[/音|波形|波|wave|scope/i,7]],h%8);
    const hue=match([[/水色|シアン|cyan/i,184],[/青|藍|blue/i,219],[/緑|green/i,148],[/紫|purple/i,269],[/ピンク|pink/i,322],[/赤|紅|red/i,356],[/琥珀|橙|夕|orange/i,29],[/黄|金|gold/i,49]],(h>>>5)%360);
    return scene({kind,hue,speed:/静|遅|ゆっくり|slow/i.test(s)?.4:/速|疾|fast/i.test(s)?2:1,density:16+(h>>>11)%52,pulse:/強|激|低音|bass/i.test(s)?1:.7});
  }
  function midi(bytes){
    const [s,i,v]=bytes,t=s&240;
    if(!(t===144||t===176||t===128)||!Number.isInteger(i)||!Number.isInteger(v))return null;
    return {code:(t===176?'CC':'N')+(1+(s&15))+'/'+i,cc:t===176,value:t===128?0:v,press:t!==128&&v>0};
  }
  function assign(map,key,action){
    const out={};
    for(const [k,v] of Object.entries(map))if(v!==action&&k!==key)out[k]=v;
    out[key]=action;return out;
  }
  function quantize(beat,step){
    if(!step)return beat;
    return Math.ceil((beat-.000001)/step)*step;
  }
  function workflow(graph,prompt,upload){
    if(!graph||typeof graph!=='object'||Array.isArray(graph)||graph.nodes)throw Error('ComfyUIのAPI形式JSONを選んでください');
    const g=JSON.parse(JSON.stringify(graph));
    let count=0,usesImage=false;
    for(const n of Object.values(g)){
      if(!n||!n.inputs||typeof n.class_type!=='string')throw Error('API形式のノードを確認してください');
      for(const [k,v] of Object.entries(n.inputs)){
        if(typeof v!=='string')continue;
        if(v.includes('{{prompt}}')){count++;n.inputs[k]=v.split('{{prompt}}').join(prompt)}
        if(v==='{{image}}'){usesImage=true;if(!upload)throw Error('開始画像が必要です');n.inputs[k]=upload}
      }
    }
    if(!count)throw Error('正のプロンプト欄に {{prompt}} を入れてください');
    if(upload&&!usesImage)throw Error('画像を使う場合は LoadImage の image を {{image}} にしてください');
    return g;
  }
  function findVideo(outputs){
    for(const out of Object.values(outputs||{})){
      for(const field of ['videos','gifs','images','video']){
        const list=out?.[field];
        for(const item of Array.isArray(list)?list:[list]){
          if(item&&typeof item.filename==='string'&&/\.(mp4|webm)$/i.test(item.filename))return item;
        }
      }
    }
    throw Error('MP4/WebMの出力が見つかりません。動画保存ノードを確認してください');
  }
  function falURL(s,media=false){
    const u=new URL(s);
    if(u.protocol!=='https:'||u.username||u.password||u.port||
      !(media?/(^|\.)fal\.media$/.test(u.hostname):u.hostname==='queue.fal.run'&&u.pathname.startsWith('/fal-ai/wan/requests/')))throw Error('falの応答URLが想定外です');
    return u.href;
  }
  return {clamp,kinds,scene,quick,midi,assign,quantize,workflow,findVideo,falURL};
}