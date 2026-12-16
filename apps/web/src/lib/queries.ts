import {
  accessLogEntrySchema,
  adminOverviewSchema,
  adminUserRowSchema,
  aiQuotaSchema,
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
  proposalConfirmResponseSchema,
  proposalListSchema,
  proposalRejectResponseSchema,
  studyPlanSchema,
  studyProfileResponseSchema,
  studySessionItemSchema,
  studySessionSchema,
  subjectSchema,
  syncRunSchema,
  syncStatusSchema,
  threadSchema,
  threadWithMessagesSchema,
  topicSchema,
  trackSchema,
  trackSummarySchema,
  weekStatsSchema,
  type AdminUserPatch,
  type Domain,
  type GoalInput,
  type ScrapeResult,
  type AssignmentKind,
  type StudyAnswersInput,
  type GoalPatch,
  type PlanAdjustment,
  type StudySessionInput,
  type StudySessionPatch,
  type SubjectInput,
  type SubjectPatch,
  type ThreadInput,
  type TopicInput,
  type TopicPatch,
  type TrackInput,
  type TrackStageStatus,
} from '@edumind/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { api, qs } from './api';
import { todayLocal } from './dates';

/* ---------- O que cada escrita afeta: invalidação por domínio ---------- */
/**
 * Para cada consulta (1º elemento da queryKey), os domínios que o servidor LÊ para respondê-la (confira no SQL da
 * rota GET). É o único lugar que responde "o que esta mudança afeta?": uma consulta nova declara aqui o que lê, e
 * uma escrita (mutação local, evento do chat, sync) só diz QUAIS domínios mudou, com `invalidateDomains`.
 * Consultas de infraestrutura (config, sync, lex, admin, sessões) ficam fora: ninguém as altera por domínio.
 */
export const QUERY_READS = {
  subjects: ['subjects', 'topics'], // contagem de tópicos por disciplina
  subject: ['subjects', 'topics'],
  topics: ['topics'],
  goals: ['goals', 'subjects'], // join: nome e cor da disciplina
  stats: ['goals', 'study_sessions', 'subjects', 'topics', 'profile'], // meta semanal vem de users
  'study-sessions': ['study_sessions', 'subjects'], // join: nome e cor da disciplina
  lessons: ['lessons', 'subjects'],
  assignments: ['assignments', 'subjects'],
  tracks: ['tracks'], // uma linha por trabalho que já tem trilha (etapa atual)
  track: ['tracks', 'assignments', 'chat'], // a trilha de um trabalho: enunciado, política, etapas, registro e a conversa dele
  grades: ['assignments', 'subjects'], // média-alvo + notas e pesos
  changes: ['changes', 'subjects'],
  threads: ['chat', 'subjects'],
  'ai-quota': ['chat'], // o teto diário de perguntas ao Tutor: cada pergunta enviada o muda
  thread: ['chat', 'subjects'],
  proposals: ['chat'], // propostas do Tutor guardadas com a conversa; confirmar/recusar recarrega a lista direto
  materials: ['materials'],
  'study-profile': ['study_profile'],
  // plan/snapshot.ts + repo.ts: sem diagnóstico, o plano usa a meta semanal (users.weekly_goal_minutes)
  'study-plan': ['subjects', 'topics', 'assignments', 'lessons', 'study_sessions', 'materials', 'profile', 'study_profile', 'plan_adjustments'],
  me: ['profile'],
} as const satisfies Record<string, readonly Domain[]>;
export type DomainQueryRoot = keyof typeof QUERY_READS;

/**
 * Consultas de infraestrutura: não leem dados de estudo, então ficam fora do mapa de propósito (têm as próprias
 * invalidações). `invalidation.test.tsx` confere que toda consulta do app está aqui ou em `QUERY_READS`.
 */
export const INFRASTRUCTURE_QUERIES = ['config', 'sync', 'lex', 'admin'] as const;

/** Raízes de consulta que leem pelo menos um dos domínios. */
export function queriesReading(domains: readonly Domain[]): DomainQueryRoot[] {
  const changed = new Set<Domain>(domains);
  return (Object.keys(QUERY_READS) as DomainQueryRoot[]).filter((root) => QUERY_READS[root].some((d: Domain) => changed.has(d)));
}

/** Recarrega (se estão na tela) ou marca como velhas as consultas que leem os domínios alterados. */
export async function invalidateDomains(qc: QueryClient, domains: readonly Domain[]): Promise<void> {
  await Promise.all(queriesReading(domains).map((root) => qc.invalidateQueries({ queryKey: [root] })));
}

