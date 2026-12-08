import {
  accessLogEntrySchema,
  adminOverviewSchema,
  adminUserRowSchema,
  appConfigSchema,
  applyPlanDayResultSchema,
  assignmentSchema,
  authResponseSchema,
  changesSchema,
  deviceSessionSchema,
  goalSchema,
  gradeProjectionSchema,
  lessonSchema,
  lexSessionStatusSchema,
  listOf,
  pageOf,
  planAdjustmentItemSchema,
  planAdjustmentListSchema,
  studyPlanSchema,
  studyProfileResponseSchema,
  studySessionSchema,
  subjectSchema,
  syncRunSchema,
  syncStatusSchema,
  threadSchema,
  threadWithMessagesSchema,
  topicSchema,
  weekStatsSchema,
  type AdminUserPatch,
  type GoalInput,
  type ScrapeResult,
  type StudyAnswersInput,
  type GoalPatch,
  type PlanAdjustment,
  type StudySessionInput,
  type SubjectInput,
  type SubjectPatch,
  type ThreadInput,
  type TopicInput,
  type TopicPatch,
} from '@edumind/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { api, qs } from './api';

/* ---------- Config ---------- */
export const useConfig = () =>
  useQuery({ queryKey: ['config'], queryFn: () => api.get('/config', appConfigSchema), staleTime: Infinity });

/* ---------- Disciplinas e tópicos ---------- */
export const useSubjects = () =>
  useQuery({ queryKey: ['subjects'], queryFn: async () => (await api.get('/subjects', listOf(subjectSchema))).items });

export const useSubject = (id: number) =>
  useQuery({ queryKey: ['subject', id], queryFn: () => api.get(`/subjects/${id}`, subjectSchema) });

export function useSubjectMutations() {
  const qc = useQueryClient();
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['subjects'] });
    void qc.invalidateQueries({ queryKey: ['subject'] });
    void qc.invalidateQueries({ queryKey: ['stats'] });
    void qc.invalidateQueries({ queryKey: ['grades'] });
    void qc.invalidateQueries({ queryKey: ['study-plan'] });
  };
  return {
    create: useMutation({
      mutationFn: (input: SubjectInput) => api.post('/subjects', input, subjectSchema),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, patch }: { id: number; patch: SubjectPatch }) => api.patch(`/subjects/${id}`, patch, subjectSchema),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: number) => api.del(`/subjects/${id}`),
      onSuccess: () => {
        refresh();
        void qc.invalidateQueries({ queryKey: ['goals'] });
        void qc.invalidateQueries({ queryKey: ['threads'] });
        void qc.invalidateQueries({ queryKey: ['lessons'] });
        void qc.invalidateQueries({ queryKey: ['assignments'] });
      },
    }),
  };
}

export const useTopics = (subjectId: number) =>
  useQuery({
    queryKey: ['topics', subjectId],
    queryFn: async () => (await api.get(`/subjects/${subjectId}/topics`, listOf(topicSchema))).items,
  });

export function useTopicMutations(subjectId: number) {
  const qc = useQueryClient();
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['topics', subjectId] }),
      qc.invalidateQueries({ queryKey: ['subjects'] }),
      qc.invalidateQueries({ queryKey: ['subject', subjectId] }),
      qc.invalidateQueries({ queryKey: ['stats'] }),
      qc.invalidateQueries({ queryKey: ['study-plan'] }),
    ]);
  return {
    create: useMutation({
      mutationFn: (input: TopicInput) => api.post(`/subjects/${subjectId}/topics`, input, topicSchema),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, patch }: { id: number; patch: TopicPatch }) => api.patch(`/topics/${id}`, patch, topicSchema),
      onSettled: refresh,
    }),
    remove: useMutation({ mutationFn: (id: number) => api.del(`/topics/${id}`), onSuccess: refresh }),
  };
}

