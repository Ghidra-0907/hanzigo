import type { HskVersion, UserProfile } from '@hanzigo/shared';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Lỗi kết nối máy chủ (${res.status})`);
  }
  return data as T;
}

export interface HskLevelCardData {
  level: number;
  hskVersion: HskVersion;
  titleVi: string;
  badgeZh: string;
  summaryVi: string;
  vocabularyCount: number;
  grammarCount: number;
  lessonCount: number;
  completedLessons: number;
  progressPercent: number;
}

export interface AuthResponse {
  token: string;
  user: UserProfile;
}
