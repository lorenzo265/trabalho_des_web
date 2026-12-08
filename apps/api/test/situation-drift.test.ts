import { describe, expect, it } from 'vitest';
import type { LlmClient, TutorRequest } from '../src/modules/chat/llm';
import { renderTutorPrompt, toPlainChat } from '../src/modules/chat/prompt';
import { summarizeStudy } from '../src/modules/chat/study-context';
import { makeApp, sseParser, signup } from './helpers';

/**
 * Leitores da Situação do aluno que discordavam entre si (antes do módulo `situation/`).
 * Cada teste monta UMA entrada e confere que dois leitores dão a mesma resposta.
 */

class Recorder implements LlmClient {
  readonly mode = 'demo' as const;
  requests: TutorRequest[] = [];
  async *stream(req: TutorRequest) {
    this.requests.push(req);
    yield 'ok';
  }
}

describe('"a fazer": Tutor e Plano olham os mesmos trabalhos', () => {
  it('8 trabalhos esquecidos de meses atrás não escondem do Tutor o que vence amanhã', async () => {
    const llm = new Recorder();
    const t = makeApp({ llm });
    const { agent, user } = await signup(t.app);
    const subject = (await agent.post('/api/subjects').send({ name: 'Cálculo', color: '#2563EB' })).body;
    // O LEX deixa como "pendente" para sempre o trabalho que o aluno não entregou.
    const ins = t.db.prepare(
      `insert into assignments (user_id, subject_id, external_id, title, due_date, status, grade, updated_at)
       values (?, ?, ?, ?, ?, 'pendente', null, 'x')`,
    );
    for (let i = 1; i <= 8; i++) ins.run(user.id, subject.id, `old${i}`, `Lista antiga ${i}`, `2026-09-0${i}`);
    ins.run(user.id, subject.id, 'next', 'Relatório final', '2026-11-07');

    const thread = (await agent.post('/api/chats').send({ subjectId: subject.id })).body;
    await agent.post(`/api/chats/${thread.id}/messages`).send({ content: 'o que faço?', today: '2026-11-06' }).buffer(true).parse(sseParser);
    const req = llm.requests.at(-1)!;

    // O Plano de estudos (mesmo aluno, mesmo dia) coloca o relatório na semana...
    const plan = (await agent.get('/api/study-plan?today=2026-11-06')).body;
    const planned = plan.days.flatMap((d: any) => d.items).filter((i: any) => i.kind === 'trabalho').map((i: any) => i.title);
    expect(planned.some((x: string) => x.includes('Relatório final'))).toBe(true);
    // ...e o Tutor enxerga o mesmo trabalho (texto da IA real e resumo da demonstração), com os antigos só contados.
    const system = toPlainChat(renderTutorPrompt(req)).system;
    expect(system).toContain('Relatório final — prazo 2026-11-07 (amanhã), a fazer');
    expect(system).not.toContain('Lista antiga');
    expect(system).toContain('8 trabalhos antigos ainda constam como a fazer');
    expect(summarizeStudy(req.study).nextDue).toEqual({ title: 'Relatório final', dueDate: '2026-11-07' });
  });
});

describe('"hoje": semana e plano usam o mesmo dia quando o cliente não manda a data', () => {
  it('domingo 22:30 em São Paulo (segunda 01:30 em UTC)', async () => {
    const t = makeApp();
    t.clock.set('2026-11-09T01:30:00.000Z');
    const { agent } = await signup(t.app);
    const plan = (await agent.get('/api/study-plan')).body;
    const week = (await agent.get('/api/stats/week')).body;
    expect(plan.today).toBe('2026-11-08'); // domingo
    expect(week.weekStart).toBe('2026-11-02'); // a semana desse domingo começa na segunda 02/11
  });
});