/* ---------- Metas, estudo e estatísticas ---------- */
export const useGoals = (date: string) =>
  useQuery({
    queryKey: ['goals', date],
    queryFn: async () => (await api.get(`/goals${qs({ date })}`, listOf(goalSchema))).items,
  });

export function useGoalMutations() {
  const qc = useQueryClient();
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ['goals'] }), qc.invalidateQueries({ queryKey: ['stats'] })]);
  return {
    create: useMutation({ mutationFn: (i: GoalInput) => api.post('/goals', i, goalSchema), onSuccess: refresh }),
    update: useMutation({
      mutationFn: ({ id, patch }: { id: number; patch: GoalPatch }) => api.patch(`/goals/${id}`, patch, goalSchema),
      onSettled: refresh,
    }),
    remove: useMutation({ mutationFn: (id: number) => api.del(`/goals/${id}`), onSuccess: refresh }),
  };
}

export const useWeekStats = (weekStart: string, today: string) =>
  useQuery({
    queryKey: ['stats', weekStart, today],
    queryFn: () => api.get(`/stats/week${qs({ weekStart, today })}`, weekStatsSchema),
    placeholderData: keepPreviousData,
  });

export function useLogStudySession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (i: StudySessionInput) => api.post('/study-sessions', i, studySessionSchema),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['stats'] });
      void qc.invalidateQueries({ queryKey: ['study-plan'] });
    },
  });
}

/* ---------- Aulas (scrapers) ---------- */
export const useLessons = (from: string, to: string, subjectId?: number) =>
  useQuery({
    queryKey: ['lessons', from, to, subjectId ?? null],
    queryFn: async () => (await api.get(`/lessons${qs({ from, to, subjectId })}`, listOf(lessonSchema))).items,
    placeholderData: keepPreviousData,
  });

export const useAssignments = () =>
  useQuery({ queryKey: ['assignments'], queryFn: async () => (await api.get('/assignments', listOf(assignmentSchema))).items });

export const useSyncStatus = () =>
  useQuery({
    queryKey: ['sync'],
    queryFn: () => api.get('/sync', syncStatusSchema),
    refetchInterval: (q) => (q.state.data?.current?.status === 'running' ? 1000 : false),
  });

export function useStartSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post('/sync', {}, syncRunSchema),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['sync'] }),
  });
}

/* ---------- Conexão com o LEX (sessão do login assistido) ---------- */
export const useLexSession = (enabled = true) =>
  useQuery({ queryKey: ['lex'], queryFn: () => api.get('/lex/session', lexSessionStatusSchema), enabled });

export function useConnectLex() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (state: unknown) => api.post('/lex/session', state, lexSessionStatusSchema),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['lex'] }),
  });
}

export function useDisconnectLex() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.del('/lex/session'),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['lex'] }),
  });
}

/** Importa a leitura que o favorito "EduMind ← LEX" fez no navegador do aluno (vira uma sincronização). */
export function useImportLex() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (reading: ScrapeResult) => api.post('/lex/import', reading, syncRunSchema),
    onSuccess: () => {
      refreshAfterSync(qc);
      void qc.invalidateQueries({ queryKey: ['sync'] });
    },
  });
}

/** Depois que um sync termina, recarrega o que ele pode ter alterado. */
export function refreshAfterSync(qc: ReturnType<typeof useQueryClient>) {
  for (const key of ['subjects', 'subject', 'lessons', 'assignments', 'stats', 'changes', 'grades', 'lex', 'study-plan']) void qc.invalidateQueries({ queryKey: [key] });
}

/**
 * Observa as sincronizações em QUALQUER tela (usar no AppShell, que fica sempre montado): quando uma nova execução
 * termina, recarrega o que ela pode ter alterado. Sem isso, quem sai da tela Aulas durante a leitura ficava com
 * painel, calendário, lembretes e selo de novidades desatualizados.
 */
