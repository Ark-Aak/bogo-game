<template>
  <main class="shell">
    <GameHeader :page="page" :current-user="Boolean(currentUser)" :is-admin="Boolean(currentUser?.isAdmin)" @navigate="page = $event" />

    <section v-if="!currentUser" class="guest-layout">
      <section class="panel login-panel">
        <div class="panel-heading">
          <div>
            <p class="panel-kicker">OAuth Access</p>
            <h2>登录进入牌局</h2>
          </div>
        </div>
        <p class="help">登录后即可加入本轮，系统会为你分配两个位置供你选择交换或跳过。</p>
        <div class="login-actions">
          <button @click="login" :disabled="loading">{{ loading ? '跳转中...' : '使用 CP OAuth 登录' }}</button>
        </div>
        <div class="brief-grid">
          <div class="brief-card">
            <span class="brief-label">哈希算法</span>
            <strong>{{ publicMeta?.pow.algorithm ?? 'Argon2id' }}</strong>
          </div>
          <div class="brief-card">
            <span class="brief-label">操作间隔</span>
            <strong>{{ publicMeta?.pow.cooldownSeconds ?? 0 }}s</strong>
          </div>
          <div class="brief-card">
            <span class="brief-label">PoW 参数</span>
            <strong>{{ publicMeta ? `${publicMeta.pow.memoryKiB} KiB / t=${publicMeta.pow.timeCost}` : '-' }}</strong>
          </div>
        </div>
      </section>

      <aside class="panel side-panel leaderboard-panel">
        <div class="panel-heading">
          <div>
            <p class="panel-kicker">Ranking</p>
            <h2>排行榜预览</h2>
          </div>
          <span class="panel-pill">积分榜</span>
        </div>

        <LeaderboardList :items="leaderboard" :fresh-ids="freshLeaderboardIds" />
      </aside>
    </section>

    <section v-else-if="page === 'game'" class="workspace">
      <aside class="panel side-panel activity-panel">
        <div class="panel-heading">
          <div>
            <p class="panel-kicker">Activity Feed</p>
            <h2>最近操作</h2>
          </div>
          <span class="panel-pill">累计 {{ state?.roundStatus.operationCount ?? 0 }} 次</span>
        </div>

        <ActivityList :items="state?.recentOperations ?? []" :fresh-ids="freshOperationIds" />
      </aside>

      <section class="center-stack">
        <section class="panel status-panel">
          <div class="status-head">
            <div class="identity">
              <img v-if="currentUser.avatarUrl" :src="currentUser.avatarUrl" alt="avatar" class="avatar" />
              <div>
                <p class="panel-kicker">Signed In</p>
                <h2>{{ currentUser.displayName }}</h2>
                <p class="secondary">@{{ currentUser.username }}</p>
              </div>
            </div>
            <button class="ghost quiet" @click="handleLogout" :disabled="loading">退出登录</button>
          </div>

          <div class="metric-grid">
            <article class="metric-card">
              <span class="metric-label">当前版本</span>
              <strong class="metric-value">#{{ state?.roundStatus.roundNumber ?? 1 }} / v{{ state?.state.version ?? '-' }}</strong>
            </article>
            <article class="metric-card">
              <span class="metric-label">我的积分</span>
              <strong class="metric-value">{{ currentUser.rewardPoints }}</strong>
            </article>
            <article class="metric-card">
              <span class="metric-label">冷却状态</span>
              <strong class="metric-value">{{ cooldownText }}</strong>
            </article>
            <article class="metric-card">
              <span class="metric-label">下次 PoW</span>
              <strong class="metric-value">难度 {{ nextPowDifficulty }}</strong>
            </article>
            <article class="metric-card">
              <span class="metric-label">实时连接</span>
              <strong class="metric-value status-inline">
                <span class="status-dot" :class="`status-${connectionStatus}`"></span>
                {{ connectionStatusLabel }}
              </strong>
            </article>
          </div>
          <p class="action-note compact-note">难度 = 需要满足的十六进制前导零数量；每两次使用 PoW，难度 +1。</p>
          <p v-if="state?.roundStatus.winnerDisplayName && state?.roundStatus.nextRoundAt" class="action-note compact-note">
            本轮胜者：{{ state.roundStatus.winnerDisplayName }}；累计操作 {{ state.roundStatus.operationCount }} 次；新序列将在 {{ nextRoundCountdown }} 后刷新。
          </p>
        </section>

        <SequenceBoard
          :sequence="state?.state.sequence ?? []"
          :pair="pair"
          :pair-ready="pairReady"
          :cooldown-active="cooldownActive"
          :swap-animation="swapAnimation"
          :predicted-swap-delta="predictedSwapDelta"
          :winner-display-name="state?.roundStatus.winnerDisplayName"
          :next-round-at="state?.roundStatus.nextRoundAt"
          :operation-count="state?.roundStatus.operationCount"
          :now-ms="nowMs"
          :register-cell-ref="setCellRef"
        />

        <section class="panel action-panel">
          <div class="action-grid">
            <button @click="act('swap')" :disabled="actionDisabled">交换</button>
            <button class="ghost" @click="act('skip')" :disabled="actionDisabled">跳过</button>
            <button class="secondary-btn" @click="startMining" :disabled="mining">{{ mining ? 'PoW 进行中...' : 'PoW 解除冷却' }}</button>
          </div>
          <div class="pow-reset-row">
            <button class="ghost" :disabled="!canResetPowDifficulty" @click="handleResetPowDifficulty">{{ resetPowDifficultyLabel }}</button>
            <span class="help">{{ resetPowDifficultyHint }}</span>
          </div>
          <div class="settings-strip">
            <label class="setting-item">
              <span class="brief-label">PoW 节奏</span>
              <AppSelect v-model="miningPresetKey" :options="miningPresetOptions as unknown as Array<{ label: string; value: string | number }>" />
            </label>
            <label class="setting-item">
              <span class="brief-label">线程数</span>
              <div class="thread-slider-wrap">
                <input v-model.number="miningThreadCount" class="thread-slider" type="range" min="1" max="16" step="1" @change="handleThreadSliderChange" />
                <div class="thread-slider-scale">
                  <span
                    v-for="(item, index) in miningThreadOptions"
                    :key="item.value"
                    class="thread-scale-item"
                    :class="{ active: Number(item.value) === miningThreadCount }"
                    :style="threadScaleStyle(Number(item.value), index, miningThreadOptions.length)"
                  >
                    {{ item.label }}
                  </span>
                </div>
              </div>
            </label>
            <div class="setting-item static">
              <span class="brief-label">说明</span>
              <span class="setting-value">难度 = 前导零数量；每两次 PoW，难度 +1；线程越多，占用越高</span>
            </div>
          </div>
          <p class="action-note">PoW 状态完成后会自动隐藏。你可以在这里控制网页端的 PoW 节奏。</p>
          <p class="action-note compact-note">积分规则：胜利 +100；逆序对每减少 2 个 +1 分，每增加 2 个 -1 分（均向上取整）。积分低于 0 时冷却变为 10 倍，但仍可用 PoW 解除。重置 PoW 难度时，每高 1 级多消耗 2 积分。</p>
        </section>

        <PowPanel
          :challenge="powInfo"
          :stats="powStats"
          :message="minerMessage"
          :monitoring="activeMonitoring"
          :remaining-text="powRemainingText"
          :mining="mining"
          @stop="stopMiningManually"
          @retry="startMining"
        />
      </section>

      <aside class="panel side-panel leaderboard-panel">
        <div class="panel-heading">
          <div>
            <p class="panel-kicker">Leaderboard</p>
            <h2>排行榜</h2>
          </div>
          <span class="panel-pill">积分榜</span>
        </div>

        <LeaderboardList :items="leaderboard" :current-user-id="currentUser.id" :fresh-ids="freshLeaderboardIds" />
      </aside>
    </section>

    <section v-else class="single-column-page">
      <ShopPanel
        :mode="page === 'admin' ? 'admin' : 'shop'"
        :is-admin="currentUser.isAdmin"
        :reward-points="currentUser.rewardPoints"
        :prizes="page === 'admin' ? prizes : prizes.filter((item) => item.active)"
        :redemptions="redemptions"
        @redeem="handleRedeemPrize"
        @create-prize="handleCreatePrize"
        @update-prize="handleUpdatePrize"
        @add-codes="handleAddPrizeCodes"
      />
    </section>
  </main>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { ComponentPublicInstance } from 'vue';
