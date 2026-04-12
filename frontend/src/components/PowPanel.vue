<template>
  <section class="panel pow-panel" v-if="challenge">
    <div class="panel-heading compact">
      <div>
        <p class="panel-kicker">Proof of Work</p>
        <h2>PoW 状态</h2>
      </div>
      <span class="panel-pill">剩余 {{ remainingText }}</span>
    </div>
    <div class="pow-grid">
      <div class="pow-card">
        <span class="pow-label">目标难度</span>
        <strong>难度 {{ challenge.difficulty }}</strong>
      </div>
      <div class="pow-card">
        <span class="pow-label">Argon2id</span>
        <strong>{{ challenge.memoryKiB }} KiB / t={{ challenge.timeCost }}</strong>
      </div>
      <div class="pow-card" v-if="stats">
        <span class="pow-label">本次统计</span>
        <strong>{{ stats.attempts }} 次 / {{ stats.durationSeconds }}s</strong>
      </div>
    </div>
    <p class="help pow-message">{{ message }}</p>
    <div class="pow-actions">
      <button v-if="mining" class="ghost" @click="$emit('stop')">停止 PoW</button>
      <button v-else class="ghost" @click="$emit('retry')">重新开始</button>
      <button class="ghost" :disabled="!canResetDifficulty" @click="$emit('reset-difficulty')">{{ resetLabel }}</button>
    </div>
    <p class="help">{{ resetHint }}</p>
    <div class="monitor-grid">
      <div class="monitor-card">
        <span class="pow-label">线程</span>
        <strong>{{ monitoring.threadCount }}</strong>
      </div>
      <div class="monitor-card">
        <span class="pow-label">总尝试</span>
        <strong>{{ monitoring.totalAttempts }}</strong>
      </div>
      <div class="monitor-card">
        <span class="pow-label">最近命中线程</span>
        <strong>{{ monitoring.lastWorker }}</strong>
      </div>
    </div>
    <p class="help">难度表示哈希结果需要满足的十六进制前导零数量。</p>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { PowChallenge, PowMonitoringSnapshot, PowStats } from '../types/game';

const props = defineProps<{
  challenge: PowChallenge | null;
  stats: PowStats | null;
  message: string;
  monitoring: PowMonitoringSnapshot;
  remainingText: string;
  mining: boolean;
  rewardPoints: number;
}>();

defineEmits<{
  (event: 'stop'): void;
  (event: 'retry'): void;
  (event: 'reset-difficulty'): void;
}>();

const resetCost = computed(() => {
  if (!props.challenge) return 0;
  return Math.max(0, (props.challenge.difficulty - 1) * 2);
});

const canResetDifficulty = computed(() => {
  return Boolean(props.challenge && props.challenge.difficulty > 1 && props.rewardPoints >= resetCost.value);
});

const resetLabel = computed(() => {
  if (!props.challenge) return '重置难度';
  if (props.challenge.difficulty <= 1) return '难度已是 1';
  return `${resetCost.value} 积分重置难度`;
});

const resetHint = computed(() => {
  if (!props.challenge) return '';
  if (props.challenge.difficulty <= 1) return '当前难度已经是 1，不能继续重置。';
  return props.rewardPoints >= resetCost.value
    ? `当前积分 ${props.rewardPoints}，足够重置到难度 1。`
    : `当前积分 ${props.rewardPoints}，还需要 ${resetCost.value - props.rewardPoints} 积分。`;
});
</script>
