import type { HskVersion, UserProfile } from '@hanzigo/shared';
import { getOfflineLesson, getOfflinePack } from './offlineDb';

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

  try {
    const res = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || `Lỗi kết nối máy chủ (${res.status})`);
    }
    return data as T;
  } catch (networkErr) {
    // Offline fallback for GET requests to level sections & lesson players
    const method = (options.method || 'GET').toUpperCase();
    if (method === 'GET') {
      const levelMatch = endpoint.match(/^\/hsk\/levels\/(\d+)\?version=(2\.0|3\.0)/);
      if (levelMatch) {
        const pack = await getOfflinePack(levelMatch[2] as HskVersion, Number(levelMatch[1]));
        if (pack) {
          return {
            hskVersion: pack.hskVersion,
            level: pack.hskLevel,
            sections: pack.sections,
          } as unknown as T;
        }
      }

      const lessonMatch = endpoint.match(/^\/lessons\/([^?]+)/);
      if (lessonMatch) {
        const cachedLesson = await getOfflineLesson(lessonMatch[1]);
        if (cachedLesson) {
          return cachedLesson as T;
        }
      }
    }
    throw networkErr;
  }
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