import { useToast } from 'vue-toastification';
import ActivityList from './ActivityList.vue';
import AppSelect from './AppSelect.vue';
import GameHeader from './GameHeader.vue';
import LeaderboardList from './LeaderboardList.vue';
import PowPanel from './PowPanel.vue';
import SequenceBoard from './SequenceBoard.vue';
import ShopPanel from './ShopPanel.vue';
import {
  addPrizeCardCodes,
  beginOAuthLogin,
  createGameStreamUrl,
  createPowChallenge,
  createPrize,
  fetchPublicMeta,
  fetchPrizes,
  fetchRedemptions,
  fetchMe,
  fetchState,
  logout,
  resetPowDifficulty,
  redeemPrize,
  submitAction,
  type AuthMeResponse,
  type GameStateResponse,
  updatePrize,
  verifyPow
} from '../api';
import { computeDisplayedDifficulty } from '../lib/pow';
import { inversionDelta } from '../lib/sequence-metrics';
import type { PowChallenge, PowStats, Prize, PrizeRedemption, PublicMeta, RealtimeRoundStateMessage, SwapAnimationState } from '../types/game';

const toast = useToast();
const currentUser = ref<AuthMeResponse['user']>(null);
const state = ref<GameStateResponse | null>(null);
const leaderboard = ref<GameStateResponse['leaderboard']>([]);
const page = ref<'game' | 'shop' | 'admin'>('game');
const loading = ref(false);
const mining = ref(false);
const powInfo = ref<PowChallenge | null>(null);
const powStats = ref<PowStats | null>(null);
const prizes = ref<Prize[]>([]);
const redemptions = ref<PrizeRedemption[]>([]);
const publicMeta = ref<PublicMeta | null>(null);
const minerMessage = ref('尚未开始 PoW');
const nowMs = ref(Date.now());
const miningPresetKey = ref<'max' | 'balanced' | 'quiet'>('balanced');
const miningThreadCount = ref(2);
const miningMonitor = ref<Record<number, number>>({});
const reconnectTimer = ref<number | null>(null);
const connectionStatus = ref<'connected' | 'reconnecting' | 'disconnected'>('disconnected');
const freshOperationIds = ref<string[]>([]);
const freshLeaderboardIds = ref<string[]>([]);
const cellRefs = ref<Array<HTMLElement | null>>([]);
const swapAnimation = ref<SwapAnimationState | null>(null);
const miningPresetOptions: Array<{ label: string; value: string | number }> = [
  { label: '全速', value: 'max' },
  { label: '均衡', value: 'balanced' },
  { label: '安静', value: 'quiet' }
];
const miningThreadOptions: Array<{ label: string; value: string | number }> = [
  { label: '1', value: 1 },
  { label: '2', value: 2 },
  { label: '4', value: 4 },
  { label: '8', value: 8 },
  { label: '12', value: 12 },
  { label: '16', value: 16 }
];
let socket: WebSocket | null = null;
let countdownTimer: number | null = null;
let swapAnimationTimer: number | null = null;
let refreshInFlight: Promise<void> | null = null;
let freshHighlightTimer: number | null = null;
let localSwapLock = false;
let socketMessageQueue: Promise<void> = Promise.resolve();
let lastAnimatedVersion = 0;
let highThreadWarningShown = false;

