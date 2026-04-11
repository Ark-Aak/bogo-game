<template>
  <header class="hero hero-nav">
    <div>
      <p class="eyebrow">Community Puzzle</p>
      <h1>猴子排序</h1>
      <p class="subtitle">
        全服协作整理同一组乱序数字，抢先完成排序赢取奖励。
      </p>
    </div>
    <nav class="hero-links" v-if="currentUser">
      <button class="ghost" :class="{ active: page === 'game' }" @click="$emit('navigate', 'game')">游戏</button>
      <button class="ghost" :class="{ active: page === 'shop' }" @click="$emit('navigate', 'shop')">商城</button>
      <button class="ghost" :class="{ active: page === 'admin' }" @click="$emit('navigate', 'admin')" v-if="isAdmin">管理</button>
    </nav>
  </header>
</template>

<script setup lang="ts">
defineProps<{
  page: 'game' | 'shop' | 'admin';
  currentUser: boolean;
  isAdmin: boolean;
}>();

defineEmits<{
  (event: 'navigate', page: 'game' | 'shop' | 'admin'): void;
}>();
</script>
