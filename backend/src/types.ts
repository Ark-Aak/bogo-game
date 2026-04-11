export type SequenceState = {
  sequence: number[];
  version: number;
  updatedAt: string;
  winnerUserId: string | null;
  solvedAt: string | null;
  roundNumber: number;
};

export type SessionUser = {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  isAdmin: boolean;
  rewardPoints: number;
};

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

export type GameEventPayload = {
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
  roundStatus?: RoundStatus;
  recentOperations: Array<{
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
  }>;
};

export type DailyUserState = {
  userId: string;
  stateDate: string;
  freeActionUsed: boolean;
  freePairLeft: number | null;
  freePairRight: number | null;
  powUsageCount: number;
  cooldownUntil: string | null;
};

export type RoundStatus = {
  roundNumber: number;
  winnerDisplayName: string | null;
  solvedAt: string | null;
  nextRoundAt: string | null;
  operationCount: number;
};
