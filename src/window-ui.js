// Desktop commands are adapters over the same buttons used by MIDI and hotkeys.
function WindowUI(){
  const $=id=>document.getElementById(id);
  const root=document.documentElement;
  const system=window.matchMedia('(prefers-color-scheme: dark)');
  const preference='wavecue-ui-theme';
  let choice='system';
  try{choice=localStorage.getItem(preference)||choice}catch{}
  function theme(mode,persist=true){
    choice=['light','dark','system'].includes(mode)?mode:'system';
    const dark=choice==='system'?system.matches:choice==='dark';
    root.dataset.theme=dark?'dark':'light';
    for(const item of document.querySelectorAll('[data-choice]')){
      item.setAttribute('aria-checked',String(item.dataset.choice===choice));
    }
    const button=$('themeQuick');
    button.textContent=dark?'ダーク':'ライト';
    button.dataset.icon=dark?'moon':'sun';
    button.setAttribute('aria-label',dark?'ライトに切り替え':'ダークに切り替え');
    if(persist)try{localStorage.setItem(preference,choice)}catch{}
  }
  theme(choice,false);
  system.addEventListener('change',()=>{if(choice==='system')theme('system',false)});
  $('themeQuick').onclick=()=>theme(root.dataset.theme==='light'?'dark':'light');

  const heads=[...document.querySelectorAll('.menu-trigger')];
  let owner=null,menu=null;
  function closeMenu(focus=false){
    if(!owner)return;
    menu.hidden=true;owner.setAttribute('aria-expanded','false');
    if(focus)owner.focus({preventScroll:true});
    owner=null;menu=null;
  }
  function openMenu(head,last=false){
    closeMenu();owner=head;
    menu=$(head.getAttribute('aria-controls'));menu.hidden=false;
    head.setAttribute('aria-expanded','true');
    const rect=head.getBoundingClientRect();
    menu.style.left=Math.max(5,Math.min(rect.left,innerWidth-menu.offsetWidth-6))+'px';
    menu.style.top=rect.bottom+3+'px';
    menu.style.maxHeight=Math.max(90,innerHeight-rect.bottom-12)+'px';
    menu.querySelectorAll('button')[last?menu.querySelectorAll('button').length-1:0].focus({preventScroll:true});
  }
  for(const head of heads){
    head.onclick=()=>owner===head?closeMenu(true):openMenu(head);
    head.onpointerenter=e=>{if(owner&&owner!==head&&e.pointerType==='mouse')openMenu(head)};
    head.onkeydown=e=>{
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();e.stopPropagation();openMenu(head,e.key==='ArrowUp')}
    };
  }
  for(const item of document.querySelectorAll('.flyout button')){
    item.onclick=()=>{
      const button=$(item.dataset.command);closeMenu(true);
      if(item.dataset.choice)theme(item.dataset.choice);
      else if(button)button.click();
    };
  }
  document.addEventListener('pointerdown',e=>{
    if(menu&&!menu.contains(e.target)&&!e.target.closest('.menu-trigger'))closeMenu();
  },true);
  window.addEventListener('resize',()=>closeMenu());
  window.addEventListener('blur',()=>closeMenu());
  window.addEventListener('scroll',()=>closeMenu(),{passive:true});
  function handleKeys(e){
    if(e.isComposing||$('popup').open)return false;
    if(menu){
      const entries=[...menu.querySelectorAll('button')];
      const i=entries.indexOf(document.activeElement);
      if(e.key==='Tab'){closeMenu(true);return true}
      if(e.key==='Enter'||e.key===' ')return true;
      e.preventDefault();
      switch(e.key){
        case 'Escape':closeMenu(true);break;
        case 'ArrowLeft':case 'ArrowRight':
          openMenu(heads[(heads.indexOf(owner)+(e.key==='ArrowLeft'?-1:1)+heads.length)%heads.length]);break;
        case 'ArrowDown':case 'ArrowUp':
          entries[(i+(e.key==='ArrowDown'?1:-1)+entries.length)%entries.length].focus();break;
        case 'Home':entries[0].focus();break;
        case 'End':entries.at(-1).focus();break;
      }
      return true;
    }
    if(e.key==='Escape'&&!$('createPanel').hidden){
      e.preventDefault();$('hideCreate').click();return true;
    }
    if(e.repeat||e.altKey||e.metaKey)return false;
    const command=e.code==='F1'?'help':e.ctrlKey&&e.code==='KeyO'?(e.shiftKey?'restore':'add'):
      e.ctrlKey&&e.code==='KeyS'?'save':null;
    if(command){e.preventDefault();$(command).click();return true}
    return false;
  }
  return {handleKeys};
}