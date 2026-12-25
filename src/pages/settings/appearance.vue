<script setup lang="ts">
import FishingShell from '@/components/FishingShell.vue'
import FishingThemePicker from '@/components/FishingThemePicker.vue'
</script>

<template>
  <FishingShell title="外观设置" back scroll-body-id="fishing-appearance-body">
    <view class="fishing-content" role="main">
      <FishingThemePicker />
    </view>
  </FishingShell>
</template>
