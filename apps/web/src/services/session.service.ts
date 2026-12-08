import api from './api';
import type {
  Domain,
  Difficulty,
  InterviewMode,
  TechStack,
  SprintMeta,
  EvaluationReport,
} from '@prepsync/shared';

export interface CreateSessionOptions {
  mode?: InterviewMode;
  stack?: TechStack;
  focusTopic?: string;
  sprintMeta?: SprintMeta;
  replaceActive?: boolean;
}

export interface CreateSessionResponse {
  sessionId: string;
  question: string;
  domain: Domain;
  difficulty: Difficulty;
  durationMinutes: number;
  mode?: InterviewMode;
  stack?: TechStack;
  sprintMeta?: SprintMeta;
  startedAt: string;
}

export interface SendMessageResponse {
  aiResponse: string;
  transcriptLength: number;
  timeRemainingMinutes: number;
}

export interface EndSessionResponse {
  sessionId: string;
  status: string;
  mode?: InterviewMode;
  stack?: TechStack;
  sprintMeta?: SprintMeta;
  evaluationReport: EvaluationReport;
}

export async function createSession(
  domain: Domain,
  difficulty: Difficulty,
  durationMinutes: number,
  options: CreateSessionOptions = {},
): Promise<CreateSessionResponse> {
  const { data } = await api.post('/sessions', {
    domain,
    difficulty,
    durationMinutes,
    ...options,
  });
  return data;
}

export async function transcribeAudioBase64(
  audioBase64: string,
  filename = 'voice-answer.webm',
  mimeType = 'audio/webm',
): Promise<string> {
  const { data } = await api.post<{ text: string }>('/sessions/transcribe', {
    audioBase64,
    filename,
    mimeType,
  });
  return data.text || '';
}

export async function sendMessage(
  sessionId: string,
  content: string,
  type: 'text' | 'code' = 'text',
): Promise<SendMessageResponse> {
  const { data } = await api.post(`/sessions/${sessionId}/message`, { content, type });
  return data;
}

export async function endSession(sessionId: string): Promise<EndSessionResponse> {
  const { data } = await api.patch(`/sessions/${sessionId}/end`);
  return data;
}

export async function getSession(sessionId: string) {
  const { data } = await api.get(`/sessions/${sessionId}`);
  return data;
}

export async function listSessions(params?: {
  page?: number;
  limit?: number;
  domain?: string;
  type?: string;
}) {
  const { data } = await api.get('/sessions', { params });
  return data;
}
