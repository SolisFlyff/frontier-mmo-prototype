export const races = [
  { id: 0, name: '아르카인', model: 'public/quality/combat/Character_1087358.glb', stats: [10, 11, 9, 9, 8, 11] },
  { id: 1, name: '울프킨', model: 'public/quality/combat/Character_1087409.glb', stats: [11, 10, 11, 8, 9, 9] },
  { id: 2, name: '실바린', model: 'public/quality/combat/Character_1087342.glb', stats: [8, 9, 9, 11, 11, 10] },
];

const hit = (id, name, icon, cooldown, range, damage, cost = 0) => ({ id, name, icon, cooldown, range, damage, cost });
const aid = (id, name, icon, cooldown, heal, cost = 0) => ({ id, name, icon, cooldown, heal, cost });
export const classes = [
  { id: 0, name: '수호기사', gear: '새벽벼리 장검과 해맞이 방패', kind: 'sword', color: 0xb88b5f, stats: [9, 9, 13, 0, 0, 5], skills: [
    hit(38, '성벽 가르기', '⚔', .6, 3, 16), hit(100, '여명 짓누르기', '◆', 5, 3, 31, 9),
    hit(101, '맞받는 철빛', '✦', 3, 3, 24, 7), hit(113, '성채의 포효', '◉', 28, 5, 40, 16),
  ] },
  { id: 1, name: '그림자추적자', gear: '그늘벼리 쌍단검', kind: 'dagger', color: 0x9d7677, stats: [11, 10, 10, 0, 0, 5], skills: [
    hit(31, '그늘 파고들기', '⚔', .6, 3, 15), hit(228, '저문 칼날', '◆', 9, 3, 45, 13),
    hit(211, '밤실 가르기', '✦', 9, 3, 33, 9), hit(237, '잔영 흩뿌리기', '◉', 16, 4, 23, 10),
  ] },
  { id: 2, name: '바람사수', gear: '바람매듭 활과 화살통', kind: 'bow', color: 0x8eaa74, stats: [10, 12, 9, 0, 0, 5], skills: [
    hit(33, '산들깃 사격', '➤', .8, 22, 13), hit(313, '질풍 매듭', '◆', 5, 22, 25, 8),
    hit(317, '바람꿰기', '✦', 3, 22, 20), hit(319, '저녁별 화살', '◉', 12, 22, 38, 14),
  ] },
  { id: 3, name: '비전술사', gear: '노을결의 불씨', kind: 'staff', color: 0xcb7652, stats: [0, 0, 5, 11, 9, 11], skills: [
    hit(34, '노을결 탄환', '✦', 1.2, 21, 14, 2), hit(410, '붉은 지평', '◆', 16, 20, 48, 15),
    hit(422, '서릿결 울타리', '❄', 18, 8, 30, 12), hit(418, '휘몰이 고리', '◉', 16, 9, 32, 13),
  ] },
  { id: 4, name: '빛의사제', gear: '새벽빛 홀', kind: 'staff', color: 0xa9d1db, stats: [0, 0, 5, 10, 10, 11], skills: [
    hit(34, '노을결 탄환', '✦', 1.2, 21, 12, 2), aid(509, '새벽빛 잇기', '✚', 16, 32, 11),
    aid(511, '빛무리 축복', '◈', 24, 45, 17), aid(533, '첫빛 나눔', '◉', 4, 8, 6),
  ] },
  { id: 5, name: '정령소환사', gear: '평원결 지팡이', kind: 'staff', color: 0xae96d9, stats: [0, 0, 10, 4, 12, 10], skills: [
    hit(34, '노을결 탄환', '✦', 1.2, 21, 13, 2), hit(600, '성소 잔불', '➤', 5, 20, 26, 7),
    hit(604, '평원 울림', '◆', 3, 20, 22), { id: 618, name: '풀빛 벗 부르기', icon: '◉', cooldown: 12, summon: true, cost: 12 },
  ] },
];
export const statNames = ['힘', '민첩', '체력', '지능', '지혜', '정신'];

export function buildProfile(name, race, job) {
  const stats = race.stats.map((value, i) => value + job.stats[i]);
  return { name, race, job, stats, maxHp: 55 + stats[2] * 3, maxMp: 20 + stats[5] * 3 };
}
