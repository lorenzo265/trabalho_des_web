import { chatEventSchema, type ChatEvent } from '@edumind/contracts';
import { describe, expect, it, vi } from 'vitest';
import { FakeClock } from '../src/clock';
import { all, insert, openDb, type Db } from '../src/db/db';
import { DemoLlm } from '../src/modules/chat/demo';
import { LlmError, type LlmClient, type TutorRequest } from '../src/modules/chat/llm';
import { renderTutorPrompt, toPlainChat } from '../src/modules/chat/prompt';
import { runTutorTurn, type TutorTurnInput } from '../src/modules/chat/turn';

/**
 * O turno do Professor Tutor testado SEM HTTP: banco em memória, IA falsa e a lista de eventos.
 * (O formato SSE fica nos testes da rota em chat.test.ts.)
 */

const T0 = '2026-10-23T15:00:00.000Z';

/** IA falsa: grava o pedido, emite os pedaços e, opcionalmente, falha no fim. */
class ScriptedLlm implements LlmClient {
  readonly mode = 'demo' as const;
  requests: TutorRequest[] = [];
  constructor(private pieces: string[], private opts: { failWith?: Error; onPiece?: (i: number) => void } = {}) {}
  async *stream(req: TutorRequest, signal?: AbortSignal) {
    this.requests.push(req);
    for (const [i, p] of this.pieces.entries()) {
      if (signal?.aborted) return;
      yield p;
      this.opts.onPiece?.(i);
    }
    if (this.opts.failWith) throw this.opts.failWith;
  }
}

function setup() {
  const clock = new FakeClock(T0);
  const db = openDb(':memory:');
  const now = clock.now().toISOString();
  const userId = insert(db, 'insert into users (email, name, password_hash, level, created_at) values (?, ?, ?, ?, ?)', 'gustavo.peixoto@exemplo.com', 'Gustavo Peixoto', 'x', 'concurso', now);
  const subjectId = insert(db, 'insert into subjects (user_id, name, color, created_at) values (?, ?, ?, ?)', userId, 'Banco de Dados', '#2563EB', now);
  insert(db, 'insert into topics (subject_id, title, due_date) values (?, ?, ?)', subjectId, 'Normalização', '2026-10-27');
  const threadId = insert(db, 'insert into chat_threads (user_id, subject_id, title, created_at, updated_at) values (?, ?, null, ?, ?)', userId, subjectId, now, now);
  const input = (over: Partial<TutorTurnInput> = {}): TutorTurnInput => ({
    student: { id: userId, name: 'Gustavo Peixoto', level: 'concurso' },
    thread: { id: threadId, subject_id: subjectId, subject_name: 'Banco de Dados', title: null },
    question: 'O que é normalização?',
    today: '2026-10-23',
    ...over,
  });
  const saved = () => all<{ role: string; content: string }>(db, 'select role, content from chat_messages where thread_id = ? order by id', threadId);
  return { db, clock, input, saved, threadId };
}

async function collect(turn: AsyncIterable<ChatEvent>): Promise<ChatEvent[]> {
  const out: ChatEvent[] = [];
  for await (const e of turn) out.push(e);
  return out;
}
const run = (db: Db, clock: FakeClock, llm: LlmClient, input: TutorTurnInput) => collect(runTutorTurn({ db, llm, clock: clock.now }, input));

