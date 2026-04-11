<template>
  <div class="app-select" ref="rootRef">
    <button
      type="button"
      class="app-select-trigger"
      :class="{ open: open, disabled: disabled }"
      :disabled="disabled"
      @click="toggle"
    >
      <span class="app-select-value">{{ currentOption?.label ?? placeholder }}</span>
      <span class="app-select-caret"></span>
    </button>

    <transition name="select-pop">
      <div v-if="open" class="app-select-menu">
        <button
          v-for="option in options"
          :key="String(option.value)"
          type="button"
          class="app-select-option"
          :class="{ selected: option.value === modelValue }"
          @click="pick(option.value)"
        >
          <span>{{ option.label }}</span>
          <span v-if="option.value === modelValue" class="app-select-check">✓</span>
        </button>
      </div>
    </transition>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

type SelectValue = string | number;

const props = withDefaults(defineProps<{
  modelValue: SelectValue;
  options: Array<{ label: string; value: SelectValue }>;
  placeholder?: string;
  disabled?: boolean;
}>(), {
  placeholder: '请选择',
  disabled: false
});

const emit = defineEmits<{
  (event: 'update:modelValue', value: SelectValue): void;
}>();

const open = ref(false);
const rootRef = ref<HTMLElement | null>(null);

const currentOption = computed(() => props.options.find((option) => option.value === props.modelValue));

function close() {
  open.value = false;
}

function toggle() {
  if (props.disabled) return;
  open.value = !open.value;
}

function pick(value: SelectValue) {
  emit('update:modelValue', value);
  close();
}

function handlePointer(event: MouseEvent) {
  if (!rootRef.value) return;
  if (event.target instanceof Node && !rootRef.value.contains(event.target)) {
    close();
  }
}

function handleEscape(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    close();
  }
}

onMounted(() => {
  window.addEventListener('mousedown', handlePointer);
  window.addEventListener('keydown', handleEscape);
});

onBeforeUnmount(() => {
  window.removeEventListener('mousedown', handlePointer);
  window.removeEventListener('keydown', handleEscape);
});
</script>
