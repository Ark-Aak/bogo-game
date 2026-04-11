<template>
  <section class="panel board-panel" :class="{ locked: Boolean(winnerDisplayName && nextRoundAt) }">
    <div class="panel-heading">
      <div>
        <p class="panel-kicker">Shared Sequence</p>
        <h2>当前序列</h2>
      </div>
      <span class="panel-pill">{{ statusLabel }}</span>
    </div>

    <div class="board-content">
      <div class="sequence-scroll">
        <div class="sequence">
          <div
            v-for="(item, index) in sequence"
            :key="`${index}-${item}`"
            class="cell"
            :class="cellClass(index)"
            :ref="(element) => registerCellRef(index, element)"
          >
            <span class="index">{{ index }}</span>
            <strong>{{ item }}</strong>
          </div>
        </div>
      </div>

      <div v-if="pairReady" class="pair-strip">
        <span class="pair-chip">下标 {{ pair.left }}</span>
        <span class="pair-chip">下标 {{ pair.right }}</span>
        <span class="pair-tip">本轮可以交换，也可以跳过；两种选择都会触发冷却。</span>
      </div>
      <div class="sequence-insights">
        <div class="insight-card">
          <span class="brief-label">剩余最少操作</span>
          <strong>{{ minimumSteps }}</strong>
        </div>
        <div class="insight-card" v-if="pairReady">
          <span class="brief-label">操作影响</span>
          <div class="choice-delta-grid">
            <div class="choice-delta-row">
              <span class="choice-label">交换</span>
              <DeltaBadge :value="predictedSwapDelta" />
            </div>
            <div class="choice-delta-row">
              <span class="choice-label">跳过</span>
              <DeltaBadge :value="0" />
            </div>
          </div>
        </div>
      </div>
      <p v-if="!pairReady" class="help">暂无可用下标，请等待冷却结束、完成 PoW，或让页面保持同步。</p>

    </div>

    <div v-if="winnerDisplayName && nextRoundAt" class="board-overlay">
      <p class="panel-kicker">Round Complete</p>
      <h3>{{ winnerDisplayName }} 已完成本轮</h3>
      <p>本轮累计操作 {{ operationCount }} 次</p>
      <p>新序列将在 {{ nextRoundCountdown }} 后刷新</p>
    </div>

    <Teleport to="body">
      <div v-if="swapAnimation" class="swap-layer">
        <div class="swap-ghost swap-ghost-a" :class="`swap-ghost-${swapAnimation.theme}`" :style="swapGhostStyle('a')">
          <span class="index">{{ swapAnimation.left }}</span>
          <strong>{{ swapAnimation.leftValue }}</strong>
        </div>
        <div class="swap-ghost swap-ghost-b" :class="`swap-ghost-${swapAnimation.theme}`" :style="swapGhostStyle('b')">
          <span class="index">{{ swapAnimation.right }}</span>
          <strong>{{ swapAnimation.rightValue }}</strong>
        </div>
      </div>
    </Teleport>

  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { ComponentPublicInstance } from 'vue';
import DeltaBadge from './DeltaBadge.vue';
import { minimumSwapSteps } from '../lib/sequence-metrics';
import type { SwapAnimationState } from '../types/game';

const props = defineProps<{
  sequence: number[];
  pair: { left: number; right: number };
  pairReady: boolean;
  cooldownActive: boolean;
  swapAnimation: SwapAnimationState | null;
  predictedSwapDelta: number;
  winnerDisplayName?: string | null;
  nextRoundAt?: string | null;
  operationCount?: number;
  nowMs?: number;
  registerCellRef: (index: number, element: Element | ComponentPublicInstance | null) => void;
}>();

const minimumSteps = computed(() => minimumSwapSteps(props.sequence));

const statusLabel = computed(() => {
  if (props.winnerDisplayName && props.nextRoundAt) return '已结束';
  if (props.cooldownActive) return '冷却中';
  if (props.pairReady) return '可操作';
  return '等待刷新';
});

const nextRoundCountdown = computed(() => {
  if (!props.nextRoundAt || !props.nowMs) return '-';
  const diff = new Date(props.nextRoundAt).getTime() - props.nowMs;
  if (diff <= 0) return '即将刷新';
  const minutes = Math.floor(diff / 60000);
  const seconds = Math.floor((diff % 60000) / 1000);
  return `${minutes}m ${seconds}s`;
});

function highlightClass(index: number) {
  if (!props.pairReady) return '';
  return index === props.pair.left || index === props.pair.right ? 'hot' : '';
}

function cellClass(index: number) {
  const classes = [highlightClass(index)];

  if (props.swapAnimation && (index === props.swapAnimation.left || index === props.swapAnimation.right)) {
    classes.push('ghost-source');
  }

  return classes;
}

function swapGhostStyle(side: 'a' | 'b') {
  if (!props.swapAnimation) return {};

  const from = side === 'a' ? props.swapAnimation.leftRect : props.swapAnimation.rightRect;
  const to = side === 'a' ? props.swapAnimation.rightRect : props.swapAnimation.leftRect;
  const dx = to.left - from.left;

  return {
    top: `${from.top}px`,
    left: `${from.left}px`,
    width: `${from.width}px`,
    height: `${from.height}px`,
    '--swap-x': `${dx}px`
  };
}
</script>
