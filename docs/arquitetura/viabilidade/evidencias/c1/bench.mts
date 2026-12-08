// Mede consultas e tempo de loadStudentSituation / contexto do Tutor no seed de demonstração.
// Uso: WT=<worktree> npx tsx bench.ts
const WT = process.env.WT!;
const { openDb } = await import(`${WT}/apps/api/src/db/db.ts`);
const { seedDemo } = await import(`${WT}/apps/api/src/seed/demo.ts`);
const { loadStudentSituation } = await import(`${WT}/apps/api/src/modules/situation/index.ts`);
const { loadStudyData, studyDataFrom } = await import(`${WT}/apps/api/src/modules/chat/study-context.ts`);
const { studyPlanContext } = await import(`${WT}/apps/api/src/modules/plan/repo.ts`);

const NOW = new Date('2026-10-23T15:00:00.000Z');
const TODAY = '2026-10-23';
const db = openDb(':memory:');
await seedDemo(db, { now: NOW, admin: { email: 'admin@edumind.local', password: 'admin12345', name: 'Admin' } });
const user = db.prepare("select id from users where email = 'aluno@edumind.local'").get() as { id: number };
const hasProfile = db.prepare('select count(*) c from study_profiles where user_id = ?').get(user.id) as { c: number };

let count = 0;
const realPrepare = db.prepare.bind(db);
(db as any).prepare = (sql: string) => { count++; return realPrepare(sql); };

function measure(label: string, fn: () => unknown, n = 2000) {
  count = 0; fn(); const q = count;
  for (let i = 0; i < 200; i++) fn(); // aquecimento
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < n; i++) fn();
  const us = Number(process.hrtime.bigint() - t0) / 1000 / n;
  console.log(`${label.padEnd(58)} consultas=${String(q).padStart(2)}  tempo médio=${us.toFixed(1)} µs`);
}

const rows = (t: string) => (realPrepare(`select count(*) c from ${t} where user_id = ?`).get(user.id) as any).c;
console.log(`seed: aluno id=${user.id}, perfil de estudo=${hasProfile.c}, aulas=${rows('lessons')}, trabalhos=${rows('assignments')}, sessões=${rows('study_sessions')}, materiais=${rows('materials')}`);
console.log(`tópicos=${(realPrepare('select count(*) c from topics t join subjects s on s.id=t.subject_id where s.user_id=?').get(user.id) as any).c}, disciplinas=${rows('subjects')}`);

measure('loadStudentSituation', () => loadStudentSituation(db, user.id, TODAY));
const { dateInZone } = await import(`${WT}/apps/api/src/lib/dates.ts`);
const done = (realPrepare("select count(*) c from topics t join subjects s on s.id=t.subject_id where s.user_id=? and t.status='concluido' and t.done_at is not null").get(user.id) as any).c;
console.log(`tópicos concluídos com done_at (cada um chama dateInZone): ${done}`);
measure('dateInZone x1 (new Intl.DateTimeFormat a cada chamada)', () => dateInZone(NOW), 5000);
measure('loadStudentSituation, só as 7 consultas SQL (sem montar)', () => {
  const u = user.id;
  realPrepare('select weekly_goal_minutes from users where id = ?').get(u);
  realPrepare('select id, name, color, target_average from subjects where user_id = ? order by name collate nocase, id').all(u);
  realPrepare('select t.id, t.subject_id, t.title, t.status, t.due_date, t.done_at from topics t join subjects s on s.id = t.subject_id where s.user_id = ? order by t.subject_id, t.position, t.id').all(u);
  realPrepare('select id, subject_id, title, due_date, status, grade, weight from assignments where user_id = ? order by due_date, id').all(u);
  realPrepare('select subject_id, date, topic from lessons where user_id = ? and date between ? and ? order by date, start_time, id').all(u, '2026-10-20', '2026-11-06');
  realPrepare('select subject_id, sum(minutes) as minutes from study_sessions where user_id = ? and day > ? and day <= ? group by subject_id').all(u, '2026-10-09', TODAY);
  realPrepare(`select subject_id, json_extract(folders, '$[0]') as folder, count(*) as n from materials where user_id = ? and status = 'ok' and json_extract(folders, '$[0]') is not null group by subject_id, folder order by subject_id, n desc, folder`).all(u);
});
measure('loadStudyData (Tutor, visão geral)', () => loadStudyData(db, user.id, null, TODAY));
const sid = (realPrepare('select id from subjects where user_id = ? order by id limit 1').get(user.id) as any).id;
measure('loadStudyData (Tutor, uma disciplina)', () => loadStudyData(db, user.id, sid, TODAY));

// Com diagnóstico: grava um perfil para medir o caminho completo do turno do chat.
realPrepare("insert or replace into study_profiles (user_id, answers, created_at, updated_at) values (?, ?, ?, ?)").run(
  user.id,
  JSON.stringify({ weeklyHours: 8, days: [1,2,3,4,5], period: 'noite', focus: 'medio', strategies: ['reler'], examPrep: 'vespera', assignmentStart: 'perto_do_prazo', selfCheck: 'familiar', hardSubjects: [], anxiety: 'nervoso', distraction: 'celular', practice: 'questoes', goal: 'passar' }),
  NOW.toISOString(), NOW.toISOString(),
);
measure('studyPlanContext (com diagnóstico: perfil+situação+motor)', () => studyPlanContext(db, user.id, null, loadStudentSituation(db, user.id, TODAY)));
measure('turno do chat (depois): loadStudyData + studyPlanContext', () => { const sit = loadStudentSituation(db, user.id, TODAY); studyDataFrom(sit, null); studyPlanContext(db, user.id, null, sit); });

// Escala: 10x mais dados (mesmo aluno), para ver se cresce linear.
const subjects = realPrepare('select id from subjects where user_id = ?').all(user.id) as { id: number }[];
const ins = db.transaction(() => {
  for (let i = 0; i < 400; i++) {
    const s = subjects[i % subjects.length]!.id;
    realPrepare("insert into topics (subject_id, title, position, status, done_at) values (?, ?, ?, ?, ?)").run(s, `T${i}`, 1000 + i, i % 2 ? 'concluido' : 'pendente', i % 2 ? NOW.toISOString() : null);
    realPrepare("insert into assignments (user_id, subject_id, external_id, title, due_date, status, grade, updated_at) values (?, ?, ?, ?, ?, 'pendente', null, 'x')").run(user.id, s, `x${i}`, `A${i}`, `2026-${String(9 + (i % 3)).padStart(2,'0')}-${String(1 + (i % 28)).padStart(2,'0')}`);
    for (let k = 0; k < 5; k++) realPrepare('insert into study_sessions (user_id, subject_id, started_at, day, minutes) values (?, ?, ?, ?, 30)').run(user.id, s, NOW.toISOString(), `2026-10-${String(1 + ((i + k) % 23)).padStart(2,'0')}`);
  }
});
ins();
console.log(`\ncom +400 tópicos, +400 trabalhos, +2000 sessões de estudo:`);
measure('loadStudentSituation', () => loadStudentSituation(db, user.id, TODAY), 300);
measure('turno do chat (depois): loadStudyData + studyPlanContext', () => { const sit = loadStudentSituation(db, user.id, TODAY); studyDataFrom(sit, null); studyPlanContext(db, user.id, null, sit); }, 300);
