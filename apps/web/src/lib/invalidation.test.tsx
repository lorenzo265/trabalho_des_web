import { DOMAINS } from '@edumind/contracts';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import { makeQueryClient } from '../app/providers';
import { fakeAdjustment, fakeChange, fakeGoal, fakePlan, fakeSubject, fakeUser, fakeWeekStats, stubApi } from '../test/utils';
import { useDeleteMaterial, useUploadMaterials } from './materials';
import {
  INFRASTRUCTURE_QUERIES,
  invalidateDomains,
  queriesReading,
  QUERY_READS,
  refreshAfterSync,
  useChanges,
  useGoalMutations,
  useGoals,
  usePlanAdjustmentMutations,
  usePlanAdjustments,
  useStudyPlan,
  useStudySessionMutations,
  useStudySessions,
  useSubjectMutations,
  useUpdateProfile,
  useWeekStats,
} from './queries';

/**
 * "Ficou desatualizado": uma escrita que esquece de recarregar uma consulta que está NA TELA.
 * Usa o QueryClient de produção (staleTime 15 s, sem recarregar ao focar a janela): sem invalidação, o dado velho
 * continua na tela até outro gatilho.
 */
function mount<T>(hook: () => T) {
  const client = makeQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, ...renderHook(hook, { wrapper }) };
}

describe('escritas recarregam o que leem o mesmo dado (bugs de dado velho encontrados)', () => {
  it('excluir uma disciplina recarrega as novidades do menu (change_events some em cascata)', async () => {
    const api = stubApi({
      'GET /api/changes': { items: [fakeChange({ subjectId: 1 })], unseen: 1 },
      'DELETE /api/subjects/1': null,
    });
    // useChanges fica montado no AppShell (selo de novidades no menu), em qualquer tela.
    const { result } = mount(() => ({ changes: useChanges(), subjects: useSubjectMutations() }));
    await waitFor(() => expect(result.current.changes.data?.unseen).toBe(1));

    await act(() => result.current.subjects.remove.mutateAsync(1));
    await waitFor(() => expect(api.called('GET /api/changes')).toHaveLength(2));
  });

  it('mudar a meta semanal recarrega o Plano de estudos (sem diagnóstico, o plano usa a meta semanal)', async () => {
    const api = stubApi({
      'GET /api/study-plan': fakePlan(),
      'PATCH /api/me': { user: fakeUser({ weeklyGoalMinutes: 300 }) },
    });
    const { result } = mount(() => ({ plan: useStudyPlan('2026-11-06'), profile: useUpdateProfile() }));
    await waitFor(() => expect(result.current.plan.data).toBeDefined());

    await act(() => result.current.profile.mutateAsync({ weeklyGoalMinutes: 300 }));
    await waitFor(() => expect(api.called('GET /api/study-plan')).toHaveLength(2));
  });

  it('renomear uma disciplina recarrega as metas do dia (que mostram o nome da disciplina)', async () => {
    const api = stubApi({
      'GET /api/goals': { items: [fakeGoal({ subjectName: 'Banco de Dados' })] },
      'PATCH /api/subjects/1': fakeSubject({ name: 'Banco de Dados II' }),
    });
    const { result } = mount(() => ({ goals: useGoals('2026-11-06'), subjects: useSubjectMutations() }));
    await waitFor(() => expect(result.current.goals.data).toHaveLength(1));

    await act(() => result.current.subjects.update.mutateAsync({ id: 1, patch: { name: 'Banco de Dados II' } }));
    await waitFor(() => expect(api.called('GET /api/goals')).toHaveLength(2));
  });

  it('o fim de um sync recarrega as metas do dia (o sync pode renomear a disciplina)', async () => {
    const api = stubApi({ 'GET /api/goals': { items: [fakeGoal()] } });
    const { result, client } = mount(() => useGoals('2026-11-06'));
    await waitFor(() => expect(result.current.data).toHaveLength(1));

    act(() => refreshAfterSync(client));
    await waitFor(() => expect(api.called('GET /api/goals')).toHaveLength(2));
  });
});

describe('corrigir ou apagar uma sessão de estudo recarrega o que lê o tempo estudado', () => {
  it('o PATCH e o DELETE recarregam a lista, as estatísticas da semana e o plano', async () => {
    const session = { id: 7, subjectId: 1, subjectName: 'Banco de Dados', subjectColor: '#2563EB', startedAt: '2026-11-05T20:00:00.000Z', day: '2026-11-05', minutes: 90 };
    const api = stubApi({
      'GET /api/study-sessions': { items: [session] },
      'GET /api/stats/week': fakeWeekStats(),
      'GET /api/study-plan': fakePlan(),
      'PATCH /api/study-sessions/7': { ...session, minutes: 60 },
      'DELETE /api/study-sessions/7': null,
    });
    const { result } = mount(() => ({
      list: useStudySessions('2026-10-08'),
      stats: useWeekStats('2026-11-02', '2026-11-06'),
      plan: useStudyPlan('2026-11-06'),
      mut: useStudySessionMutations(),
    }));
    await waitFor(() => expect(result.current.list.data && result.current.stats.data && result.current.plan.data).toBeTruthy());

    await act(() => result.current.mut.update.mutateAsync({ id: 7, patch: { minutes: 60 } }));
    await waitFor(() => expect(api.called('GET /api/study-sessions')).toHaveLength(2));
    await waitFor(() => expect(api.called('GET /api/stats/week')).toHaveLength(2));
    await waitFor(() => expect(api.called('GET /api/study-plan')).toHaveLength(2));

    await act(() => result.current.mut.remove.mutateAsync(7));
    await waitFor(() => expect(api.called('GET /api/study-sessions')).toHaveLength(3));
    await waitFor(() => expect(api.called('GET /api/stats/week')).toHaveLength(3));
    await waitFor(() => expect(api.called('GET /api/study-plan')).toHaveLength(3));
  });
});