describe('runTutorTurn (sem HTTP)', () => {
  it('eventos user → token… → done; grava pergunta, resposta e título', async () => {
    const { db, clock, input, saved } = setup();
    const events = await run(db, clock, new ScriptedLlm(['Normalizar ', 'é organizar.']), input());
    expect(events.map((e) => e.event)).toEqual(['user', 'token', 'token', 'done']);
    expect(events[0]).toMatchObject({ event: 'user', data: { role: 'user', content: 'O que é normalização?' } });
    expect(events.at(-1)).toMatchObject({ event: 'done', data: { role: 'assistant', content: 'Normalizar é organizar.' } });
    expect(saved().map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(all<{ title: string }>(db, 'select title from chat_threads')[0]!.title).toBe('O que é normalização?');
  });

  it('todo evento do turno é um evento do contrato SSE (chatEventSchema)', async () => {
    const { db, clock, input } = setup();
    const events = await run(db, clock, new ScriptedLlm(['a', 'b']), input());
    for (const e of events) expect(chatEventSchema.safeParse(e).success).toBe(true);
  });

  it('o pedido leva só os fatos do turno: primeiro nome, nível, situação, janela de 12 mensagens; nunca o e-mail', async () => {
    const { db, clock, input } = setup();
    const llm = new ScriptedLlm(['ok']);
    for (let i = 1; i <= 8; i++) await run(db, clock, llm, input({ question: `pergunta ${i}` }));
    const req = llm.requests.at(-1)!;
    expect(req.student).toEqual({ firstName: 'Gustavo', level: 'concurso' });
    expect(req.subjectName).toBe('Banco de Dados');
    expect(req.study.today).toBe('2026-10-23');
    expect(req.study.topics.map((t) => t.title)).toEqual(['Normalização']);
    expect(req.history).toHaveLength(12);
    expect(req.history.at(-1)).toEqual({ role: 'user', content: 'pergunta 8' });
    const wire = JSON.stringify(req);
    expect(wire).not.toContain('exemplo.com');
    expect(wire).not.toContain('Peixoto');
  });

  it('falha da IA depois de um parcial: evento error, parcial gravado como interrompido', async () => {
    const { db, clock, input, saved } = setup();
    const events = await run(db, clock, new ScriptedLlm(['Uma ', 'resposta '], { failWith: new LlmError('ai_busy', 'Ocupada.') }), input());
    expect(events.map((e) => e.event)).toEqual(['user', 'token', 'token', 'error']);
    expect(events.at(-1)).toEqual({ event: 'error', data: { code: 'ai_busy', message: 'Ocupada.' } });
    expect(saved().at(-1)!.content).toBe('Uma resposta \n\n_[resposta interrompida]_');
  });

  it('recusa do modelo (discardPartial): evento error e o parcial NÃO é gravado', async () => {
    const { db, clock, input, saved } = setup();
    const refusal = new LlmError('ai_refused', 'Não posso ajudar.', { discardPartial: true });
    const events = await run(db, clock, new ScriptedLlm(['Começo '], { failWith: refusal }), input());
    expect(events.at(-1)).toMatchObject({ event: 'error', data: { code: 'ai_refused' } });
    expect(saved().map((m) => m.role)).toEqual(['user']);
  });

  it('erro inesperado vira ai_unavailable sem vazar detalhes', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { db, clock, input } = setup();
    const events = await run(db, clock, new ScriptedLlm([], { failWith: new Error('segredo interno') }), input());
    expect(events.at(-1)).toMatchObject({ event: 'error', data: { code: 'ai_unavailable' } });
    expect(JSON.stringify(events)).not.toMatch(/segredo/);
    spy.mockRestore();
  });

  it('IA que não devolve nada → ai_empty, nada de resposta gravada', async () => {
    const { db, clock, input, saved } = setup();
    const events = await run(db, clock, new ScriptedLlm(['  ']), input());
    expect(events.at(-1)).toMatchObject({ event: 'error', data: { code: 'ai_empty' } });
    expect(saved()).toHaveLength(1);
  });

  it('cancelado no meio: sem evento final, parcial gravado como interrompido', async () => {
    const { db, clock, input, saved } = setup();
    const ctl = new AbortController();
    const llm = new ScriptedLlm(['p0 ', 'p1 ', 'p2 ', 'p3 '], { onPiece: (i) => i === 1 && ctl.abort() });
    const events = await run(db, clock, llm, input({ signal: ctl.signal }));
    expect(events.map((e) => e.event)).toEqual(['user', 'token', 'token']);
    expect(saved().at(-1)!.content).toBe('p0 p1 \n\n_[resposta interrompida]_');
  });

  it('Demo e IA real veem os mesmos fatos (plano de hoje e prazo saem do mesmo pedido)', async () => {
    const { db, clock, input } = setup();
    const llm = new ScriptedLlm(['ok']);
    await run(db, clock, llm, input());
    const req = llm.requests[0]!;
    const demo = (await run(db, clock, new DemoLlm({ delayMs: 0 }), input())).at(-1)!;
    expect(demo.event).toBe('done');
    if (demo.event === 'done') expect(demo.data.content).toContain('você tem **1** tópico(s) em aberto');
    expect(toPlainChat(renderTutorPrompt(req)).system).toContain('- Normalização (pendente) — prazo 2026-10-27');
  });
});
