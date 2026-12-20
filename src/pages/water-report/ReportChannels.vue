<script setup lang="ts">

import { computed, ref, watch, onBeforeUnmount } from 'vue'
import { onHide } from '@dcloudio/uni-app'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileControlRow from '@mobile-core/components/MobileControlRow.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import MobileConfirmDialog from '@mobile-core/components/MobileConfirmDialog.vue'
import MobileSkeleton from '@mobile-core/components/MobileSkeleton.vue'
import { matchingReportChannels, preferredReportChannels, type ReportChannel } from '@/domain/report-channels'
import { useAuthStore } from '@/stores/auth'
import type { WaterReport } from '@/domain/water-report'
import { rankedReportChannels, channelDistance, channelDistanceLabel, type ChannelPoint, type ChannelLocations } from '@/domain/report-channel-location'
import { locateReportChannels } from '@/platforms/report-channel-location'
import { describeReportLocation, type ReportLocation } from '@/platforms/report-location'
import { regionLabel } from '@/domain/regions'
import { reportMailto } from '@/domain/report-mail-message'
import { openReportMail } from '@/platforms/report-mail'
import { readReportEmailContact } from '@/services/report-email-contact'
import { validateReportEmailContact, type ReportEmailContact } from '@/domain/report-email'
import ReportEmailContactSheet from '@/components/ReportEmailContactSheet.vue'
import ReportAgencyPicker from './ReportAgencyPicker.vue'
import { reportAgencyOptions, reportChannelEntry, reportChannelType, reportEntryHelp, type AgencyAction } from '@/domain/report-channel-entry'
import { reportEntryPlatform, openReportWebsite, openReportMiniProgram } from '@/platforms/report-channel-entry'
defineOptions({ options: { styleIsolation: 'apply-shared' } })
const props = defineProps<{ province: string; city: string; district: string; incidentPoint?:ChannelPoint|null; resolvedRegion?:ReportLocation|null; category?:string; compact?:boolean; report?:WaterReport|null; copyFeedback?:string }>()
const emit = defineEmits<{ 'copy-material': [] }>()
const pickerOpen = defineModel<boolean>('pickerOpen', { default: false })
const auth=useAuthStore(), locations=ref<ChannelLocations>({})
const recoveredRegion=ref<ReportLocation|null>(null), resolving=ref(false), expanded=ref(false)
let regionVersion=0
watch(()=>[props.incidentPoint,props.resolvedRegion],async()=>{
 const version=++regionVersion
 recoveredRegion.value=null;resolving.value=false
 const point=props.incidentPoint
 if(!point||props.resolvedRegion)return
 resolving.value=true
 try{
  const result=await describeReportLocation([point.longitude,point.latitude])
  if(version===regionVersion)recoveredRegion.value=result
 }catch{/* The saved or manually supplied jurisdiction remains usable. */}
 finally{if(version===regionVersion)resolving.value=false}
},{immediate:true})
const region=computed(()=>props.resolvedRegion || recoveredRegion.value || props)
const submissionReport = computed(() => {
  if (!props.report) return null
  const { province, city, district } = region.value
  return { ...props.report, province, city, district }
})
const matching=computed(()=>matchingReportChannels(region.value.province,region.value.city,region.value.district,Date.now(),{
 category:props.category,areaCode:('areaCode' in region.value ? region.value.areaCode : undefined)
}))
const channels=computed(()=>rankedReportChannels(preferredReportChannels(matching.value),props.incidentPoint,locations.value))
const agencies = computed(() => resolving.value || !props.category ? [] : reportAgencyOptions(channels.value, reportEntryPlatform))
const showChannels=computed(()=>!props.compact || expanded.value)
let lookupVersion=0
watch([matching,()=>props.incidentPoint,resolving,showChannels],async()=>{
 const version=++lookupVersion
 locations.value={}
 if(!props.incidentPoint||!showChannels.value||resolving.value||!matching.value.some(c=>c.officeName))return
 const result=await locateReportChannels(matching.value)
 if(version===lookupVersion)locations.value=result
},{immediate:true})
const emailOpen=ref(false),emailConfirm=ref(false),emailChannel=ref<ReportChannel>(),emailContact=ref<ReportEmailContact|null>(null)
function closeActions(){pickerOpen.value=false;confirm.value=false;emailConfirm.value=false;emailOpen.value=false;emailChannel.value=undefined;emailContact.value=null;feedback.value=''}
watch(()=>auth.context,closeActions)
watch(()=>[props.province,props.city,props.district,props.category,props.incidentPoint,props.report?.id],()=>{expanded.value=false;closeActions()})
onHide(()=>{lookupVersion++;closeActions()})
onBeforeUnmount(()=>{lookupVersion++;regionVersion++})
const confirm = ref(false),
  selected = ref<ReportChannel>(),
  feedback = ref('')
