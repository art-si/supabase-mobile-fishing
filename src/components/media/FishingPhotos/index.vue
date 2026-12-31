<script setup lang="ts">
import { ref, watch } from 'vue'
import { clearVideoPosterScope } from '@mobile-core/video-poster'
import MobileMediaGallery from '@mobile-core/components/MobileMediaGallery.vue'
import { resolvePhotos } from '@/api/content/media'
import { useAuthStore } from '@/stores/auth'
import type { Media } from '@/utils/shared/models'
defineOptions({ options: { styleIsolation: 'apply-shared' }, name: 'FishingPhotos' })
const props = defineProps<{ media: Media[]; label: string; full?: boolean; compact?: boolean; inactive?: boolean; pending?: boolean }>()
defineEmits<{ ready: [value: boolean] }>()
const auth = useAuthStore(), busy = ref(false)
watch(() => auth.context, (_scope, previous) => clearVideoPosterScope(previous), { flush: 'sync' })
async function refreshImageUrls(ids: readonly string[], force = false) {
  const scope = auth.context
  const images = ids.map(id => props.media.find(item => item.id === id && item.kind !== 'video'))
    .filter((asset): asset is Media => Boolean(asset))
  if (images.length !== ids.length) return undefined
  const threshold = Date.now() + 15000
  const expiring = new Map<string, Media>(images.filter(asset => asset.urlExpiresAt != null && (force || asset.urlExpiresAt <= threshold))
    .map(asset => [asset.id, { ...asset, url: undefined }]))
  if (expiring.size) await resolvePhotos([{ media: [...expiring.values()] }])
  if (scope !== auth.context || images.some(asset =>
    !props.media.some(item => item.id === asset.id && item.path === asset.path && item.kind !== 'video'))) return undefined
  const urls = images.map(asset => expiring.has(asset.id) ? expiring.get(asset.id)?.url : asset.url)
  return urls.every((url): url is string => Boolean(url)) ? urls : undefined
}
async function refreshVideoSrc(id: string) {
  const scope = auth.context
  const asset = props.media.find(item => item.id === id && item.kind === 'video')
  if (!asset) return undefined
  // Refresh the open player without replacing the gallery item and closing the preview.
  const fresh: Media = { ...asset, url: undefined }
  await resolvePhotos([{ media: [fresh] }])
  if (scope !== auth.context || !props.media.some(item => item.id === id && item.path === fresh.path && item.kind === 'video')) return undefined
  return fresh.url
}
async function retry() {
  busy.value = true
  try { await resolvePhotos([{ media: props.media }]) }
  finally { busy.value = false }
}
</script>
<template>
  <MobileMediaGallery :key="auth.context" :scope="auth.context" :media="media" :label="label" :full="full"
    :compact="compact" :collapse-unavailable="compact" :pending="pending" :busy="busy" :inactive="inactive"
    :refresh-image-urls="refreshImageUrls" :refresh-video-src="refreshVideoSrc"
    @retry="retry" @ready="$emit('ready',$event)" />
</template>
