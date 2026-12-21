'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..');
process.chdir(root);
function src(name){return fs.readFileSync('src/'+name,'utf8')}
function run(args){
  const r=cp.spawnSync(process.execPath,args,{stdio:'inherit',windowsHide:true});
  if(r.error)throw r.error;
  if(r.status!==0)throw Error('Build step failed: '+args.join(' '));
}
const script=[
  "'use strict';",
  'const MARKUP='+JSON.stringify(src('desk.html'))+';',
  'const STYLE='+JSON.stringify(src('icons.css')+'\n'+src('theme.css'))+';',
  ...['core.js','providers.js','visuals.js','audio.js','window-ui.js','desk.js','host.js'].map(src),
  'launch();'
].join('\n');
fs.mkdirSync('dist',{recursive:true});
fs.writeFileSync('dist/Wavecue.cjs',script);
run(['--check','dist/Wavecue.cjs']);
run(['test/unit.cjs']);
if(process.argv.includes('--dev')){
  run(['dist/Wavecue.cjs']);
}else{
  if(process.platform!=='win32')throw Error('Run on Windows to create Wavecue.exe, or use --dev to start from source.');
  const [major,minor]=process.versions.node.split('.').map(Number);
  if(major<25||(major===25&&minor<5))throw Error('Use Node.js 26.x for Windows. For development with Node 22+, run node scripts/build.cjs --dev');
  fs.writeFileSync('sea-config.json',JSON.stringify({main:'dist/Wavecue.cjs',output:'dist/Wavecue.exe',disableExperimentalSEAWarning:true,useSnapshot:false,useCodeCache:false}));
  run(['--build-sea','sea-config.json']);
  if(fs.statSync('dist/Wavecue.exe').size<1000000)throw Error('Executable size check failed');
  fs.copyFileSync('README.md','dist/README.md');
  const hash=require('node:crypto').createHash('sha256').update(fs.readFileSync('dist/Wavecue.exe')).digest('hex');
  fs.writeFileSync('dist/SHA256.txt',hash+'  Wavecue.exe\r\n');
  console.log('Built dist/Wavecue.exe',hash);
}