let miningWorkers: Worker[] = [];

function createMiningWorker() {
  return new Worker(new URL('../workers/powWorker.ts', import.meta.url), { type: 'module' });
}

function stopMiningWorkers() {
  for (const current of miningWorkers) {
    current.terminate();
  }
  miningWorkers = [];
}

function errorMessageOf(error: unknown, fallback = '操作失败') {
  return error instanceof Error ? error.message : fallback;
}

function resetPowPanel() {
  powInfo.value = null;
  powStats.value = null;
  minerMessage.value = '尚未开始 PoW';
  miningMonitor.value = {};
  mining.value = false;
  stopMiningWorkers();
}

function stopMiningManually() {
  if (!mining.value && !powInfo.value) {
    return;
  }

  resetPowPanel();
  notifySuccess('已停止当前 PoW');
}

function persistSetting<T extends string | number>(key: string, value: T) {
  window.localStorage.setItem(key, String(value));
}

function restoreNumberSetting(key: string, fallback: number) {
  const raw = window.localStorage.getItem(key);
  const value = raw ? Number(raw) : NaN;
  return Number.isFinite(value) ? value : fallback;
}

function restoreStringSetting<T extends string>(key: string, fallback: T) {
  const raw = window.localStorage.getItem(key);
  return (raw as T | null) ?? fallback;
}

