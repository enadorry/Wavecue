// One Web Audio graph for speakers, the spectrum display and the recording.
// Live microphone / desktop capture is deliberately routed to analysis only.
function AudioMixer(){
  const context=new AudioContext({latencyHint:'interactive'});
  const a=context.createGain(),b=context.createGain(),bgm=context.createGain();
  const output=context.createGain(),guard=context.createDynamicsCompressor();
  guard.threshold.value=-3;guard.knee.value=3;guard.ratio.value=15;
  guard.attack.value=.002;guard.release.value=.12;
  const analyser=context.createAnalyser(),record=context.createMediaStreamDestination();
  analyser.fftSize=2048;analyser.smoothingTimeConstant=.68;
  analyser.minDecibels=-82;analyser.maxDecibels=-15;
  const buses=[a,b,bgm];
  for(const bus of buses)bus.connect(guard);
  guard.connect(output);output.connect(context.destination);output.connect(record);output.connect(analyser);
  const sources=new WeakMap(),levels=new Map();
  function gain(node,value){
    if(levels.get(node)===value)return;
    if(!levels.has(node))node.gain.value=value;
    else node.gain.setTargetAtTime(value,context.currentTime,.008);
    levels.set(node,value);
  }
  function update(mix,overlay,volumes,master){
    // For overlay effects A stays underneath B. In normal mode both decks fade.
    const angle=mix*Math.PI/2;
    gain(a,volumes[0]*(overlay?1:mix===1?0:Math.cos(angle)));
    gain(b,volumes[1]*Math.sin(angle));
    gain(output,master);
  }
  function route(el,bus){
    let source=sources.get(el);
    if(!source){
      source=context.createMediaElementSource(el);
      sources.set(el,source);
    }
    source.disconnect();
    source.connect(buses[bus]);
    el.muted=false;
  }
  function disconnect(el){
    if(el)sources.get(el)?.disconnect();
  }
  function unlock(){
    if(context.state!=='running')return context.resume();
    return Promise.resolve();
  }
  return {context,analyser,update,route,disconnect,unlock,
    recordingTrack:()=>record.stream.getAudioTracks()[0].clone()};
}