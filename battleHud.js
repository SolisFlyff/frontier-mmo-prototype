import * as THREE from 'three';

const projected=new THREE.Vector3();
export function floatingText(layer){
  const active=[];
  return {
    show(text,anchor,kind='normal',lifetime=900){
      const node=document.createElement('span');
      node.className='float-text '+kind;
      node.textContent=text;
      layer.append(node);
      active.push({node,anchor,kind,start:performance.now(),lifetime});
    },
    update(camera,now){
      for(let i=active.length-1;i>=0;i--){
        const entry=active[i],t=(now-entry.start)/entry.lifetime;
        if(t>=1){entry.node.remove();active.splice(i,1);continue;}
        const world=typeof entry.anchor==='function'?entry.anchor():entry.anchor;
        if(!world)continue;
        projected.copy(world);
        projected.y+=entry.kind==='speech'?2.45:2.0+Math.max(0,t)*1.15;
        projected.project(camera);
        entry.node.hidden=projected.z>1||projected.z< -1||Math.abs(projected.x)>1||Math.abs(projected.y)>1;
        entry.node.style.left=(50+projected.x*50)+'%';
        entry.node.style.top=(50-projected.y*50)+'%';
        entry.node.style.opacity=String(Math.min(1,Math.max(0,(1-t)*3)));
      }
    }
  };
}

export function setupChat({author,onSay}){
  const panel=document.getElementById('chat-panel'), log=document.getElementById('chat-log');
  const input=document.getElementById('chat-entry'),toggle=document.getElementById('chat-toggle');
  const records=[];
  let filter='all',expanded=false;
  function append(message){
    if(!message||typeof message.text!=='string')return;
    const text=message.text.trim().slice(0,240);
    if(!text)return;
    records.push({kind:message.kind==='chat'?'chat':'system',author:String(message.author||'').slice(0,24),text});
    if(records.length>100)records.shift();
    render();
  }
  function render(){
    const visible=filter==='all'?records:records.filter(row=>row.kind==='system');
    const shown=expanded?visible:visible.slice(-2);
    log.replaceChildren(...shown.map(message=>{
      const row=document.createElement('li');
      row.className=message.kind;
      if(message.author){
        const name=document.createElement('b');name.textContent=message.author+' ';
        row.append(name);
      }
      row.append(document.createTextNode(message.text));
      return row;
    }));
    log.scrollTop=log.scrollHeight;
  }
  toggle.onclick=()=>{
    expanded=!expanded;
    panel.classList.toggle('expanded',expanded);
    toggle.setAttribute('aria-expanded',String(expanded));
    render();
  };
  for(const tab of document.querySelectorAll('[data-chat-tab]')){
    tab.onclick=()=>{
      filter=tab.dataset.chatTab;
      for(const other of document.querySelectorAll('[data-chat-tab]')) other.setAttribute('aria-pressed',String(other===tab));
      render();
    };
  }
  document.getElementById('chat-form').onsubmit=event=>{
    event.preventDefault();
    const text=input.value.trim().slice(0,160);
    if(!text)return;
    const message={kind:'chat',author,text};
    append(message);
    onSay(text);
    document.dispatchEvent(new CustomEvent('frontier:chat:outgoing',{detail:message}));
    input.value='';
  };
  document.addEventListener('frontier:chat:incoming',event=>append({...event.detail,kind:'chat'}));
  return {system:text=>append({kind:'system',text})};
}
