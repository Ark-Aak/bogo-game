import type { LeaderboardEntry, PowChallenge, Prize, PrizeRedemption, PublicMeta, RecentOperation, SequenceState } from './types/game';

export const API_BASE = import.meta.env.VITE_API_BASE ?? 'http://localhost:3000';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const headers = new Headers(options?.headers ?? {});
  const hasBody = options?.body !== undefined && options?.body !== null;

  if (hasBody && !(options?.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...options,
    headers
  });

  const text = await response.text();
  const data = text ? JSON.parse(text) as unknown : null;

  if (!response.ok) {
    const message = typeof data === 'object' && data !== null && 'message' in data && typeof data.message === 'string'
      ? data.message
      : '请求失败';
    throw new Error(message);
  }

  return data as T;
}

export type GameStateResponse = {
  date: string;
  roundId: string;
  state: SequenceState;
  userState: {
    userId: string;
    stateDate: string;
    freeActionUsed: boolean;
    freePairLeft: number | null;
    freePairRight: number | null;
    powUsageCount: number;
    cooldownUntil: string | null;
  };
  cooldownActive: boolean;
  leaderboard: LeaderboardEntry[];
  recentOperations: RecentOperation[];
  roundStatus: {
    roundNumber: number;
    winnerDisplayName: string | null;
    solvedAt: string | null;
    nextRoundAt: string | null;
    operationCount: number;
  };
};

export type AuthMeResponse = {
  providerName: string;
  user: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
    isAdmin: boolean;
    rewardPoints: number;
  } | null;
};

export function fetchMe() {
  return request<AuthMeResponse>('/api/auth/me');
}

export function beginOAuthLogin() {
  window.location.href = `${API_BASE}/api/auth/login`;
}

export function submitAction(payload: {
  expectedVersion: number;
  action: 'swap' | 'skip';
  left: number;
  right: number;
}) {
  return request<{ sequence: number[]; version: number; solved: boolean; cooldownUntil: string; pointsAwarded: number; roundStatus: GameStateResponse['roundStatus'] }>('/api/game/action', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export function fetchState() {
  return request<GameStateResponse>('/api/game/state');
}

export function createPowChallenge() {
  return request<PowChallenge>('/api/pow/challenge', {
    method: 'POST'
  });
}

export function verifyPow(payload: { challengeId: string; nonce: string }) {
  return request<{ ok: boolean; hash: string; difficulty: number }>('/api/pow/verify', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export function resetPowDifficulty() {
  return request<{ ok: boolean; rewardPointsSpent: number; previousDifficulty: number; nextDifficulty: number }>('/api/pow/reset-difficulty', {
    method: 'POST'
  });
}

export function logout() {
  return request<{ ok: boolean }>('/api/auth/logout', {
    method: 'POST'
  });
}

export function fetchLeaderboard(limit = 10) {
  return request<{ items: GameStateResponse['leaderboard'] }>(`/api/leaderboard?limit=${limit}`);
}

export function fetchPrizes() {
  return request<{ items: Prize[] }>('/api/shop/prizes');
}

export function fetchRedemptions() {
  return request<{ items: PrizeRedemption[] }>('/api/shop/redemptions');
}

export function fetchPublicMeta() {
  return request<PublicMeta>('/api/meta/public');
}

export function createPrize(payload: {
  title: string;
  description: string;
  costPoints: number;
  stock: number | null;
  active: boolean;
  fulfillmentMode: 'manual' | 'auto_card';
}) {
  return request<Prize>('/api/shop/prizes', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export function updatePrize(prizeId: string, payload: {
  title: string;
  description: string;
  costPoints: number;
  stock: number | null;
  active: boolean;
  fulfillmentMode: 'manual' | 'auto_card';
}) {
  return request<Prize>(`/api/shop/prizes/${prizeId}`, {
    method: 'PUT',
    body: JSON.stringify(payload)
  });
}

export function redeemPrize(prizeId: string) {
  return request<{ redemption: PrizeRedemption; rewardPoints: number }>('/api/shop/redeem', {
    method: 'POST',
    body: JSON.stringify({ prizeId })
  });
}

export function addPrizeCardCodes(prizeId: string, codes: string[]) {
  return request<{ added: number }>(`/api/shop/prizes/${prizeId}/cards`, {
    method: 'POST',
    body: JSON.stringify({ codes })
  });
}

export function createGameStreamUrl() {
  const url = new URL(API_BASE.replace(/^http/, 'ws'));
  url.pathname = '/api/game/ws';
  return url.toString();
}