export function useRefreshOnSyncFinish() {
  const qc = useQueryClient();
  const status = useSyncStatus();
  // undefined = ainda não carregou; null = nunca houve sincronização; número = id da última execução
  const lastId = status.data ? (status.data.last?.id ?? null) : undefined;
  const seen = useRef<number | null | undefined>(undefined);
  useEffect(() => {
    if (lastId === undefined) return;
    if (seen.current === undefined) {
      seen.current = lastId; // 1ª leitura é a linha de base: não recarrega nada
      return;
    }
    if (seen.current !== lastId) {
      seen.current = lastId;
      refreshAfterSync(qc);
    }
  }, [lastId, qc]);
}

/* ---------- Diagnóstico e Plano de estudos ---------- */
export const useStudyProfile = () =>
  useQuery({ queryKey: ['study-profile'], queryFn: () => api.get('/study-profile', studyProfileResponseSchema) });

export function useSaveStudyProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (answers: StudyAnswersInput) => api.put('/study-profile', answers, studyProfileResponseSchema),
    onSuccess: (data) => {
      qc.setQueryData(['study-profile'], data);
      // a meta semanal passa a ser o tempo informado no diagnóstico
      for (const key of ['study-plan', 'stats', 'me']) void qc.invalidateQueries({ queryKey: [key] });
    },
  });
}

export const useStudyPlan = (today: string) =>
  useQuery({
    queryKey: ['study-plan', today],
    queryFn: () => api.get(`/study-plan${qs({ today })}`, studyPlanSchema),
    placeholderData: keepPreviousData,
  });

export function useApplyPlanDay() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { today: string; date: string }) => api.post('/study-plan/apply', input, applyPlanDayResultSchema),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['goals'] });
      void qc.invalidateQueries({ queryKey: ['stats'] });
    },
  });
}

/** Ajustes da semana (prova, tempo, trabalho pronto, foco). A chave começa com 'study-plan': tudo que refaz o plano refaz a lista. */
export const usePlanAdjustments = (today: string) =>
  useQuery({
    queryKey: ['study-plan', 'adjustments', today],
    queryFn: () => api.get(`/study-plan/adjustments${qs({ today })}`, planAdjustmentListSchema),
    placeholderData: keepPreviousData,
  });

export function usePlanAdjustmentMutations(today: string) {
  const qc = useQueryClient();
  const refresh = () => void qc.invalidateQueries({ queryKey: ['study-plan'] });
  return {
    add: useMutation({
      mutationFn: (adjustment: PlanAdjustment) => api.post(`/study-plan/adjustments${qs({ today })}`, adjustment, planAdjustmentItemSchema),
      onSuccess: refresh,
    }),
    remove: useMutation({ mutationFn: (id: number) => api.del(`/study-plan/adjustments/${id}`), onSuccess: refresh }),
  };
}

/* ---------- Notas e projeção ---------- */
export const useGrades = (subjectId: number) =>
  useQuery({ queryKey: ['grades', subjectId], queryFn: () => api.get(`/subjects/${subjectId}/grades`, gradeProjectionSchema) });

export function useSetAssignmentWeight() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, weight }: { id: number; weight: number }) => api.patch(`/assignments/${id}`, { weight }, assignmentSchema),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['grades'] });
      void qc.invalidateQueries({ queryKey: ['assignments'] });
      void qc.invalidateQueries({ queryKey: ['study-plan'] });
    },
  });
}

/* ---------- Novidades do sync ---------- */
export const useChanges = () => useQuery({ queryKey: ['changes'], queryFn: () => api.get('/changes', changesSchema) });

export function useMarkChangesSeen() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post('/changes/seen'),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['changes'] }),
  });
}

/* ---------- Tutor ---------- */
export const useThreads = () =>
  useQuery({ queryKey: ['threads'], queryFn: async () => (await api.get('/chats', listOf(threadSchema))).items });

