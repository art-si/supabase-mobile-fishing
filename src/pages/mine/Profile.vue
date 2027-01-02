<script setup lang="ts">
import { reactive, ref, watch, computed, onBeforeUnmount, getCurrentInstance } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import FishingShell from '@/components/layout/FishingShell/index.vue'
import FishingEmptyState from '@/components/layout/FishingEmptyState/index.vue'
import MobileField from '@mobile-core/components/MobileField.vue'
// #ifdef APP-ANDROID || APP-HARMONY
import MobileGlassCardLight from '@mobile-core/components/MobileGlassCardLight.vue'
// #endif
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileMultiChoice from '@mobile-core/components/MobileMultiChoice.vue'
import FishingCityPicker from '@/components/location/FishingCityPicker/index.vue'
import ProfileAvatarEditor from '@/components/account/ProfileAvatarEditor/index.vue'
import MobileConfirmDialog from '@mobile-core/components/MobileConfirmDialog.vue'
import { revealField, useInvalidFieldFocus } from '@mobile-core/form-focus'
import { useFormLeave } from '@mobile-core/form-leave'
import { fishingMethodOptions } from '@/api/content/dictionaries'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
import { useAuthStore } from '@/stores/auth'
import { useMutation } from '@/composables/requests/useMutation'
import { read, write } from '@/api/content/repository'
import { returnToHomeTab } from '@/utils/navigation/primary-navigation'
import type { PersonDetail, Media } from '@/utils/shared/models'
import { errorText } from '@/utils/shared/rules'
import { useFishingFieldStyle } from '@/composables/useFishingFieldStyle'
const fieldStyle = useFishingFieldStyle()
const auth = useAuthStore(),
  form = reactive({ nickname: '', city: '', bio: '', method: '' }),
  baseline = ref(''),
  ready = ref(false),
  loading = ref(false),
  { busy, error, run } = useMutation()
