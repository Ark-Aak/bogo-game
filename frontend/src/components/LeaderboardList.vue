<template>
  <div>
    <transition-group name="list-fade" tag="div" class="leaderboard-list" v-if="items.length">
      <article
        v-for="item in items"
        :key="item.userId"
        class="leaderboard-item"
        :class="{ mine: currentUserId === item.userId, fresh: freshIds.includes(item.userId) }"
      >
        <div class="leaderboard-rank">#{{ item.rank }}</div>
        <div class="leaderboard-body">
          <div class="leaderboard-main">
            <strong>{{ item.displayName }}</strong>
            <span>@{{ item.username }}</span>
          </div>
          <div class="leaderboard-meta">
            <span>{{ item.rewardPoints }} 积分</span>
            <span>{{ item.winCount }} 胜</span>
          </div>
        </div>
      </article>
    </transition-group>
    <p v-else class="help">还没有玩家上榜，等第一局胜者出现。</p>
  </div>
</template>

<script setup lang="ts">
import type { LeaderboardEntry } from '../types/game';

withDefaults(defineProps<{
  items: LeaderboardEntry[];
  currentUserId?: string;
  freshIds?: string[];
}>(), {
  freshIds: () => []
});
</script>