describe('o plano e os ajustes recarregam quando o que eles leem muda', () => {
  const NO_ADJUSTMENTS = { items: [] };

  it('enviar ou apagar materiais recarrega o Plano de estudos (ele lê as pastas dos materiais)', async () => {
    const api = stubApi({
      'GET /api/study-plan': fakePlan(),
      'POST /api/subjects/1/materials': { added: 1, replaced: 0, skipped: [] },
      'DELETE /api/materials/9': null,
    });
    const { result } = mount(() => ({ plan: useStudyPlan('2026-11-06'), upload: useUploadMaterials(1), del: useDeleteMaterial(1) }));
    await waitFor(() => expect(result.current.plan.data).toBeDefined());

    await act(() => result.current.upload.mutateAsync(new File(['zip'], 'materiais.zip', { type: 'application/zip' })));
    await waitFor(() => expect(api.called('GET /api/study-plan')).toHaveLength(2));
    await act(() => result.current.del.mutateAsync(9));
    await waitFor(() => expect(api.called('GET /api/study-plan')).toHaveLength(3));
  });

  it('criar e remover um ajuste recarrega a lista de ajustes e o plano', async () => {
    const api = stubApi({
      'GET /api/study-plan': fakePlan(),
      'GET /api/study-plan/adjustments': NO_ADJUSTMENTS,
      'POST /api/study-plan/adjustments': fakeAdjustment({ id: 5 }),
      'DELETE /api/study-plan/adjustments/5': null,
    });
    const { result } = mount(() => ({
      plan: useStudyPlan('2026-11-06'),
      list: usePlanAdjustments('2026-11-06'),
      adjust: usePlanAdjustmentMutations('2026-11-06'),
    }));
    await waitFor(() => expect(result.current.list.data).toBeDefined());
    await waitFor(() => expect(result.current.plan.data).toBeDefined());

    await act(() => result.current.adjust.add.mutateAsync({ kind: 'tempo', minutes: 120 } as never));
    await waitFor(() => expect(api.called('GET /api/study-plan/adjustments')).toHaveLength(2));
    await waitFor(() => expect(api.called('GET /api/study-plan')).toHaveLength(2));

    await act(() => result.current.adjust.remove.mutateAsync(5));
    await waitFor(() => expect(api.called('GET /api/study-plan/adjustments')).toHaveLength(3));
    await waitFor(() => expect(api.called('GET /api/study-plan')).toHaveLength(3));
  });

  it('apagar uma disciplina recarrega a lista de ajustes (o ajuste dela deixa de valer)', async () => {
    const api = stubApi({ 'GET /api/study-plan/adjustments': NO_ADJUSTMENTS, 'DELETE /api/subjects/1': null });
    const { result } = mount(() => ({ list: usePlanAdjustments('2026-11-06'), subjects: useSubjectMutations() }));
    await waitFor(() => expect(result.current.list.data).toBeDefined());

    await act(() => result.current.subjects.remove.mutateAsync(1));
    await waitFor(() => expect(api.called('GET /api/study-plan/adjustments')).toHaveLength(2));
  });
});

describe('mapa domínio → consultas (QUERY_READS)', () => {
  it('toda consulta do app está no mapa ou na lista de infraestrutura (consulta nova sem declarar o que lê não passa)', () => {
    const files = import.meta.glob('../**/!(*.test).{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    const roots = new Set<string>();
    for (const src of Object.values(files)) {
      for (const m of src.matchAll(/(?:queryKey:\s*|const key = \([^)]*\) =>\s*)\[\s*'([^']+)'/g)) roots.add(m[1]!);
    }
    expect([...roots].length).toBeGreaterThan(10); // a varredura achou as consultas
    const known = new Set<string>([...Object.keys(QUERY_READS), ...INFRASTRUCTURE_QUERIES]);
    expect([...roots].filter((r) => !known.has(r))).toEqual([]);
  });

  it('meta alterada recarrega as metas do dia e o progresso da semana, e só isso', () => {
    expect(queriesReading(['goals'])).toEqual(['goals', 'stats']);
  });

  it('todo domínio do contrato é lido por pelo menos uma consulta (domínio novo sem leitor não passa)', () => {
    for (const d of DOMAINS) expect(queriesReading([d]).length, d).toBeGreaterThan(0);
  });

  it('o Plano de estudos lê tudo o que o servidor usa para montá-lo (plan/snapshot.ts)', () => {
    expect([...QUERY_READS['study-plan']].sort()).toEqual(['assignments', 'lessons', 'materials', 'plan_adjustments', 'profile', 'study_profile', 'study_sessions', 'subjects', 'topics']);
  });

  it('mutação local e evento do servidor usam o mesmo caminho: as mesmas chaves são invalidadas', async () => {
    stubApi({ 'POST /api/goals': fakeGoal() });
    const { result, client } = mount(() => useGoalMutations());
    const spy = vi.spyOn(client, 'invalidateQueries');
    await act(() => result.current.create.mutateAsync({ subjectId: 1, goalDate: '2026-11-06', description: 'Revisar joins' }));
    const local = spy.mock.calls.map(([f]) => (f as { queryKey: unknown[] }).queryKey);
    spy.mockClear();
    await invalidateDomains(client, ['goals']); // o que o Tutor faz ao receber `changed: ["goals"]`
    const fromServer = spy.mock.calls.map(([f]) => (f as { queryKey: unknown[] }).queryKey);
    expect(local).toEqual([['goals'], ['stats']]);
    expect(fromServer).toEqual(local);
  });
});
