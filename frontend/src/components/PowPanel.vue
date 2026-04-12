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
    </div>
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
import type { PowChallenge, PowMonitoringSnapshot, PowStats } from '../types/game';

defineProps<{
  challenge: PowChallenge | null;
  stats: PowStats | null;
  message: string;
  monitoring: PowMonitoringSnapshot;
  remainingText: string;
  mining: boolean;
}>();

defineEmits<{
  (event: 'stop'): void;
  (event: 'retry'): void;
}>();
</script>