export function useInvalidateDomains(): (domains: readonly Domain[]) => Promise<void> {
  const qc = useQueryClient();
  return useCallback((domains) => invalidateDomains(qc, domains), [qc]);
}

/** Apagar uma disciplina apaga em cascata (schema.sql: on delete cascade) tudo o que pertence a ela. */
const SUBJECT_CASCADE: Domain[] = ['subjects', 'topics', 'goals', 'study_sessions', 'assignments', 'lessons', 'changes', 'chat', 'materials', 'tracks'];

/* ---------- Config ---------- */
export const useConfig = () =>
  useQuery({ queryKey: ['config'], queryFn: () => api.get('/config', appConfigSchema), staleTime: Infinity });

/* ---------- Disciplinas e tópicos ---------- */
export const useSubjects = () =>
  useQuery({ queryKey: ['subjects'], queryFn: async () => (await api.get('/subjects', listOf(subjectSchema))).items });

/** As que o aluno ocultou ("Ocultas" em Disciplinas). A chave começa com 'subjects': ocultar e mostrar de novo recarregam as duas listas. */
export const useHiddenSubjects = () =>
  useQuery({ queryKey: ['subjects', 'hidden'], queryFn: async () => (await api.get('/subjects?hidden=1', listOf(subjectSchema))).items });

export const useSubject = (id: number) =>
  useQuery({ queryKey: ['subject', id], queryFn: () => api.get(`/subjects/${id}`, subjectSchema) });

export function useSubjectMutations() {
  const changed = useInvalidateDomains();
  const refresh = () => void changed(['subjects']);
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
      onSuccess: () => void changed(SUBJECT_CASCADE),
    }),
  };
}

export const useTopics = (subjectId: number) =>
  useQuery({
    queryKey: ['topics', subjectId],
    queryFn: async () => (await api.get(`/subjects/${subjectId}/topics`, listOf(topicSchema))).items,
  });

export function useTopicMutations(subjectId: number) {
  const changed = useInvalidateDomains();
  const refresh = () => changed(['topics']);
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
  const changed = useInvalidateDomains();
  const refresh = () => changed(['goals']);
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
  const changed = useInvalidateDomains();
  return useMutation({
    mutationFn: (i: StudySessionInput) => api.post('/study-sessions', i, studySessionSchema),
    onSuccess: () => void changed(['study_sessions']),
  });
}

/** Sessões de estudo dos últimos dias (a lista "Sessões recentes" do Progresso); `from` = AAAA-MM-DD. */
export const useStudySessions = (from: string) =>
  useQuery({
    queryKey: ['study-sessions', from],
    queryFn: async () => (await api.get(`/study-sessions${qs({ from })}`, listOf(studySessionItemSchema))).items,
  });

/** Corrigir ou apagar uma sessão: recarrega a lista, as estatísticas da semana e o plano (lê o tempo estudado). */
export function useStudySessionMutations() {
  const changed = useInvalidateDomains();
  const refresh = () => void changed(['study_sessions']);
  return {
    update: useMutation({
      mutationFn: ({ id, patch }: { id: number; patch: StudySessionPatch }) => api.patch(`/study-sessions/${id}`, patch, studySessionItemSchema),
      onSuccess: refresh,
    }),
    remove: useMutation({ mutationFn: (id: number) => api.del(`/study-sessions/${id}`), onSuccess: refresh }),
  };
}

/* ---------- Aulas (scrapers) ---------- */
export const useLessons = (from: string, to: string, subjectId?: number) =>
  useQuery({
    queryKey: ['lessons', from, to, subjectId ?? null],
    queryFn: async () => (await api.get(`/lessons${qs({ from, to, subjectId })}`, listOf(lessonSchema))).items,
    placeholderData: keepPreviousData,
  });

/**
 * O aluno tem alguma aula? A interface de aulas (agenda, "próximas aulas", aba da disciplina) só existe quando há fonte
 * (ADR 0004): o LEX não publica horário, então para quase todo aluno real a resposta é não. `undefined` enquanto carrega
 * (ou se falhar): quem usa trata como "ainda não mostrar".
 */
