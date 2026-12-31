<script setup lang="ts">
defineOptions({ options: { styleIsolation: 'apply-shared' }, name: 'ProfileAvatarEditor' })
import MobileAvatarEditor from '@mobile-core/components/MobileAvatarEditor.vue'
import FishMark from '../../layout/FishMark/index.vue'
import { useAuthStore } from '@/stores/auth'
import { uploadPhoto, resolvePhotos, photoUploadRecoveryWithLogin } from '@/api/content/media'
import { errorText } from '@/utils/shared/rules'
import type { Media } from '@/utils/shared/models'
import type { UploadOptions } from '@mobile-core/upload-progress'
import { normalizeHeifImage } from '@/utils/platform/media/heif-image'
import { useAppearanceStore } from '@/stores/appearance'

defineProps<{ nickname?: string; disabled?: boolean }>()
const avatar = defineModel<Media | null>({ default: null })
const emit = defineEmits<{ busy: [value: boolean] }>()
const auth = useAuthStore()
const appearance = useAppearanceStore()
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
  <view class="profile-avatar-field" :style="{ '--mobile-avatar-background': appearance.palette.paper }">
    <MobileAvatarEditor v-model="avatar" :name="nickname" :scope="auth.context" :disabled="disabled"
      :upload="upload" :normalize-unsupported-image="normalizeHeifImage" :error-text="message" :recovery="photoUploadRecoveryWithLogin" @busy="emit('busy', $event)"
      @login="uni.navigateTo({ url: '/pages/login/index' })">
      <text v-if="nickname?.trim()" class="profile-avatar-initial">{{ Array.from(nickname.trim())[0] }}</text>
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
}
/* #ifdef APP-HARMONY */
.profile-avatar-initial {
  color: var(--lake);
  font-size: var(--mobile-type-heading, 15px);
  font-weight: 650;
  line-height: 1.4;
}
/* #endif */
</style>