function setCellRef(index: number, element: Element | ComponentPublicInstance | null) {
  cellRefs.value[index] = element instanceof HTMLElement ? element : null;
}

function clearSwapAnimation() {
  swapAnimation.value = null;
  if (swapAnimationTimer !== null) {
    window.clearTimeout(swapAnimationTimer);
    swapAnimationTimer = null;
  }
}

function clearFreshHighlights() {
  freshOperationIds.value = [];
  freshLeaderboardIds.value = [];
  if (freshHighlightTimer !== null) {
    window.clearTimeout(freshHighlightTimer);
    freshHighlightTimer = null;
  }
}

function markFreshItems(payload: RealtimeRoundStateMessage) {
  const previousOperationIds = new Set(state.value?.recentOperations.map((item) => item.id) ?? []);
  const previousLeaderboardIds = new Set(leaderboard.value.map((item) => item.userId));

  freshOperationIds.value = payload.recentOperations
    .filter((item) => !previousOperationIds.has(item.id))
    .map((item) => item.id);

  freshLeaderboardIds.value = payload.leaderboard
    .filter((item) => !previousLeaderboardIds.has(item.userId))
    .map((item) => item.userId);

  if (freshOperationIds.value.length || freshLeaderboardIds.value.length) {
    if (freshHighlightTimer !== null) {
      window.clearTimeout(freshHighlightTimer);
    }
    freshHighlightTimer = window.setTimeout(() => {
      clearFreshHighlights();
    }, 1800);
  }
}

async function playSwapAnimation(left: number, right: number, sequence: number[], theme: 'local' | 'remote') {
  const leftElement = cellRefs.value[left];
  const rightElement = cellRefs.value[right];

  if (!leftElement || !rightElement) {
    return;
  }

  clearSwapAnimation();
  swapAnimation.value = {
    left,
    right,
    leftValue: sequence[left],
    rightValue: sequence[right],
    leftRect: leftElement.getBoundingClientRect(),
    rightRect: rightElement.getBoundingClientRect(),
    theme
  };

  await nextTick();
  await new Promise<void>((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });

  await new Promise<void>((resolve) => {
    swapAnimationTimer = window.setTimeout(() => {
      clearSwapAnimation();
      resolve();
    }, 540);
  });
}

async function maybeAnimateRemoteTransition(payload: RealtimeRoundStateMessage) {
  if (localSwapLock || payload.transition?.actionType !== 'swap' || !state.value) {
    return;
  }

  if (payload.transition.actorUserId === currentUser.value?.id) {
    return;
  }

  if (payload.state.version <= lastAnimatedVersion) {
    return;
  }

  await playSwapAnimation(payload.transition.indexA, payload.transition.indexB, state.value.state.sequence, 'remote');
  lastAnimatedVersion = payload.state.version;
}

const miningPresets = {
  max: { throttleMs: 0, progressEvery: 3 },
  balanced: { throttleMs: 12, progressEvery: 4 },
  quiet: { throttleMs: 35, progressEvery: 5 }
} as const;

