<script setup>
import { ref, watch } from 'vue';

const props = defineProps({
  modelValue: { type: null, default: undefined },
  label: { type: String, default: '' },
  type: { type: String, default: 'text' },
  options: { type: Array, default: () => [] },
  min: { type: Number, default: undefined },
  max: { type: Number, default: undefined },
  step: { type: Number, default: undefined },
  placeholder: { type: String, default: '' },
  rows: { type: Number, default: 3 },
  path: { type: String, default: '' },
  /** 显示在右侧的单位，如 px / ms */
  suffix: { type: String, default: '' },
});
const emit = defineEmits(['update:modelValue']);

const arrText = ref('');
watch(
  () => props.modelValue,
  (v) => {
    if (props.type !== 'array') return;
    arrText.value = Array.isArray(v) ? v.join('\n') : '';
  },
  { immediate: true },
);

function onArrayInput(val) {
  arrText.value = val;
  emit(
    'update:modelValue',
    String(val)
      .split(/[\n,，]/)
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

function onNumber(v) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return;
  emit('update:modelValue', Number(v));
}

function onPercent(v) {
  emit('update:modelValue', `${v >= 0 ? '+' : ''}${v}%`);
}

function percentNum(v) {
  const n = parseInt(String(v ?? '0').replace('%', ''), 10);
  return Number.isFinite(n) ? n : 0;
}
</script>

<template>
  <div class="field" :class="'type-' + type" :data-path="path">
    <label class="field-label">
      <slot name="label">{{ label }}</slot>
    </label>

    <el-select
      v-if="type === 'select'"
      :model-value="modelValue"
      class="w-full"
      :teleported="true"
      @update:model-value="emit('update:modelValue', $event)"
    >
      <el-option v-for="o in options" :key="String(o.value)" :label="o.label" :value="o.value" />
    </el-select>

    <el-switch
      v-else-if="type === 'switch'"
      :model-value="modelValue"
      @update:model-value="emit('update:modelValue', $event)"
    />

    <el-input-number
      v-else-if="type === 'number'"
      :model-value="modelValue"
      :min="min"
      :max="max"
      :step="step"
      class="w-full num-input"
      controls-position="right"
      @update:model-value="onNumber"
    />

    <div v-else-if="type === 'slider'" class="slider-row">
      <el-slider
        :model-value="modelValue"
        :min="min"
        :max="max"
        :step="step"
        class="flex-1"
        @update:model-value="onNumber"
      />
      <span class="slider-value">{{ modelValue }}<template v-if="suffix"> {{ suffix }}</template></span>
    </div>

    <div v-else-if="type === 'percent'" class="slider-row">
      <el-slider
        :model-value="percentNum(modelValue)"
        :min="min"
        :max="max"
        :step="step"
        class="flex-1"
        @update:model-value="onPercent"
      />
      <span class="slider-value">{{ percentNum(modelValue) >= 0 ? '+' : '' }}{{ percentNum(modelValue) }}%</span>
    </div>

    <el-color-picker
      v-else-if="type === 'color'"
      :model-value="modelValue"
      show-alpha
      @update:model-value="emit('update:modelValue', $event || modelValue)"
    />

    <el-input
      v-else-if="type === 'textarea'"
      :model-value="modelValue"
      type="textarea"
      :rows="rows"
      :placeholder="placeholder"
      resize="vertical"
      @update:model-value="emit('update:modelValue', $event)"
    />

    <el-input
      v-else-if="type === 'array'"
      :model-value="arrText"
      type="textarea"
      :rows="rows"
      :placeholder="placeholder"
      resize="vertical"
      @update:model-value="onArrayInput"
    />

    <el-input
      v-else
      :model-value="modelValue"
      :placeholder="placeholder"
      clearable
      @update:model-value="emit('update:modelValue', $event)"
    />
  </div>
</template>
