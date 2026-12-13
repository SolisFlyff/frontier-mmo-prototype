import { toggleHudDialog } from './hud-dialogs.js?v=accounts1';
import { advancement, attributes, catalogue, emblems, statInfo, statKeys, statLabels } from './frontier-progression.js?v=companions1';
import { mountPreview, attachEquipment } from './village-equipment.js?v=companions1';
import { vanity } from './frontier-vanity.js?v=companions1';

import { classes } from './village-roster.js?v=companions1';

import {guildInfo,tier} from './academy.js?v=companions1';
const $=id=>document.getElementById(id);
const node=(tag,text)=>{const element=document.createElement(tag);if(text!==undefined)element.textContent=text;return element;};
const button=(text,action)=>{const element=node('button',text);element.type='button';element.onclick=action;return element;};
export function progressionPanels({profile,avatar,actor,read,write,level,items,notify,toggleMount}){
  let preview, selected=catalogue[0];
  const stats=$('stats-dialog'), guild=$('guild-dialog'), shop=$('shop-dialog');
  function update(mutator){
    const state=structuredClone(read());
    mutator(state);
    write(advancement(state,level()));
  }
  function renderStats(){
    const state=read(),a=attributes(profile,state,items());
    $('stats-summary').textContent='전투력 '+Math.round(100+a.physical+a.magic+a.defense*2+level()*3)+
      ' · 물리/마법 방어 '+a.defense.toFixed(1)+' / '+a.resist.toFixed(1)+
      ' · 치명타 '+(a.critical*100).toFixed(1)+'% · 회피 '+(a.evade*100).toFixed(1)+'% · 질주 '+a.speed.toFixed(1)+' m/s';
    $('stats-points').textContent='잔여 스탯 포인트 '+state.left+' · HP '+a.maxHp+' · MP '+a.maxMp;
    $('stats-list').replaceChildren(...statKeys.map(key=>{
      const row=node('div');row.className='progress-row';
      row.append(node('strong',statLabels[key]+' +'+state.stats[key]),node('small',statInfo[key]));
      const add=button('+',()=>{if(read().left>0)update(copy=>copy.stats[key]++);renderStats();});
      add.setAttribute('aria-label',statLabels[key]+' 증가');
      add.disabled=state.left<=0;
      row.append(add);
      return row;
    }));
  }
  function mount(host,wearing){
    preview?.dispose();
    preview=mountPreview(host,profile,avatar);
    preview.owner=host.closest('dialog');
    attachEquipment(preview.actor,actor.currentEquipment??[]);
    vanity(preview.actor,wearing,null,true);
    preview.animate(()=>{});
  }
  function tabs(id,panes){
 const buttons=Array.from($(id).children);
 buttons.forEach((b,i)=>b.onclick=()=>panes.forEach((p,j)=>{
 $(p).hidden=i!==j;buttons[j].setAttribute('aria-pressed',String(i===j));
 }));buttons[0].click();
 }
 tabs('art-tabs',['skill-list','art-index']);tabs('guild-tabs',['guild-people','guild-board','guild-chart']);
 function renderGuild(){
    const state=read(),g=state.guild;
    $('guild-create').hidden=Boolean(g);
    $('guild-owned').hidden=!g;
    if(!g)return;guildInfo(g);
    const info=attributes(profile,state,items());
    $('guild-nameplate').textContent=g.emblem+' '+g.name+' · 길드 Lv. '+info.guildLevel;
    const founder=node('li',profile.name+' · 길드장 · Lv. '+level()+' · '+profile.job.name+' · 현재 접속');
    $('guild-roster').replaceChildren(founder,...g.members.map(member=>{
      const row=node('li',member.name+' · '+(member.rank==='officer'?'부길드장':'길드원')+' · Lv. '+member.level+
        ' · '+classes[member.job].name+' · 접속 미확인 ');
      row.append(button(member.rank==='officer'?'강등':'승급',()=>{
 update(copy=>{const m=copy.guild.members.find(x=>x.name===member.name);m.rank=m.rank==='officer'?'member':'officer'});renderGuild();
 }));row.append(button('삭제',()=>{
        update(copy=>{copy.guild.members=copy.guild.members.filter(entry=>entry.name!==member.name);});
        renderGuild();
      }));
      return row;
    }));
    $('guild-bonus').textContent='여명 결속 · 경험치 +4% / 공격력 +2.5% · 길드 경험치 '+g.xp;
    $('guild-notice').value=g.notice;
  }
  function renderShop(){
    const state=read();
    $('shop-diamonds').textContent='◇ '+state.diamonds+' 테스트 다이아';
    $('shop-list').replaceChildren(...catalogue.map(item=>{
      const row=button(item.icon+' '+item.name+' · '+(state.owned.includes(item.id)?'보유':item.price+' ◇'),()=>{
        selected=item;renderShop();previewSelection();
      });
      row.setAttribute('aria-pressed',String(item===selected));
      return row;
    }));
    const race=profile.race.id;
  $('shop-detail').textContent=selected.slot==='mount'?selected.description.replace('#'+selected.petId,'#'+(selected.petId+race))+' · 모델 #'+(selected.monsterId+(selected.petId<=768?race:0)):selected.description;
    const buy=$('shop-buy'),owned=state.owned.includes(selected.id);
    buy.disabled=!owned&&state.diamonds<selected.price;
    buy.textContent=owned?(state.wearing[selected.slot]===selected.id?'장착 해제':'장착'):'구매 및 장착';
  }
  function previewSelection(){
    mount($('shop-preview'),{...read().wearing,[selected.slot]:selected.id});
  }
  $('stats-reset').onclick=()=>{
    if(!read().left&&statKeys.every(k=>!read().stats[k]))return;
    update(copy=>{for(const key of statKeys)copy.stats[key]=0;});
    renderStats();
  };
  $('guild-member-job').replaceChildren(...classes.map(entry=>new Option(entry.name,String(entry.id))));
  $('guild-add-member').onsubmit=event=>{
    event.preventDefault();
    const field=$('guild-member-name'),name=field.value.normalize('NFKC').trim();
    if(!/^[\p{L}\p{N}_]{2,16}$/u.test(name)||name===profile.name||read().guild.members.some(m=>m.name===name)){
      field.setCustomValidity('사용할 수 없는 이름이거나 이미 명부에 있습니다.');field.reportValidity();return;
    }
    const count=read().guild.members.length+1;
 if(count>=tier(count).capacity){notify('길드 정원이 가득 찼습니다');return;}
 update(copy=>copy.guild.members.push({name,rank:$('guild-member-rank').value,
      level:Number($('guild-member-level').value),job:Number($('guild-member-job').value)}));
    field.value='';
    renderGuild();
  };
  $('guild-member-name').oninput=event=>event.target.setCustomValidity('');
  $('guild-emblem').replaceChildren(...emblems.map(value=>new Option(value,value)));
  $('guild-create').onsubmit=event=>{
    event.preventDefault();
    const field=$('guild-name'),name=field.value.normalize('NFKC').trim();
    if(!/^[\p{L}\p{N} _-]{2,16}$/u.test(name)){field.setCustomValidity('길드명은 2~16자로 입력하세요.');field.reportValidity();return;}
    update(copy=>{copy.guild={name,emblem:$('guild-emblem').value,notice:'',xp:0};});
    renderGuild();
  };
  $('guild-name').oninput=event=>event.target.setCustomValidity('');
  $('guild-save-notice').onclick=()=>{
    update(copy=>{if(copy.guild)copy.guild.notice=$('guild-notice').value.trim();});
    notify('길드 공지를 저장했습니다.');
  };
  $('shop-topup').onclick=()=>{update(copy=>copy.diamonds+=300);renderShop();};
  $('shop-buy').onclick=()=>{
    const state=read();
    if(!state.owned.includes(selected.id)&&state.diamonds<selected.price)return;
    update(copy=>{
      if(!copy.owned.includes(selected.id)){
        copy.diamonds-=selected.price;
        copy.owned.push(selected.id);
      }
      if(copy.wearing[selected.slot]===selected.id)delete copy.wearing[selected.slot];
      else copy.wearing[selected.slot]=selected.id;
    });
    renderShop();
    mount($('shop-preview'),read().wearing);
  };
  $('mount-toggle').onclick=toggleMount;
  for(const [trigger,dialog,render] of [
    ['stats-open',stats,()=>{renderStats();mount($('stats-preview'),read().wearing);}],
    ['guild-open',guild,renderGuild],
    ['shop-open',shop,()=>{renderShop();previewSelection();}],
  ]){
    $(trigger).onclick=()=>{if(toggleHudDialog(dialog))render();};
    if(dialog!==guild)dialog.addEventListener('close',()=>{if(preview?.owner===dialog){preview.dispose();preview=null;}});
  }
}