function bindWorker(worker: Worker) {
  worker.onmessage = async (event: MessageEvent<{ type: string; nonce?: string; hash?: string; attempts?: number; durationMs?: number; workerId?: number; message?: string }>) => {
    if (event.data.type === 'progress') {
      if (event.data.workerId) {
        miningMonitor.value = {
          ...miningMonitor.value,
          [event.data.workerId]: event.data.attempts ?? 0
        };
      }
      minerMessage.value = `线程 ${event.data.workerId ?? 0}：已尝试 ${event.data.attempts} 次，最新哈希 ${event.data.hash?.slice(0, 12)}...`;
      return;
    }

    if (event.data.type === 'done' && powInfo.value && event.data.nonce) {
      if (!mining.value) {
        return;
      }

      try {
        if (event.data.workerId) {
          miningMonitor.value = {
            ...miningMonitor.value,
            [event.data.workerId]: event.data.attempts ?? 0
          };
        }

        mining.value = false;
        stopMiningWorkers();
        const totalAttempts = Object.values(miningMonitor.value).reduce((sum, value) => sum + Number(value), 0);
        powStats.value = {
          attempts: totalAttempts > 0 ? totalAttempts : (event.data.attempts ?? 0),
          durationSeconds: Number((((event.data.durationMs ?? 0) / 1000)).toFixed(1))
        };
        if (event.data.workerId) {
          miningMonitor.value = {
            ...miningMonitor.value,
            [event.data.workerId]: event.data.attempts ?? 0
          };
        }
        await verifyPow({
          challengeId: powInfo.value.challengeId,
          nonce: event.data.nonce
        });
        notifySuccess(`PoW 通过，线程 ${event.data.workerId ?? 0} 命中，尝试 ${powStats.value.attempts} 次，耗时 ${powStats.value.durationSeconds}s`);
        resetPowPanel();
        await refreshAll(true);
      } catch (error) {
        notifyError(errorMessageOf(error, 'PoW 校验失败'));
      }
      return;
    }

    if (event.data.type === 'error' && mining.value) {
      if ((event.data.message ?? '').toLowerCase().includes('out of memory')) {
        const { previous, next } = lowerThreadCountAfterCrash();
        resetPowPanel();
        notifyError(
          next < previous
            ? `WebAssembly 内存不足，已自动从 ${previous} 线程降到 ${next} 线程，请重试`
            : 'WebAssembly 内存不足，已停止当前 PoW。请稍后再试'
        );
        return;
      }
      notifyError(event.data.message ?? 'PoW 失败');
    }
  };

  worker.onerror = (event) => {
    if (!mining.value) {
      return;
    }

    const { previous, next } = lowerThreadCountAfterCrash();
    resetPowPanel();
    notifyError(
      next < previous
        ? `线程崩溃，已自动从 ${previous} 线程降到 ${next} 线程，请重试`
        : `线程崩溃：${event.message || '未知错误'}`
    );
  };

  worker.onmessageerror = () => {
    if (!mining.value) {
      return;
    }

    const { previous, next } = lowerThreadCountAfterCrash();
    resetPowPanel();
    notifyError(
      next < previous
        ? `线程消息异常，已自动从 ${previous} 线程降到 ${next} 线程，请重试`
        : '线程消息异常，请重试'
    );
  };
}

function notifySuccess(message: string) {
  toast.success(message);
}

function notifyError(message: string) {
  toast.error(message);
}

function lowerThreadCountAfterCrash() {
  const previous = miningThreadCount.value;
  const next = Math.max(1, Math.floor(previous / 2));

  if (next < previous) {
    miningThreadCount.value = next;
    persistSetting('pow-mining-threads', next);
  }

  return { previous, next };
}

function handleThreadSliderChange() {
  if (miningThreadCount.value > 8 && !highThreadWarningShown) {
    notifyError('超过 8 线程可能导致页面或设备出现卡顿');
    highThreadWarningShown = true;
  }
}

function threadScaleStyle(value: number, index: number, total: number) {
  const left = ((value - 1) / 15) * 100;

  if (index === 0) {
    return {
      left: '0%',
      transform: 'translateX(0)'
    };
  }

  if (index === total - 1) {
    return {
      left: '100%',
      transform: 'translateX(-100%)'
    };
  }

  return {
    left: `${left}%`,
    transform: 'translateX(-50%)'
  };
}

