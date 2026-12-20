<script setup lang="ts">
defineOptions({ options: { styleIsolation: 'apply-shared' } })
import MobileAvatarEditor from '@mobile-core/components/MobileAvatarEditor.vue'
import FishMark from './FishMark.vue'
import { useAuthStore } from '@/stores/auth'
import { uploadPhoto, resolvePhotos, photoUploadRecoveryWithLogin } from '@/services/media'
import { errorText } from '@/domain/rules'
import type { Media } from '@/domain/models'
import type { UploadOptions } from '@mobile-core/upload-progress'
import { normalizeHeifImage } from '@/platforms/heif-image'

defineProps<{ nickname?: string; disabled?: boolean }>()
const avatar = defineModel<Media | null>({ default: null })
const emit = defineEmits<{ busy: [value: boolean] }>()
const auth = useAuthStore()
async function upload(path: string, options: UploadOptions) {
  const asset = await uploadPhoto(path, options)
  await resolvePhotos([{ media: [asset] }])
  return asset
}
function message(error: unknown) {
  return errorText(error).replace('照片未上传，正文已保留；请重试或移除该照片', '头像未上传，请重试或重新选择')
}
</script>

<template>
  <view class="profile-avatar-field">
    <MobileAvatarEditor v-model="avatar" :name="nickname" :scope="auth.context" :disabled="disabled"
      :upload="upload" :normalize-unsupported-image="normalizeHeifImage" :error-text="message" :recovery="photoUploadRecoveryWithLogin" @busy="emit('busy', $event)"
      @login="uni.navigateTo({ url: '/pages/login/index' })">
      <text v-if="nickname?.trim()">{{ Array.from(nickname.trim())[0] }}</text>
      <FishMark v-else :size="44" />
    </MobileAvatarEditor>
    <text class="caption mobile-stack-item--tight">保存后，新头像会在个人主页和动态中显示。</text>
  </view>
</template>

<style scoped>
.profile-avatar-field {
  display: flex;
  flex-direction: column;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 8px;
  /* #endif */
  padding: var(--fishing-inset, 16px);
  border-radius: var(--fishing-card-radius, 18px);
  background-color: var(--lake-soft);
  --mobile-workspace-accent-soft: var(--paper);
  --mobile-avatar-background: var(--paper);
}
</style>
