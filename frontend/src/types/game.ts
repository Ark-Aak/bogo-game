export type LeaderboardEntry = {
  rank: number;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  rewardPoints: number;
  winCount: number;
  lastWinAt: string | null;
};

export type Prize = {
  id: string;
  title: string;
  description: string;
  costPoints: number;
  stock: number | null;
  active: boolean;
  fulfillmentMode: 'manual' | 'auto_card';
  availableCardCount?: number;
  createdAt: string;
};

export type PrizeRedemption = {
  id: string;
  prizeId: string;
  prizeTitle: string;
  costPoints: number;
  fulfillmentMode: 'manual' | 'auto_card';
  fulfillmentStatus: 'pending' | 'delivered';
  cardCode: string | null;
  createdAt: string;
};

export type RecentOperation = {
  id: string;
  roundNumber: number;
  displayName: string;
  username: string;
  actionType: 'swap' | 'skip' | 'refresh' | 'win';
  indexA: number | null;
  indexB: number | null;
  inversionDelta: number;
  expectedVersion: number;
  resultingVersion: number;
  createdAt: string;
};

export type SequenceState = {
  sequence: number[];
  version: number;
  updatedAt: string;
  winnerUserId: string | null;
  solvedAt: string | null;
};

export type RealtimeRoundStateMessage = {
  type: 'round_state';
  date: string;
  roundId: string;
  state: SequenceState;
  transition?: {
    actionType: 'swap' | 'skip';
    indexA: number;
    indexB: number;
    actorUserId: string;
  };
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

export type PowChallenge = {
  challengeId: string;
  seed: string;
  salt: string;
  difficulty: number;
  memoryKiB: number;
  timeCost: number;
  parallelism: number;
  expiresAt: string;
};

export type PowStats = {
  attempts: number;
  durationSeconds: number;
};

export type PowMonitoringSnapshot = {
  threadCount: number;
  totalAttempts: number;
  lastWorker: string;
};

export type SwapAnimationState = {
  left: number;
  right: number;
  leftValue: number;
  rightValue: number;
  leftRect: DOMRect;
  rightRect: DOMRect;
  theme: 'local' | 'remote';
};

export type PublicMeta = {
  pow: {
    algorithm: string;
    cooldownSeconds: number;
    memoryKiB: number;
    timeCost: number;
    parallelism: number;
    baseDifficulty: number;
    difficultyStepUses: number;
  };
};