function connectRealtime() {
  if (socket) {
    socket.close();
  }

  connectionStatus.value = 'reconnecting';
  socket = new WebSocket(createGameStreamUrl());
  socket.onopen = () => {
    connectionStatus.value = 'connected';
  };
  socket.onmessage = (event) => {
    socketMessageQueue = socketMessageQueue.then(async () => {
      if (!currentUser.value) return;

      try {
        const payload = JSON.parse(event.data as string) as RealtimeRoundStateMessage;
        if (payload.state?.version && payload.state.version === state.value?.state.version) {
          return;
        }

        markFreshItems(payload);

        if (state.value && payload.state) {
          const shouldAnimateRemote = Boolean(
            payload.transition?.actionType === 'swap' &&
            payload.transition.actorUserId !== currentUser.value?.id &&
            payload.state.version > (state.value.state.version ?? 0)
          );

          if (shouldAnimateRemote) {
            await maybeAnimateRemoteTransition(payload);
          }

          state.value = {
            ...state.value,
            state: payload.state,
            leaderboard: payload.leaderboard ?? state.value.leaderboard,
            recentOperations: payload.recentOperations ?? state.value.recentOperations,
            roundStatus: payload.roundStatus ?? state.value.roundStatus
          };
        } else {
          await refreshAll(true);
        }

        if (payload.leaderboard) {
          leaderboard.value = payload.leaderboard;
        }
      } catch (error) {
        notifyError(errorMessageOf(error, '实时同步失败'));
      }
    });
  };

  socket.onclose = () => {
    if (!currentUser.value) return;
    connectionStatus.value = 'reconnecting';
    minerMessage.value = '实时连接断开，正在尝试重连';
    if (reconnectTimer.value !== null) {
      window.clearTimeout(reconnectTimer.value);
    }
    reconnectTimer.value = window.setTimeout(() => {
      connectRealtime();
    }, 1500);
  };
}

onMounted(async () => {
  countdownTimer = window.setInterval(() => {
    nowMs.value = Date.now();
  }, 1000);

  publicMeta.value = await fetchPublicMeta();

  miningPresetKey.value = restoreStringSetting('pow-mining-preset', 'balanced');
  miningThreadCount.value = Math.max(1, Math.min(16, restoreNumberSetting('pow-mining-threads', 2)));

  const params = new URLSearchParams(window.location.search);
  const authError = params.get('authError');
  if (authError) {
    notifyError(authError);
    const clean = new URL(window.location.href);
    clean.searchParams.delete('authError');
    window.history.replaceState({}, '', clean);
  }

  await bootstrap();
});

onBeforeUnmount(() => {
  stopMiningWorkers();
  socket?.close();
  connectionStatus.value = 'disconnected';
  if (countdownTimer !== null) {
    window.clearInterval(countdownTimer);
  }
  if (reconnectTimer.value !== null) {
    window.clearTimeout(reconnectTimer.value);
  }
  clearFreshHighlights();
  clearSwapAnimation();
});

watch(nowMs, () => {
  if (powInfo.value && new Date(powInfo.value.expiresAt).getTime() <= nowMs.value) {
    resetPowPanel();
  }
});

const pair = computed(() => ({
  left: state.value?.userState.freePairLeft ?? -1,
  right: state.value?.userState.freePairRight ?? -1
}));

const pairReady = computed(() => pair.value.left >= 0 && pair.value.right >= 0);

const cooldownActive = computed(() => {
  const cooldownUntil = state.value?.userState.cooldownUntil;
  return Boolean(cooldownUntil && new Date(cooldownUntil).getTime() > nowMs.value);
});

const cooldownText = computed(() => {
  if (!state.value?.userState.cooldownUntil) return '可操作';
  const diff = new Date(state.value.userState.cooldownUntil).getTime() - nowMs.value;
  return diff > 0 ? `${Math.ceil(diff / 1000)}s` : '可操作';
});

const nextPowDifficulty = computed(() => {
  const count = state.value?.userState.powUsageCount ?? 0;
  return computeDisplayedDifficulty(count);
});

const resetPowDifficultyCost = computed(() => Math.max(0, (nextPowDifficulty.value - 1) * 2));

const canResetPowDifficulty = computed(() => Boolean(currentUser.value && nextPowDifficulty.value > 1 && currentUser.value.rewardPoints >= resetPowDifficultyCost.value));

const resetPowDifficultyLabel = computed(() => {
  if (nextPowDifficulty.value <= 1) return '难度已是 1';
  return `${resetPowDifficultyCost.value} 积分重置难度`;
});

const resetPowDifficultyHint = computed(() => {
  if (!currentUser.value) return '';
  if (nextPowDifficulty.value <= 1) return '当前难度已经是 1，不能继续重置。';
  return currentUser.value.rewardPoints >= resetPowDifficultyCost.value
    ? `当前积分 ${currentUser.value.rewardPoints}，足够重置到难度 1。`
    : `当前积分 ${currentUser.value.rewardPoints}，还需要 ${resetPowDifficultyCost.value - currentUser.value.rewardPoints} 积分。`;
});

watch(cooldownActive, (active) => {
  if (!active && powInfo.value) {
    resetPowPanel();
  }
});

