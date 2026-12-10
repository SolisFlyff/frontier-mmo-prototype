// IDs and attribute modifiers follow TRACECHART and TCLASSCHART.
export const races = [
  { id: 0, name: '인간', model: 'public/quality/actors/Character_1087358.glb', stats: [10, 11, 9, 9, 8, 11] },
  { id: 1, name: '야수족', model: 'public/quality/actors/Character_1087409.glb', stats: [11, 10, 11, 8, 9, 9] },
  { id: 2, name: '요정', model: 'public/quality/actors/Character_1087342.glb', stats: [8, 9, 9, 11, 11, 10] },
];

const hit = (id, name, icon, cooldown, range, damage, cost = 0) => ({ id, name, icon, cooldown, range, damage, cost });
const aid = (id, name, icon, cooldown, heal, cost = 0) => ({ id, name, icon, cooldown, heal, cost });
export const classes = [
  { id: 0, name: '전사', gear: '훈련용 검과 방패', kind: 'sword', color: 0xb88b5f, stats: [9, 9, 13, 0, 0, 5], skills: [
    hit(38, '용맹한 일격', '⚔', .6, 3, 16), hit(100, '압도', '◆', 5, 3, 31, 9),
    hit(101, '반격', '✦', 3, 3, 24, 7), hit(113, '전투 함성', '◉', 28, 5, 40, 16),
  ] },
  { id: 1, name: '암살자', gear: '훈련용 쌍단검', kind: 'dagger', color: 0x9d7677, stats: [11, 10, 10, 0, 0, 5], skills: [
    hit(31, '급습', '⚔', .6, 3, 15), hit(228, '사신의 일격', '◆', 9, 3, 45, 13),
    hit(211, '절개', '✦', 9, 3, 33, 9), hit(237, '현혹', '◉', 16, 4, 23, 10),
  ] },
  { id: 2, name: '궁수', gear: '훈련용 활과 화살통', kind: 'bow', color: 0x8eaa74, stats: [10, 12, 9, 0, 0, 5], skills: [
    hit(33, '이동 사격', '➤', .8, 22, 13), hit(313, '전투 화살', '◆', 5, 22, 25, 8),
    hit(317, '무자비한 사격', '✦', 3, 22, 20), hit(319, '폭발 화살', '◉', 12, 22, 38, 14),
  ] },
  { id: 3, name: '마법사', gear: '훈련용 불꽃 지팡이', kind: 'staff', color: 0xcb7652, stats: [0, 0, 5, 11, 9, 11], skills: [
    hit(34, '마력탄', '✦', 1.2, 21, 14, 2), hit(410, '지옥불', '◆', 16, 20, 48, 15),
    hit(422, '서리 감옥', '❄', 18, 8, 30, 12), hit(418, '돌풍', '◉', 16, 9, 32, 13),
  ] },
  { id: 4, name: '사제', gear: '훈련용 빛의 지팡이', kind: 'staff', color: 0xa9d1db, stats: [0, 0, 5, 10, 10, 11], skills: [
    hit(34, '마력탄', '✦', 1.2, 21, 12, 2), aid(509, '치유', '✚', 16, 32, 11),
    aid(511, '집단 치유', '◈', 24, 45, 17), aid(533, '피의 제물', '◉', 4, 8, 6),
  ] },
  { id: 5, name: '소환사', gear: '훈련용 소환 지팡이', kind: 'staff', color: 0xae96d9, stats: [0, 0, 10, 4, 12, 10], skills: [
    hit(34, '마력탄', '✦', 1.2, 21, 13, 2), hit(600, '마나 미사일', '➤', 5, 20, 26, 7),
    hit(604, '무자비한 공격', '◆', 3, 20, 22), { id: 618, name: '야수 소환', icon: '◉', cooldown: 12, summon: true, cost: 12 },
  ] },
];
export const statNames = ['힘', '민첩', '체력', '지능', '지혜', '정신'];

export function buildProfile(name, race, job) {
  const stats = race.stats.map((value, i) => value + job.stats[i]);
  return { name, race, job, stats, maxHp: 55 + stats[2] * 3, maxMp: 20 + stats[5] * 3 };
}