export const useThread = (id: number | null) =>
  useQuery({
    queryKey: ['thread', id],
    queryFn: () => api.get(`/chats/${id}/messages`, threadWithMessagesSchema),
    enabled: id !== null,
  });

export function useThreadMutations() {
  const qc = useQueryClient();
  return {
    create: useMutation({
      mutationFn: (i: ThreadInput) => api.post('/chats', i, threadSchema),
      onSuccess: () => void qc.invalidateQueries({ queryKey: ['threads'] }),
    }),
    remove: useMutation({
      mutationFn: (id: number) => api.del(`/chats/${id}`),
      onSuccess: () => void qc.invalidateQueries({ queryKey: ['threads'] }),
    }),
  };
}

/* ---------- Conta, acessos e dispositivos ---------- */
export const useMyAccessLog = (page: number, pageSize = 10) =>
  useQuery({
    queryKey: ['me', 'access', page],
    queryFn: () => api.get(`/me/access-log${qs({ limit: pageSize, offset: page * pageSize })}`, pageOf(accessLogEntrySchema)),
    placeholderData: keepPreviousData,
  });

export const useMySessions = () =>
  useQuery({ queryKey: ['me', 'sessions'], queryFn: async () => (await api.get('/me/sessions', listOf(deviceSessionSchema))).items });

export function useRevokeMySession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.del(`/me/sessions/${id}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['me', 'sessions'] });
      void qc.invalidateQueries({ queryKey: ['me', 'access'] });
    },
  });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: { name?: string; level?: 'medio' | 'superior' | 'concurso'; weeklyGoalMinutes?: number }) =>
      api.patch('/me', patch, authResponseSchema),
    onSuccess: (data) => {
      qc.setQueryData(['me'], data.user);
      void qc.invalidateQueries({ queryKey: ['stats'] });
    },
  });
}

/* ---------- Admin ---------- */
export const useAdminOverview = () =>
  useQuery({ queryKey: ['admin', 'overview'], queryFn: () => api.get('/admin/overview', adminOverviewSchema) });

export const useAdminUsers = (q: string, page: number, pageSize = 20) =>
  useQuery({
    queryKey: ['admin', 'users', q, page],
    queryFn: () => api.get(`/admin/users${qs({ q, limit: pageSize, offset: page * pageSize })}`, pageOf(adminUserRowSchema)),
    placeholderData: keepPreviousData,
  });

export function useAdminUserMutations() {
  const qc = useQueryClient();
  const refresh = () => void qc.invalidateQueries({ queryKey: ['admin'] });
  return {
    patch: useMutation({
      mutationFn: ({ id, patch }: { id: number; patch: AdminUserPatch }) => api.patch(`/admin/users/${id}`, patch, adminUserRowSchema),
      onSuccess: refresh,
    }),
    remove: useMutation({ mutationFn: (id: number) => api.del(`/admin/users/${id}`), onSuccess: refresh }),
  };
}

export interface AccessLogFilters {
  q: string;
  userId?: number;
  from: string;
  to: string;
}

export const accessLogQuery = (f: AccessLogFilters) => ({
  q: f.q || undefined,
  userId: f.userId,
  from: f.from || undefined,
  to: f.to || undefined,
});

export const useAdminAccessLogs = (f: AccessLogFilters, page: number, pageSize = 20) =>
  useQuery({
    queryKey: ['admin', 'logs', f, page],
    queryFn: () =>
      api.get(`/admin/access-logs${qs({ ...accessLogQuery(f), limit: pageSize, offset: page * pageSize })}`, pageOf(accessLogEntrySchema)),
    placeholderData: keepPreviousData,
  });

export const useAdminSessions = () =>
  useQuery({
    queryKey: ['admin', 'sessions'],
    queryFn: () => api.get('/admin/sessions?limit=100', pageOf(deviceSessionSchema)),
    refetchInterval: 15_000,
  });

export function useAdminRevokeSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.del(`/admin/sessions/${id}`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['admin'] }),
  });
}
