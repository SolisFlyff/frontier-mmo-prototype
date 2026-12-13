import { makeSkills } from './frontier-skills.js?v=companions1';
export const races = [
  { id: 0, name: '아르카인', model: 'public/quality/combat/Character_1087358.glb', stats: [10, 11, 9, 9, 8, 11] },
  { id: 1, name: '울프킨', model: 'public/quality/combat/Character_1087409.glb', stats: [11, 10, 11, 8, 9, 9] },
  { id: 2, name: '실바린', model: 'public/quality/combat/Character_1087342.glb', stats: [8, 9, 9, 11, 11, 10] },
];

export const classes = [
  { id: 0, name: '수호기사', gear: '새벽벼리 장검과 해맞이 방패', kind: 'sword', color: 0xb88b5f, stats: [9, 9, 13, 0, 0, 5], skills: makeSkills(0) },
  { id: 1, name: '그림자추적자', gear: '그늘벼리 쌍단검', kind: 'dagger', color: 0x9d7677, stats: [11, 10, 10, 0, 0, 5], skills: makeSkills(1) },
  { id: 2, name: '바람사수', gear: '바람매듭 활과 화살통', kind: 'bow', color: 0x8eaa74, stats: [10, 12, 9, 0, 0, 5], skills: makeSkills(2) },
  { id: 3, name: '비전술사', gear: '노을결의 불씨', kind: 'staff', color: 0xcb7652, stats: [0, 0, 5, 11, 9, 11], skills: makeSkills(3) },
  { id: 4, name: '빛의사제', gear: '새벽빛 홀', kind: 'staff', color: 0xa9d1db, stats: [0, 0, 5, 10, 10, 11], skills: makeSkills(4) },
  { id: 5, name: '정령소환사', gear: '평원결 지팡이', kind: 'staff', color: 0xae96d9, stats: [0, 0, 10, 4, 12, 10], skills: makeSkills(5) },
];
export const statNames = ['힘', '민첩', '체력', '지능', '지혜', '정신'];

export function buildProfile(name, race, job) {
  const stats = race.stats.map((value, i) => value + job.stats[i]);
  return { name, race, job, stats, maxHp: 55 + stats[2] * 3, maxMp: 20 + stats[5] * 3 };
}
