<template>
  <span class="delta-text" :class="badgeClass">{{ prefix }}{{ valueLabel }}</span>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { formatSignedDelta } from '../lib/sequence-metrics';

const props = defineProps<{
  value: number;
}>();

const badgeClass = computed(() => {
  if (props.value < 0) return 'delta-good';
  if (props.value > 0) return 'delta-bad';
  return 'delta-neutral';
});

const prefix = computed(() => '逆序对 ');
const valueLabel = computed(() => formatSignedDelta(props.value));
</script>
