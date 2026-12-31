<script setup lang="ts">
import MobileAction from '@mobile-core/components/MobileAction.vue'
import FishingEmptyState from '../../layout/FishingEmptyState/index.vue'
import { useAuthStore } from '@/stores/auth'

defineOptions({ options: { virtualHost: true, styleIsolation: 'apply-shared' }, name: 'ReviewLogin' })
const auth = useAuthStore()
</script>

<template>
  <FishingEmptyState icon="shield" title="仅审核员可访问" description="请登录已获授权的账号。" show-actions>
    <MobileAction class="primary" @click="auth.requireLogin()">登录</MobileAction>
  </FishingEmptyState>
</template>
