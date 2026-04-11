<template>
  <div>
    <transition-group name="list-fade" tag="div" class="log-list" v-if="items.length">
      <article v-for="item in items" :key="item.id" class="log-item" :class="{ fresh: freshIds.includes(item.id), system: item.actionType === 'refresh' || item.actionType === 'win' }">
        <div class="log-main">
          <strong>
            {{
              item.actionType === 'refresh'
                ? `序列 #${item.roundNumber}`
                : item.actionType === 'win'
                  ? '系统'
                  : item.displayName
            }}
          </strong>
          <span>
            {{
              item.actionType === 'refresh'
                ? `序列 #${item.roundNumber} 已刷新`
                : item.actionType === 'win'
                  ? `${item.displayName} 赢得 #${item.roundNumber}`
                  : `${item.actionType === 'swap' ? '交换' : '跳过'} #${item.indexA} 和 #${item.indexB}`
            }}
          </span>
        </div>
        <div class="log-meta">
          <DeltaBadge v-if="item.actionType === 'swap' || item.actionType === 'skip'" :value="item.inversionDelta" />
          <span v-if="item.actionType === 'swap' || item.actionType === 'skip'">v{{ item.expectedVersion }} -> v{{ item.resultingVersion }}</span>
          <span class="log-time">{{ formatTime(item.createdAt) }}</span>
        </div>
      </article>
    </transition-group>
    <p v-else class="help">全服还没有新动作，等第一位玩家出手。</p>
  </div>
</template>

<script setup lang="ts">
import DeltaBadge from './DeltaBadge.vue';
import type { RecentOperation } from '../types/game';

withDefaults(defineProps<{
  items: RecentOperation[];
  freshIds?: string[];
}>(), {
  freshIds: () => []
});

function formatTime(value: string) {
  return new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  }).format(new Date(value));
}
</script>