const connectionStatusLabel = computed(() => {
  if (connectionStatus.value === 'connected') return '已连接';
  if (connectionStatus.value === 'reconnecting') return '重连中';
  return '断开';
});

const nextRoundCountdown = computed(() => {
  const nextRoundAt = state.value?.roundStatus.nextRoundAt;
  if (!nextRoundAt) return '-';
  const diff = new Date(nextRoundAt).getTime() - nowMs.value;
  if (diff <= 0) return '即将刷新';
  const minutes = Math.floor(diff / 60000);
  const seconds = Math.floor((diff % 60000) / 1000);
  return `${minutes}m ${seconds}s`;
});

const powRemainingText = computed(() => {
  if (!powInfo.value) return '0s';
  const diff = new Date(powInfo.value.expiresAt).getTime() - nowMs.value;
  return diff > 0 ? `${Math.ceil(diff / 1000)}s` : '0s';
});

const activeMonitoring = computed(() => {
  const entries = Object.entries(miningMonitor.value);
  const totalAttempts = entries.reduce((sum, entry) => sum + Number(entry[1]), 0);
  const lastWorker = entries.length ? `#${entries[entries.length - 1][0]}` : '-';

  return {
    threadCount: entries.length || (mining.value ? miningThreadCount.value : 0),
    totalAttempts,
    lastWorker
  };
});

const actionDisabled = computed(() => !state.value || !pairReady.value || loading.value || mining.value || cooldownActive.value);

const predictedSwapDelta = computed(() => {
  if (!state.value || !pairReady.value) return 0;
  const next = [...state.value.state.sequence];
  [next[pair.value.left], next[pair.value.right]] = [next[pair.value.right], next[pair.value.left]];
  return inversionDelta(state.value.state.sequence, next);
});

async function bootstrap() {
  loading.value = true;
  try {
    const me = await fetchMe();
    currentUser.value = me.user;
    if (currentUser.value) {
      await refreshAll();
      if (socket) {
        socket.close();
        socket = null;
      }
      connectRealtime();
    } else {
      connectionStatus.value = 'disconnected';
      leaderboard.value = [];
      prizes.value = [];
      redemptions.value = [];
    }
  } catch (error) {
    notifyError(errorMessageOf(error, '初始化失败'));
  } finally {
    loading.value = false;
  }
}

async function refreshAll(force = false) {
  if (refreshInFlight && !force) {
    return refreshInFlight;
  }

  const runner = (async () => {
    const nextState = await fetchState();
    state.value = nextState;
    lastAnimatedVersion = nextState.state.version;
    leaderboard.value = nextState.leaderboard;

    if (currentUser.value) {
      const [refreshedMe, nextPrizes, nextRedemptions] = await Promise.all([
        fetchMe(),
        fetchPrizes(),
        fetchRedemptions()
      ]);
      currentUser.value = refreshedMe.user;
      prizes.value = nextPrizes.items;
      redemptions.value = nextRedemptions.items;
    }
  })();

  refreshInFlight = runner;

  try {
    await runner;
  } finally {
    if (refreshInFlight === runner) {
      refreshInFlight = null;
    }
  }
}

function login() {
  loading.value = true;
  beginOAuthLogin();
}

async function handleLogout() {
  loading.value = true;
  try {
    await logout();
    currentUser.value = null;
    state.value = null;
    socket?.close();
    socket = null;
    connectionStatus.value = 'disconnected';
    resetPowPanel();
    leaderboard.value = [];
    prizes.value = [];
    redemptions.value = [];
    notifySuccess('已退出登录');
  } catch (error) {
    notifyError(errorMessageOf(error, '退出失败'));
  } finally {
    loading.value = false;
  }
}

async function act(action: 'swap' | 'skip') {
  if (!state.value || !pairReady.value) return;

  loading.value = true;
  try {
    const beforeSequence = [...state.value.state.sequence];
    if (action === 'swap') {
      localSwapLock = true;
      await playSwapAnimation(pair.value.left, pair.value.right, beforeSequence, 'local');
    }

    const result = await submitAction({
      expectedVersion: state.value.state.version,
      action,
      left: pair.value.left,
      right: pair.value.right
    });
    lastAnimatedVersion = result.version;
    const pointsMessage = result.pointsAwarded > 0
      ? `，获得 ${result.pointsAwarded} 积分`
      : result.pointsAwarded < 0
        ? `，扣除 ${Math.abs(result.pointsAwarded)} 积分`
        : '';
    notifySuccess(result.solved ? `恭喜，你率先完成了排序${pointsMessage}` : `操作成功，序列已更新到 v${result.version}${pointsMessage}`);
    await refreshAll();
  } catch (error) {
    notifyError(errorMessageOf(error, '提交操作失败'));
    await refreshAll();
  } finally {
    localSwapLock = false;
    loading.value = false;
  }
}

