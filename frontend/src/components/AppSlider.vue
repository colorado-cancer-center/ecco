<script setup lang="ts">
import { SliderRange, SliderRoot, SliderThumb, SliderTrack } from "radix-vue";

type Props = {
  min?: number;
  max?: number;
  step?: number;
};

const { min = 0, max = 1, step = 0.05 } = defineProps<Props>();

type Slots = {
  /** label */
  default: () => unknown;
};

defineSlots<Slots>();

const modelValue = defineModel<number>({ required: true });
</script>

<template>
  <label class="flex flex-col items-stretch gap-1">
    <slot />

    <SliderRoot
      :model-value="[modelValue]"
      :min="min"
      :max="max"
      :step="step"
      :as-child="true"
      @update:model-value="(value) => (modelValue = value?.[0] || min)"
    >
      <span
        class="relative mb-1 flex h-2 cursor-pointer items-center py-2 text-dark-gray transition hover:text-black"
      >
        <SliderTrack class="relative h-1 grow rounded-full bg-gray">
          <SliderRange class="absolute h-full rounded-full bg-current" />
        </SliderTrack>
        <SliderThumb :as-child="true">
          <div
            class="absolute size-4 rounded-full bg-current"
            :aria-label="$slots.default ? '' : ''"
          />
        </SliderThumb>
      </span>
    </SliderRoot>
  </label>
</template>