function choose(channel: ReportChannel) {
  if(channel.kind!=='phone'){void enterChannel(channel);return}
  selected.value = channel
  confirm.value = true
}
watch(pickerOpen, open => {
  if (open) { expanded.value = false; feedback.value = '' }
})
function selectAgency(channel: ReportChannel, action: AgencyAction) {
  if (!pickerOpen.value || !props.report || resolving.value || !auth.signedIn) return
  if (action.kind === 'email') { composeEmail(channel); return }
  pickerOpen.value = false
  if (action.kind === 'phone') dial(action.number)
  else if (action.kind === 'copy-email') copyEmail(channel)
  else void enterChannel(channel)
}
const recordFeedback = computed(() => expanded.value ? '' : feedback.value)
defineExpose({agencies, submissionReport, recordFeedback})
const entry=(channel:ReportChannel)=>reportChannelEntry(channel,reportEntryPlatform)
function actionLabel(channel:ReportChannel){return channel.kind==='phone'?`拨打${channel.name}`:entry(channel).label+`：${channel.name}`}
async function enterChannel(channel:ReportChannel){
 const action=entry(channel)
 feedback.value=''
 try{
  if(action.action==='website'){
   await openReportWebsite(action.value)
   feedback.value='已请求打开官方网页，请在官方入口填写并提交；材料不会自动传过去。'
  }else if(action.action==='mini-program'){
   await openReportMiniProgram(action)
   feedback.value='已打开官方小程序，请核对受理范围后提交；材料不会自动传过去。'
  }else if(action.action==='copy'){
   await new Promise<void>((resolve,reject)=>uni.setClipboardData({data:action.value,showToast:false,success:()=>resolve(),fail:reject}))
   feedback.value=channel.kind==='website'?'官网链接已复制，请在浏览器打开并提交材料。':channel.kind==='mini-program'?'小程序名称已复制，请在微信「搜索 → 小程序」中进入并核对官方主体。':'公众号名称已复制，请在微信核对官方认证后进入举报功能。'
  }
 }catch{feedback.value=channel.kind==='website'?'未能打开官网，可复制链接后在浏览器访问。':`暂未完成，请在微信搜索“${channel.value}”并核对官方主体。`}
}
function composeEmail(channel:ReportChannel){
 if(!auth.requireLogin()||!channel.email)return
 emailChannel.value=channel
 try{
  const contact=readReportEmailContact(auth.userId)
  if(!contact || Object.keys(validateReportEmailContact(contact)).length){emailOpen.value=true;return}
  emailContact.value=contact;emailConfirm.value=true
 }catch{emailOpen.value=true}
}
function contactSaved(contact:ReportEmailContact){
 emailContact.value=contact
 // Opening another sheet waits until the contact editor has dismissed.
 emailOpen.value=false
 if(emailChannel.value)emailConfirm.value=true
}
async function sendEmail(){
 if(!emailChannel.value?.email||!emailContact.value||!auth.signedIn)return
 pickerOpen.value=false
 try{
  const opened=await openReportMail(reportMailto(emailChannel.value.email,emailContact.value,submissionReport.value))
  feedback.value=opened?'已请求打开邮箱，请选择自己的发件账户并确认发送。图片、视频需另行添加；本应用无法确认邮件是否发出。':'此端不能打开系统邮箱，请复制邮箱和文字材料，到自己的邮箱中发送。'
 }catch{feedback.value='未能打开邮箱，请复制邮箱和文字材料后手动发送。'}
}
function copyEmail(channel:ReportChannel){
 if(!channel.email)return
 uni.setClipboardData({data:channel.email,showToast:false,success:()=>{feedback.value='举报邮箱已复制，可在自己的邮箱中写信发送。'},fail:()=>{feedback.value=`复制失败，举报邮箱为 ${channel.email}。`}})
}
function dial(number: string) {
  if (!number) return
  feedback.value = ''
  uni.makePhoneCall({
    phoneNumber: number,
    success: () => { feedback.value = `已请求拨打 ${number}。接通后请说明水域和现场情况。` },
    fail: () => { feedback.value = `未能打开拨号，请手动拨打 ${number}。` }
  })
}
async function source(channel: ReportChannel) {
  try {
    await openReportWebsite(channel.source)
    if(reportEntryPlatform==='weixin')feedback.value='官方来源链接已复制，可在浏览器核对。'
  } catch {
    feedback.value = '未能打开官方来源，请稍后重试。'
  }
}
</script>
<template>
  <view class="stack report-channels">
    <MobileAction v-if="compact" class="report-channel__toggle" block aria-label="举报联系方式" :aria-expanded="expanded" @click="expanded=!expanded">
      <view class="report-channel__toggle-content">
        <text class="name report-channel__heading">举报联系方式</text>
        <text class="caption report-channel__area">{{ region.district || region.city || region.province || '全国' }}</text>
        <view aria-hidden="true" class="report-channel__arrow" :class="{ 'report-channel__arrow--open': expanded }"><MobileIcon name="chevron" size="18px" tone="muted" /></view>
      </view>
    </MobileAction>
    <view v-if="showChannels" class="stack" :class="{ 'mobile-stack-item': compact }">
    <view v-if="!compact" class="stack stack--tight">
      <text class="heading">官方举报渠道</text>
      <text v-if="incidentPoint && region.province" class="caption mobile-stack-item--tight">{{ regionLabel(region) }}</text>
    </view>
    <MobileSkeleton v-if="resolving" :class="{ 'mobile-stack-item': !compact }" row="text" label="正在识别水域辖区并查找举报渠道…" />
    <text v-if="!resolving && !channels.length" class="notice" :class="{ 'mobile-stack-item': !compact }"
      >此地区暂无可用的已核验渠道，请查看当地政府公布的联系方式。</text
    >
    <view v-for="(channel, index) in (resolving ? [] : channels)" :key="channel.id" class="panel stack stack--tight" :class="{ 'mobile-stack-item': !compact || index > 0 }">
      <text class="name">{{ channel.name }}</text>
      <text v-if="channel.kind !== 'phone'" class="caption mobile-stack-item--tight">{{ reportChannelType(channel) }}</text>
      <text v-if="locations[channel.id] && incidentPoint" class="caption mobile-stack-item--tight">{{ channelDistanceLabel(channelDistance(incidentPoint,locations[channel.id])) }} · 直线距离</text>
      <text v-if="channel.address" class="caption mobile-stack-item--tight">{{ channel.address }}</text>
      <text v-if="channel.value !== channel.name && channel.kind !== 'website'" class="body mobile-stack-item--tight" selectable>{{ channel.value }}</text>
      <text v-if="channel.email" class="body report-channel__email mobile-stack-item--tight" selectable>{{ channel.email }}</text>
      <text class="caption mobile-stack-item--tight">{{ channel.instructions }}</text>
      <MobileControlRow class="mobile-stack-item--tight" :field-basis="136" :action-basis="136" :field-grow="1" :gap="8" stretch>
        <MobileAction
          class="secondary" block
          :aria-label="actionLabel(channel)"
          @click="choose(channel)"
          >{{ entry(channel).label }}</MobileAction
        >
        <template #action><MobileAction class="text-action" block :aria-label="`查看官方来源：${channel.name}`" @click="source(channel)">查看官方来源</MobileAction></template>
      </MobileControlRow>
      <text v-if="reportEntryHelp(channel,reportEntryPlatform)" class="caption mobile-stack-item--tight">{{ reportEntryHelp(channel,reportEntryPlatform) }}</text>
      <MobileControlRow v-if="channel.email" class="mobile-stack-item--tight" :field-basis="136" :action-basis="136" :field-grow="1" :gap="8" stretch>
        <MobileAction class="secondary" block @click="composeEmail(channel)">发送邮件</MobileAction>
        <template #action><MobileAction class="secondary" block @click="copyEmail(channel)">复制邮箱</MobileAction></template>
      </MobileControlRow>
      <text v-if="channel.email" class="caption mobile-stack-item--tight">打开自己的邮箱确认发送；文字自动填入，图片和视频需在邮件中添加。</text>
      <text v-if="!compact || expanded" class="caption mobile-stack-item--tight">信息核对：{{ channel.checked }}</text>
    </view>
    <MobileAction v-if="auth.signedIn && channels.some(c=>c.email)" class="text-action" @click="emailChannel=undefined;emailOpen=true">我的联系邮箱</MobileAction>
    </view>
    <text v-if="feedback && (!report || expanded)" class="notice" role="status">{{ feedback }}</text>
    <ReportAgencyPicker v-if="report" v-model="pickerOpen" :agencies="agencies" :water="report.location_label"
      :area="regionLabel(region)" :resolving="resolving" :copy-feedback="copyFeedback"
      @select="selectAgency" @copy="emit('copy-material')" />
    <ReportEmailContactSheet v-model="emailOpen" @saved="contactSaved" />
    <MobileConfirmDialog v-model="emailConfirm" title="在自己的邮箱中发送" :message="`收件人：${emailChannel?.name || ''}（${emailChannel?.email || ''}）。联系邮箱：${emailContact?.email || ''}。将带入文字材料${report ? '和所选坐标' : ''}；请在邮件中另行添加图片、视频，并确认发件账户。`" confirm-text="打开邮箱" :destructive="false" @confirm="sendEmail" />
    <MobileConfirmDialog
      v-model="confirm"
      title="打开拨号？"
      :message="`${selected?.name || ''}：${selected?.value || ''}。不会自动发送你的图片、视频或坐标。`"
      confirm-text="打开拨号"
      :destructive="false"
      @confirm="selected && dial(selected.value)"
    />
  </view>