export const useHasLessons = (): boolean | undefined =>
  useQuery({
    queryKey: ['lessons', 'any'],
    queryFn: async () => (await api.get('/lessons', listOf(lessonSchema))).items.length > 0,
  }).data;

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
export function refreshAfterSync(qc: QueryClient) {
  // sync/import.ts cria e renomeia disciplinas, grava aulas, trabalhos e novidades
  void invalidateDomains(qc, ['subjects', 'lessons', 'assignments', 'changes']);
  void qc.invalidateQueries({ queryKey: ['lex'] });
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
  const changed = useInvalidateDomains();
  return useMutation({
    mutationFn: (answers: StudyAnswersInput) => api.put('/study-profile', answers, studyProfileResponseSchema),
    onSuccess: (data) => {
      qc.setQueryData(['study-profile'], data);
      // a meta semanal passa a ser o tempo informado no diagnóstico (plan/repo.ts: grava em users)
      void changed(['study_profile', 'profile']);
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
  const changed = useInvalidateDomains();
  return useMutation({
    mutationFn: (input: { today: string; date: string }) => api.post('/study-plan/apply', input, applyPlanDayResultSchema),
    onSuccess: () => void changed(['goals']),
  });
}

/** Ajustes da semana (prova, tempo, foco). A chave começa com 'study-plan': o mapa recarrega plano e lista juntos. */
export const usePlanAdjustments = (today: string) =>
  useQuery({
    queryKey: ['study-plan', 'adjustments', today],
    queryFn: () => api.get(`/study-plan/adjustments${qs({ today })}`, planAdjustmentListSchema),
    placeholderData: keepPreviousData,
  });

export function usePlanAdjustmentMutations(today: string) {
  const changed = useInvalidateDomains();
  const refresh = () => void changed(['plan_adjustments']);
  return {
    add: useMutation({
      mutationFn: (adjustment: PlanAdjustment) => api.post(`/study-plan/adjustments${qs({ today })}`, adjustment, planAdjustmentItemSchema),
      onSuccess: refresh,
    }),
    remove: useMutation({ mutationFn: (id: number) => api.del(`/study-plan/adjustments/${id}`), onSuccess: refresh }),
  };
}

/* ---------- Notas e projeção ---------- */
export const useGrades = (subjectId: number) => {
  const today = todayLocal(); // "restante" e "antigo" dependem de hoje: a data do aluno, não a do servidor
  return useQuery({
    queryKey: ['grades', subjectId, today],
    queryFn: () => api.get(`/subjects/${subjectId}/grades${qs({ today })}`, gradeProjectionSchema),
  });
};

export function useSetAssignmentWeight() {
  const changed = useInvalidateDomains();
  return useMutation({
    mutationFn: ({ id, weight }: { id: number; weight: number }) => api.patch(`/assignments/${id}`, { weight }, assignmentSchema),
    onSuccess: () => void changed(['assignments']),
  });
}

/**
 * "Entreguei fora do LEX": anotação do aluno no trabalho (o LEX continua dono da situação). `delivered: false` desfaz.
 * Recarrega o que lê trabalhos: Aulas, lembretes, notas e o plano (que deixa de marcar etapas do trabalho).
 */
export function useSetDeliveredOutside() {
  const changed = useInvalidateDomains();
  return useMutation({
    mutationFn: ({ id, delivered }: { id: number; delivered: boolean }) =>
      api.patch(`/assignments/${id}`, { deliveredOutside: delivered }, assignmentSchema),
    onSuccess: () => void changed(['assignments']),
  });
}

/**
 * O aluno corrige o tipo da atividade (prova, trabalho, exercício); `null` desfaz e volta a valer o que o nome indica.
 * A atividade aparece em outra lista (provas saem das entregas), então recarrega o que lê trabalhos.
 */
export function useSetAssignmentKind() {
  const changed = useInvalidateDomains();
  return useMutation({
    mutationFn: ({ id, kind }: { id: number; kind: AssignmentKind | null }) => api.patch(`/assignments/${id}`, { kind }, assignmentSchema),
    onSuccess: () => void changed(['assignments']),
  });
}

/* ---------- Trilha do trabalho (ADR 0005) ---------- */
export const useTracks = () =>
  useQuery({ queryKey: ['tracks'], queryFn: async () => (await api.get('/tracks', listOf(trackSummarySchema))).items });

export const useTrack = (assignmentId: number) =>
  useQuery({ queryKey: ['track', assignmentId], queryFn: () => api.get(`/assignments/${assignmentId}/track`, trackSchema) });

/** Enunciado, política e etapas de um trabalho. Cada escrita recarrega a trilha e o resumo por trabalho (Hoje e Trabalhos). */
export function useTrackMutations(assignmentId: number) {
  const changed = useInvalidateDomains();
  const refresh = () => void changed(['tracks']);
  return {
    save: useMutation({ mutationFn: (input: TrackInput) => api.put(`/assignments/${assignmentId}/track`, input, trackSchema), onSuccess: refresh }),
    setStage: useMutation({
      mutationFn: ({ n, status }: { n: number; status: TrackStageStatus }) => api.put(`/assignments/${assignmentId}/track/stages/${n}`, { status }, trackSchema),
      onSuccess: refresh,
    }),
    /** A conversa do Tutor deste trabalho (uma por trabalho; criada no primeiro pedido). */
    openThread: useMutation({
      mutationFn: () => api.post(`/assignments/${assignmentId}/thread`, undefined, threadSchema),
      onSuccess: () => void changed(['chat']),
    }),
  };
}

/* ---------- Novidades do sync ---------- */
export const useChanges = () => useQuery({ queryKey: ['changes'], queryFn: () => api.get('/changes', changesSchema) });

export function useMarkChangesSeen() {
  const changed = useInvalidateDomains();
  return useMutation({
    mutationFn: () => api.post('/changes/seen'),
    onSuccess: () => void changed(['changes']),
  });
}

/* ---------- Tutor ---------- */
export const useThreads = () =>
  useQuery({ queryKey: ['threads'], queryFn: async () => (await api.get('/chats', listOf(threadSchema))).items });

/** Quantas perguntas ao Tutor ainda cabem hoje (teto diário de IA, ADR 0003). `enabled` falso (demonstração) não pergunta ao servidor. */
export const useAiQuota = (enabled: boolean) =>
  useQuery({ queryKey: ['ai-quota'], queryFn: () => api.get('/chats/quota', aiQuotaSchema), enabled });

export const useThread = (id: number | null) =>
  useQuery({
    queryKey: ['thread', id],
    queryFn: () => api.get(`/chats/${id}/messages`, threadWithMessagesSchema),
    enabled: id !== null,
  });

export function useThreadMutations() {
  const qc = useQueryClient();
  const changed = useInvalidateDomains();
  return {
    create: useMutation({
      mutationFn: (i: ThreadInput) => api.post('/chats', i, threadSchema),
      onSuccess: () => void changed(['chat']),
    }),
    remove: useMutation({
      mutationFn: (id: number) => api.del(`/chats/${id}`),
      onSuccess: (_, id) => {
        qc.removeQueries({ queryKey: ['thread', id] }); // não há o que recarregar: a conversa sumiu
        void changed(['chat']);
      },
    }),
  };
}

/* ---------- Propostas do Tutor (cartão de confirmação) ---------- */
export const useProposals = (threadId: number | null) =>
  useQuery({
    queryKey: ['proposals', threadId],
    queryFn: async () => (await api.get(`/chats/${threadId}/proposals${qs({ today: todayLocal() })}`, proposalListSchema)).items,
    enabled: threadId !== null,
  });

/**
 * Confirmar aplica a proposta no servidor; a resposta traz os domínios alterados (o front recarrega só as telas que os
 * leem). Nos dois casos, e também nos erros 409/410/422, a lista de propostas é recarregada: o servidor é quem diz
 * em que estado a proposta ficou.
 */
export function useProposalDecision() {
  const qc = useQueryClient();
  const changed = useInvalidateDomains();
  const reload = () => qc.invalidateQueries({ queryKey: ['proposals'] });
  return {
    confirm: useMutation({
      mutationFn: (id: number) => api.post(`/proposals/${id}/confirm`, { today: todayLocal() }, proposalConfirmResponseSchema),
      onSuccess: (r) => changed(r.changed),
      onSettled: reload,
    }),
    reject: useMutation({
      mutationFn: (id: number) => api.post(`/proposals/${id}/reject`, { today: todayLocal() }, proposalRejectResponseSchema),
      onSettled: reload,
    }),
    reload,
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
  const changed = useInvalidateDomains();
  return useMutation({
    mutationFn: (patch: { name?: string; level?: 'medio' | 'superior' | 'concurso'; weeklyGoalMinutes?: number; aiShareMaterials?: boolean }) =>
      api.patch('/me', patch, authResponseSchema),
    onSuccess: (data) => {
      qc.setQueryData(['me'], data.user);
      void changed(['profile']);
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
