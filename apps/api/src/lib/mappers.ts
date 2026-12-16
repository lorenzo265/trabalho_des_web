import { effectiveKind } from '@edumind/contracts';
import type {
  AccessLogEntry,
  AdminUserRow,
  Assignment,
  ChangeEvent,
  DeviceSession,
  Goal,
  Lesson,
  Material,
  Message,
  Subject,
  SyncRun,
  Thread,
  Topic,
  User,
} from '@edumind/contracts';
import type {
  AccessLogRow,
  AssignmentRow,
  ChangeRow,
  GoalRow,
  LessonRow,
  MaterialRow,
  MessageRow,
  SessionRow,
  SubjectRow,
  SyncRunRow,
  ThreadRow,
  TopicRow,
  UserRow,
} from '../db/rows';

export const toUser = (r: UserRow): User => ({
  id: r.id,
  name: r.name,
  email: r.email,
  role: r.role,
  level: r.level,
  weeklyGoalMinutes: r.weekly_goal_minutes,
  createdAt: r.created_at,
  lastLoginAt: r.last_login_at,
  google: r.google_sub !== null,
  hasPassword: r.password_hash !== '',
  aiShareMaterials: r.ai_share_materials === 1,
});

export const toSubject = (r: SubjectRow): Subject => ({
  id: r.id,
  name: r.name,
  professor: r.professor,
  room: r.room,
  color: r.color,
  source: r.source,
  createdAt: r.created_at,
  topicCount: r.topic_count,
  doneCount: r.done_count,
  targetAverage: r.target_average,
  officialName: r.official_name,
  alias: r.alias,
  hiddenAt: r.hidden_at,
  leftLexAt: r.left_lex_at,
});

export const toTopic = (r: TopicRow): Topic => ({
  id: r.id,
  subjectId: r.subject_id,
  title: r.title,
  notes: r.notes,
  position: r.position,
  status: r.status,
  dueDate: r.due_date,
  doneAt: r.done_at,
});

export const toGoal = (r: GoalRow): Goal => ({
  id: r.id,
  subjectId: r.subject_id,
  subjectName: r.subject_name,
  subjectColor: r.subject_color,
  goalDate: r.goal_date,
  description: r.description,
  targetMinutes: r.target_minutes,
  done: r.done === 1,
  doneAt: r.done_at,
  topicId: r.topic_id,
  topicTitle: r.topic_title,
  assignmentId: r.assignment_id,
  assignmentTitle: r.assignment_title,
});

export const toThread = (r: ThreadRow): Thread => ({
  id: r.id,
  subjectId: r.subject_id,
  subjectName: r.subject_name,
  subjectColor: r.subject_color,
  assignmentId: r.assignment_id,
  title: r.title,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export const toMessage = (r: MessageRow): Message => ({
  id: r.id,
  threadId: r.thread_id,
  role: r.role,
  content: r.content,
  createdAt: r.created_at,
});

export const toLesson = (r: LessonRow): Lesson => ({
  id: r.id,
  subjectId: r.subject_id,
  subjectName: r.subject_name,
  subjectColor: r.subject_color,
  date: r.date,
  start: r.start_time,
  end: r.end_time,
  topic: r.topic,
  room: r.room,
});

export const toAssignment = (r: AssignmentRow): Assignment => ({
  id: r.id,
  subjectId: r.subject_id,
  subjectName: r.subject_name,
  subjectColor: r.subject_color,
  title: r.title,
  description: r.description,
  dueDate: r.due_date,
  status: r.status,
  grade: r.grade,
  weight: r.weight,
  deliveredOutsideAt: r.delivered_outside_at,
  leftLexAt: r.left_lex_at,
  kind: effectiveKind(r.title, r.kind_informed),
  kindInformed: r.kind_informed !== null,
});

export const toChange = (r: ChangeRow): ChangeEvent => ({
  id: r.id,
  kind: r.kind,
  subjectId: r.subject_id,
  subjectName: r.subject_name,
  subjectColor: r.subject_color,
  title: r.title,
  oldValue: r.old_value,
  newValue: r.new_value,
  createdAt: r.created_at,
  seen: r.seen_at !== null,
});

export const toAccessLog = (r: AccessLogRow): AccessLogEntry => ({
  id: r.id,
  userId: r.user_id,
  userName: r.user_name,
  userEmail: r.user_email,
  method: r.method,
  device: r.device,
  ip: r.ip,
  loginAt: r.login_at,
  logoutAt: r.logout_at,
  logoutReason: r.logout_reason,
});

export const toDeviceSession = (
  r: SessionRow & { user_name?: string; user_email?: string },
  currentId?: number,
): DeviceSession => ({
  id: r.id,
  device: r.device,
  ip: r.ip,
  createdAt: r.created_at,
  lastSeenAt: r.last_seen_at,
  expiresAt: r.expires_at,
  current: r.id === currentId,
  ...(r.user_name !== undefined
    ? { userId: r.user_id, userName: r.user_name, userEmail: r.user_email ?? null }
    : {}),
});

export const toSyncRun = (r: SyncRunRow): SyncRun => ({
  id: r.id,
  source: r.source,
  status: r.status,
  startedAt: r.started_at,
  finishedAt: r.finished_at,
  stats: r.stats_json ? (JSON.parse(r.stats_json) as SyncRun['stats']) : null,
  error: r.error,
  fetchedAt: r.fetched_at,
});

export type { AdminUserRow };

export const toMaterial = (r: MaterialRow, chunks: number): Material => ({
  id: r.id,
  subjectId: r.subject_id,
  folders: JSON.parse(r.folders) as string[],
  fileName: r.file_name,
  mimeType: r.mime_type,
  size: r.size,
  status: r.status,
  chunks,
  createdAt: r.created_at,
});
