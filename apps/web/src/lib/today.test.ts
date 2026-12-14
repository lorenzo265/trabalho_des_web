import type { Assignment, PlanAdjustmentItem, TrackSummary } from '@edumind/contracts';
import { daySummary, groupDeliveries, trackChip, upcomingExams } from './today';

const TODAY = '2026-11-06'; // sexta
const a = (id: number, dueDate: string, over: Partial<Assignment> = {}): Assignment => ({
  id, subjectId: 1, subjectName: 'Redes', subjectColor: '#2563EB', title: `T${id}`, description: null, dueDate, status: 'pendente', grade: null, weight: 1, deliveredOutsideAt: null, leftLexAt: null, ...over,
});
const prova = (id: number, date: string, title = 'Prova 1'): PlanAdjustmentItem => ({
  id, adjustment: { kind: 'prova', subjectId: 1, date, title }, label: `${title}, ${date}`, endsOn: date, source: 'aluno',
});

describe('groupDeliveries', () => {
  it('agrupa por atrasadas, hoje, nesta semana e depois, em ordem de prazo, sem grupo vazio', () => {
    const groups = groupDeliveries([a(1, '2026-11-30'), a(2, '2026-11-04'), a(3, '2026-11-06'), a(4, '2026-11-12'), a(5, '2026-11-08')], TODAY);
    expect(groups.map((g) => [g.key, g.items.map((i) => i.id)])).toEqual([
      ['atrasadas', [2]],
      ['hoje', [3]],
      ['semana', [5, 4]],
      ['depois', [1]],
    ]);
    expect(groupDeliveries([a(1, '2026-11-30')], TODAY).map((g) => g.key)).toEqual(['depois']);
  });

  it('não mostra o que já foi entregue, saiu do LEX ou venceu há mais de 7 dias', () => {
    const groups = groupDeliveries(
      [a(1, '2026-11-07', { status: 'entregue' }), a(2, '2026-11-07', { deliveredOutsideAt: '2026-11-05T10:00:00.000Z' }), a(3, '2026-11-07', { leftLexAt: '2026-11-05T10:00:00.000Z' }), a(4, '2026-10-20')],
      TODAY,
    );
    expect(groups).toEqual([]);
  });
});

describe('upcomingExams', () => {
  it('só provas, de hoje em diante, da mais próxima à mais distante', () => {
    const foco: PlanAdjustmentItem = { id: 9, adjustment: { kind: 'foco', subjectId: 1, until: '2026-11-10' }, label: 'Foco', endsOn: '2026-11-10', source: 'aluno' };
    const exams = upcomingExams([prova(1, '2026-11-20'), foco, prova(2, '2026-11-13'), prova(3, '2026-11-01')], TODAY);
    expect(exams.map((e) => e.id)).toEqual([2, 1]);
  });
});

describe('daySummary', () => {
  it('conta atrasadas, as de hoje e as dos próximos 7 dias, e diz a próxima prova', () => {
    const text = daySummary([a(1, '2026-11-04'), a(2, '2026-11-06'), a(3, '2026-11-09'), a(4, '2026-11-10'), a(5, '2026-12-01')], upcomingExams([prova(1, '2026-11-13', 'Prova de Redes')], TODAY), TODAY);
    expect(text).toBe('1 entrega atrasada · 1 entrega vence hoje · 2 entregas nos próximos 7 dias. Próxima prova: Prova de Redes, Sex, 13/11 (em 7 dias).');
  });

  it('usa o plural certo', () => {
    expect(daySummary([a(1, '2026-11-04'), a(2, '2026-11-05'), a(3, '2026-11-06'), a(4, '2026-11-06')], [], TODAY)).toBe('2 entregas atrasadas · 2 entregas vencem hoje.');
  });

  it('sem nada aberto, diz isso e não inventa tarefa', () => {
    expect(daySummary([], [], TODAY)).toBe('Nenhuma entrega aberta nos próximos 7 dias.');
    expect(daySummary([a(1, '2026-12-30')], upcomingExams([prova(1, '2026-11-07')], TODAY), TODAY)).toBe('Nenhuma entrega aberta nos próximos 7 dias. Próxima prova: Prova 1, Sáb, 07/11 (amanhã).');
  });
});

describe('trackChip', () => {
  const s = (over: Partial<TrackSummary>): TrackSummary => ({ assignmentId: 1, policy: 'orientar', done: 0, skipped: 0, currentStage: 1, ...over });
  it('sem trilha, ou com a trilha criada mas nenhuma etapa resolvida: não começada', () => {
    expect(trackChip(undefined)).toEqual({ label: 'Trilha não começada', tone: 'none', action: 'Começar' });
    expect(trackChip(s({}))).toMatchObject({ tone: 'none', action: 'Começar' });
  });
  it('em andamento: diz a etapa atual', () => {
    expect(trackChip(s({ done: 2, currentStage: 3 }))).toEqual({ label: 'Etapa 3 de 7: Aprender o que falta', tone: 'going', action: 'Continuar' });
  });
  it('as sete resolvidas: concluída', () => {
    expect(trackChip(s({ done: 5, skipped: 2, currentStage: null }))).toEqual({ label: 'Trilha concluída', tone: 'done', action: 'Rever' });
  });
});