</template>
<style scoped>
/* #ifdef H5 */
/* The closed dialog portals leave empty nodes. Space the visible rows only. */
.stack.report-channels { gap: 0; }
.report-channels > .report-channel__toggle + .stack,
.report-channels > .notice { margin-top: var(--fishing-inset); }
/* #endif */
.report-channel__email { overflow-wrap:anywhere; }
.report-channel__toggle-content { display:flex; flex-direction:row; align-items:center; width:100%; min-width:0; }
/* #ifndef APP && VUE3-VAPOR */
.report-channel__toggle-content { gap:0.65rem; }
/* #endif */
/* #ifdef APP && VUE3-VAPOR */
.report-channel__toggle { min-height:52px; padding:0 16px; }
.report-channel__area, .report-channel__arrow { margin-left:10px; }
/* #endif */
.report-channel__heading { flex:1; min-width:0; }
.report-channel__area { flex:none; text-align:right; /* #ifndef APP && VUE3-VAPOR */
max-width:40%;
/* #endif */
/* #ifdef APP && VUE3-VAPOR */
flex:0 1 40%;
min-width:0;
/* #endif */ overflow-wrap:anywhere; }
.report-channel__arrow { display:flex; flex:none; color:var(--reed); transform:rotate(90deg); }
.report-channel__arrow--open { transform:rotate(-90deg); }
</style>