const avatar = ref<Media | null>(null), avatarBusy = ref(false)
const nicknameError = ref(''), nativeScope = getCurrentInstance()?.proxy
watch(()=>form.nickname,()=>{if(form.nickname.trim())nicknameError.value=''})
let version = 0
let draftOwner = auth.userId
const signature = () => JSON.stringify({ nickname: form.nickname, city: form.city, bio: form.bio, method: form.method, avatar: avatar.value?.id || null })
const dirty = computed(() => ready.value && signature() !== baseline.value)
const { leaveOpen: discard, confirmBack, settleLeave: finishBack } = useFormLeave(
  () => dirty.value,
  () => busy.value || avatarBusy.value
)
const { requestedFocus, focusInvalid } = useInvalidFieldFocus(
  () => auth.signedIn && ready.value && !!nicknameError.value && !discard.value && !busy.value
)
async function reload() {
  const current = ++version
  if (!auth.signedIn) return
  loading.value = true
  error.value = ''
  try {
    const result = await read<PersonDetail>('profile', { id: auth.userId })
    if (current !== version || dirty.value || avatarBusy.value) return
    Object.assign(form, result.profile)
    avatar.value = result.profile.avatar || null
    baseline.value = signature()
    ready.value = true
  } catch (e) {
    if (current === version) error.value = errorText(e)
  } finally {
    if (current === version) loading.value = false
  }
}
onShow(() => { if (auth.signedIn && !avatarBusy.value && (!ready.value || !dirty.value)) void reload() })
watch(
  () => auth.context,
  () => {
    version++
    loading.value = false
    avatarBusy.value = false
    // Expiry and reauthentication must not erase this owner's unfinished edits.
    if (!auth.userId || auth.userId === draftOwner) {
      if (auth.signedIn && !ready.value) void reload()
      return
    }
    draftOwner = auth.userId
    finishBack(false)
    Object.assign(form, { nickname: '', city: '', bio: '', method: '' })
    avatar.value = null; avatarBusy.value = false
    ready.value = false
    nicknameError.value = ''
    loading.value = false
    void reload()
  },
  { flush: 'sync' }
)
onBeforeUnmount(() => { version++ })
async function save() {
  if (!auth.requireLogin() || !ready.value || avatarBusy.value) return
  if (!form.nickname.trim()) {
    nicknameError.value = '请填写昵称'
    // #ifdef MP-WEIXIN || APP-HARMONY
    await revealField('nickname', { nativeScope })
    // #endif
    await focusInvalid('nickname')
    return
  }
  let saved = false
  await run(async () => {
    const scope = auth.context
    await write('update_profile', {
      nickname: form.nickname.trim(),
      city: form.city,
      bio: form.bio,
      method: form.method,
      avatar_id: avatar.value?.id ?? null
    })
    if (scope !== auth.context) return
    baseline.value = signature()
    saved = true
  })
  if (saved) returnToHomeTab('mine')
}
</script>
<template>
  <FishingShell title="编辑资料" back :confirm-back="confirmBack">
    <view v-if="!auth.signedIn" class="fishing-content stack">
      <FishingEmptyState icon="user" show-actions
        :title="dirty ? '登录原账号继续编辑' : '登录后编辑资料'"
        :description="dirty ? '未保存的修改仍保留在本页。' : '设置头像、昵称和简介，选择在个人主页展示的资料。'">
        <MobileAction class="primary" @click="auth.requireLogin()">登录</MobileAction>
      </FishingEmptyState>
    </view>
    <view v-else class="fishing-content stack">
      <MobileSkeleton v-if="loading && !ready" label="正在读取资料…" />
      <template v-if="ready">
        <ProfileAvatarEditor :key="auth.context" v-model="avatar" :nickname="form.nickname" :disabled="busy" @busy="avatarBusy = $event" />
        <view class="panel stack mobile-stack-item profile-fields" :style="fieldStyle" :key="'fields-' + auth.context">
          <!-- #ifdef APP-ANDROID || APP-HARMONY -->
          <MobileGlassCardLight concentration="focused-corner" />
          <!-- #endif -->
          <MobileField
          v-model="form.nickname"
          field="nickname"
          label="昵称"
          placeholder="请输入昵称"
          :error="nicknameError"
          :focus="requestedFocus === 'nickname'"
          :disabled="busy"
          :maxlength="30"
          native-form-layout
          required /><MobileField
          field="profile-city"
          label="常驻城市"
        ><FishingCityPicker v-model="form.city" field="profile-city" label="选择常驻城市" placeholder="选择城市（可选）" clearable :disabled="busy" /></MobileField><MobileMultiChoice
          v-model="form.method"
          field="method"
          label="喜欢的钓法"
          :options="fishingMethodOptions"
          :max-selected="6"
          :maxlength="40"
          placeholder="选择钓法（可多选）"
          :disabled="busy" /><MobileField
          v-model="form.bio"
          no-bottom-space
          field="bio"
          label="一句话介绍自己"
          placeholder="聊聊你的钓鱼经历（选填）"
          :disabled="busy"
          multiline
          :maxlength="200"
          native-form-layout
          show-count />
        </view>
        <text class="muted mobile-stack-item">以上资料会在个人主页展示，手机号不会公开。</text>
      </template>
      <text v-if="error" class="error" :class="{ 'mobile-stack-item': ready }" role="alert">{{ error }}</text
      ><MobileAction v-if="!ready && !loading" class="secondary" :class="{ 'mobile-stack-item': !!error }" @click="reload"
        >重新读取资料</MobileAction
      >
      <MobileAction class="primary mobile-stack-item" :disabled="busy || avatarBusy || !ready" @click="save">{{
        busy ? '正在保存…' : '保存资料'
      }}</MobileAction>
    </view>
    <MobileConfirmDialog v-model="discard" title="放弃这次修改？" message="头像和资料的修改还没有保存。" confirm-text="放弃修改" cancel-text="继续编辑" @confirm="finishBack(true)" @cancel="finishBack(false)" />
  </FishingShell>
</template>

<style scoped>
/* #ifdef APP-ANDROID || APP-HARMONY */
.profile-fields {
  position: relative;
  /* The shared light owns this corner; do not stack the default diagonal wash. */
  background-image: none;
}
/* #endif */
</style>
