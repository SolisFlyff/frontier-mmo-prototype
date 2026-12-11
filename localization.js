export const GUIDE_NAME = '경비대장 숀돌레온';
export const GUIDE_ID = 26022;
export const QUEST_NAME = '황혼 초소의 첫걸음';
export const GUIDE_DIALOG = '황혼 초소에 온 걸 환영한다. 동쪽 훈련장의 허수아비에 기술을 써 봐라. 평원으로 나서기 전 몸을 풀어 두는 게 좋을 거다.';

const names = {
  '1. Battalion Leader':'제1대대장','2. Battalion Leader':'제2대대장','3. Battalion Leader':'제3대대장',
  'Altar of origin':'태초의 제단',Bahid:'바히드',Behemoth:'베헤모스',Belken:'벨켄',Biseira:'비세이라',
  'Black Horse':'풀려난 흑마',Buane:'부아네',Daekamson:'대캄손',Haitam:'하이탐',Haseyd:'하세이드',Hojisen:'호지센',
  Immortal:'불멸의 기사','Leader of the attackers':'습격대장','Miracle Broom':'신비한 빗자루',
  'Obsidian Dragon':'흑요석 용',Owayn:'오웨인',Peter:'피터',Ramati:'라마티','Sapphire Dragon':'청옥 용',
  Seina:'세이나',Shondoleon:GUIDE_NAME,'Snow Kitsune':'설원 구미호',Soilia:'소일리아',Solar:'솔라르',
  Temisus:'테미수스',Tom:'톰','Training Sword':'황혼의 훈련 허수아비','Training Wand':'황혼의 마력 허수아비',
  Vermont:'버몬트',
};
const titles = {
  "Manoeuvre Group 'Desert'":'사막 기동대','Castle Gate Guard':'성문 경비병','Overall Commander':'원정대 총사령관',
  Recruit:'신병','Red Wolf':'붉은 늑대단',Freed:'방랑 군마','Training Leader':'훈련 교관',
  "Kamilt's Henchman":'카밀트의 심복',Coward:'겁 많은 마을 주민','Training Supervisor':'황혼 초소 경비대',
  'Kaos monk':'카오스 수도회','Vice Commander':'원정대 부사령관',"Peter's Friend":'피터의 친구',
  Blunt:'근접 훈련 표적',Broken:'마법 훈련 표적','Leader of the Guards':'수비대 지휘관',
};

export function localizedNpc(source) {
  const guide=source.raw_id===GUIDE_ID;
  const practice=source.npc_type===7 && /^Training /i.test(source.name);
  const name=names[source.name] || (/^[\p{Script=Hangul}\s]+$/u.test(source.name) ? source.name : practice ? '황혼의 훈련 표적' : '황혼 초소 주민');
  const title=titles[source.title] || '';
  return {name,title,guide,practice};
}
