import type { ChangeKind } from '@edumind/contracts';

/** Formato das linhas do SQLite (snake_case) usadas pelos módulos. */

export interface UserRow {
  id: number;
  email: string;
  name: string;
  /** Vazio quando a conta foi criada pelo Google (sem senha). */
  password_hash: string;
  /** `sub` da conta Google ligada; `null` sem Google. */
  google_sub: string | null;
  level: 'medio' | 'superior' | 'concurso';
  role: 'user' | 'admin';
  is_active: number;
  weekly_goal_minutes: number;
  /** 1 = os trechos dos materiais vão ao serviço de IA junto da pergunta; 0 = o aluno desligou. */
  ai_share_materials: number;
  created_at: string;
  last_login_at: string | null;
  /** Quando marcou o aviso de privacidade ao criar a conta; `null` em conta anterior ao aviso. */
  privacy_accepted_at: string | null;
}

export interface SessionRow {
  id: number;
  user_id: number;
  token_hash: string;
  device: string;
  user_agent: string | null;
  ip: string | null;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  revoked_at: string | null;
  revoke_reason: 'manual' | 'expired' | 'revoked' | 'admin' | null;
}

export interface AccessLogRow {
  id: number;
  user_id: number | null;
  user_name: string;
  user_email: string;
  session_id: number | null;
  method: 'password' | 'google';
  device: string;
  ip: string | null;
  login_at: string;
  logout_at: string | null;
  logout_reason: 'manual' | 'expired' | 'revoked' | 'admin' | null;
}

export interface SubjectRow {
  id: number;
  user_id: number;
  name: string;
  professor: string | null;
  room: string | null;
  color: string;
  source: 'manual' | 'scraper';
  external_id: string | null;
  created_at: string;
  topic_count: number;
  done_count: number;
  target_average: number;
  official_name: string | null;
  alias: string | null;
  hidden_at: string | null;
  left_lex_at: string | null;
}

export interface TopicRow {
  id: number;
  subject_id: number;
  title: string;
  notes: string | null;
  position: number;
  status: 'pendente' | 'estudando' | 'concluido';
  due_date: string | null;
  done_at: string | null;
}

export interface GoalRow {
  id: number;
  user_id: number;
  subject_id: number;
  subject_name: string;
  subject_color: string;
  goal_date: string;
  description: string;
  target_minutes: number | null;
  done: number;
  done_at: string | null;
  topic_id: number | null;
  topic_title: string | null;
  assignment_id: number | null;
  assignment_title: string | null;
}

export interface ThreadRow {
  id: number;
  user_id: number;
  subject_id: number | null;
  subject_name: string | null;
  subject_color: string | null;
  assignment_id: number | null;
  title: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProposalRow {
  id: number;
  user_id: number;
  thread_id: number | null;
  kind: 'study_actions' | 'plan_adjustment';
  summary: string;
  payload: string;
  status: 'pending' | 'applied' | 'rejected' | 'expired' | 'failed';
  created_at: string;
  expires_at: string;
  decided_at: string | null;
  result: string | null;
  error: string | null;
}

export interface MessageRow {
  id: number;
  thread_id: number;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
}

export interface LessonRow {
  id: number;
  subject_id: number;
  subject_name: string;
  subject_color: string;
  external_id: string;
  date: string;
  start_time: string;
  end_time: string;
  topic: string | null;
  room: string | null;
  updated_at: string;
}

export interface AssignmentRow {
  id: number;
  subject_id: number;
  subject_name: string;
  subject_color: string;
  external_id: string;
  title: string;
  description: string | null;
  due_date: string;
  status: 'pendente' | 'entregue' | 'corrigido';
  grade: number | null;
  weight: number;
  delivered_outside_at: string | null;
  left_lex_at: string | null;
  /** O tipo que o aluno informou (vale mais que o deduzido do nome); `null` se não informou. */
  kind_informed: 'prova' | 'trabalho' | 'exercicio' | null;
  updated_at: string;
}

export interface ChangeRow {
  id: number;
  user_id: number;
  subject_id: number;
  subject_name: string;
  subject_color: string;
  kind: ChangeKind;
  title: string;
  old_value: string | null;
  new_value: string | null;
  created_at: string;
  seen_at: string | null;
}

export interface SyncRunRow {
  id: number;
  user_id: number;
  source: 'mock' | 'portal';
  status: 'running' | 'ok' | 'error';
  started_at: string;
  finished_at: string | null;
  stats_json: string | null;
  error: string | null;
  fetched_at: string | null;
}

export interface MaterialRow {
  id: number;
  user_id: number;
  subject_id: number;
  /** JSON (string[]): pastas dentro do .zip, sem a da disciplina. */
  folders: string;
  file_name: string;
  mime_type: string;
  size: number;
  sha256: string;
  status: 'pending' | 'ok' | 'skipped' | 'failed';
  error: string | null;
  created_at: string;
  indexed_at: string | null;
}

export interface WorkTrackRow {
  id: number;
  user_id: number;
  assignment_id: number;
  brief: string | null;
  policy: 'sem_ia' | 'entender' | 'orientar';
  hint_level: number;
  attempts_since_hint: number;
  created_at: string;
  updated_at: string;
}

export interface WorkTrackStageRow {
  track_id: number;
  stage: number;
  status: 'feita' | 'pulada';
  at: string;
}

export interface WorkTrackEventRow {
  id: number;
  track_id: number;
  kind: 'tentativa' | 'dica' | 'pedido_recusado' | 'encaminhamento';
  level: number | null;
  at: string;
}