async function startMining() {
  if (!currentUser.value) return;

  mining.value = true;
  minerMessage.value = '正在向后端申请挑战...';

  try {
    const challenge = await createPowChallenge();
    powInfo.value = challenge;
    powStats.value = null;
    miningMonitor.value = {};
    const preset = miningPresets[miningPresetKey.value];
    stopMiningWorkers();

    const workerCount = Math.max(1, Math.min(16, miningThreadCount.value));
    const safeByMemory = Math.max(1, Math.floor((512 * 1024) / Math.max(1, challenge.memoryKiB)));
    const safeWorkerCount = Math.min(workerCount, safeByMemory, 8);

    if (safeWorkerCount < workerCount) {
      notifyError(`当前内存参数下线程数已自动限制到 ${safeWorkerCount}，以避免 WebAssembly 内存不足`);
      miningThreadCount.value = safeWorkerCount;
    }

    if (workerCount > 8 && !highThreadWarningShown) {
      notifyError('超过 8 线程可能导致页面或设备出现卡顿');
      highThreadWarningShown = true;
    }
    persistSetting('pow-mining-preset', miningPresetKey.value);
    persistSetting('pow-mining-threads', safeWorkerCount);
    miningWorkers = Array.from({ length: safeWorkerCount }, (_unused, index) => {
      const worker = createMiningWorker();
      bindWorker(worker);
      worker.postMessage({
        type: 'start',
        challenge,
        throttleMs: preset.throttleMs,
        progressEvery: preset.progressEvery,
        workerId: index + 1
      });
      return worker;
    });

    notifySuccess(`PoW 已开始，难度 ${challenge.difficulty}，${safeWorkerCount} 线程`);
  } catch (error) {
    resetPowPanel();
    notifyError(errorMessageOf(error, '申请 PoW 挑战失败'));
  }
}

async function handleRedeemPrize(prizeId: string) {
  try {
    const result = await redeemPrize(prizeId);
    notifySuccess(`兑换成功：${result.redemption.prizeTitle}`);
    await refreshAll(true);
  } catch (error) {
    notifyError(errorMessageOf(error, '兑换失败'));
  }
}

async function handleCreatePrize(payload: { title: string; description: string; costPoints: number; stock: number | null; active: boolean; fulfillmentMode: 'manual' | 'auto_card' }) {
  try {
    await createPrize(payload);
    notifySuccess('奖品已创建');
    await refreshAll(true);
  } catch (error) {
    notifyError(errorMessageOf(error, '创建奖品失败'));
  }
}

async function handleAddPrizeCodes(prizeId: string, codes: string[]) {
  try {
    const result = await addPrizeCardCodes(prizeId, codes);
    notifySuccess(`已导入 ${result.added} 条卡密`);
    await refreshAll(true);
  } catch (error) {
    notifyError(errorMessageOf(error, '导入卡密失败'));
  }
}

async function handleResetPowDifficulty() {
  try {
    const result = await resetPowDifficulty();
    notifySuccess(`已消耗 ${result.rewardPointsSpent} 积分，PoW 难度从 ${result.previousDifficulty} 重置为 ${result.nextDifficulty}`);
    await refreshAll(true);
  } catch (error) {
    notifyError(errorMessageOf(error, '重置 PoW 难度失败'));
  }
}

async function handleUpdatePrize(prizeId: string, payload: { title: string; description: string; costPoints: number; stock: number | null; active: boolean; fulfillmentMode: 'manual' | 'auto_card' }) {
  try {
    await updatePrize(prizeId, payload);
    notifySuccess('奖品已更新');
    await refreshAll(true);
  } catch (error) {
    notifyError(errorMessageOf(error, '更新奖品失败'));
  }
}
</script>
