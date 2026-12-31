import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse } from '@vue/compiler-sfc'
import { REPORT_CHANNELS } from '../src/utils/reports/report-channels'
import { privacyNoticeForPage, PRIVACY_SECTIONS, TERMS_SECTIONS } from '../src/utils/account/legal'

function template(path: string) {
  const source = readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8')
  const result = parse(source)
  assert.deepEqual(result.errors, [])
  assert.ok(result.descriptor.template)
  return result.descriptor.template.content
}

test('fishing and reporting surfaces describe user actions without integration diagnostics', () => {
  const paths = [
    'pages/notifications/index.vue',
    'components/reports/WaterReportPanel/modules/channels/ReportChannels.vue',
    'pages/water-report/index.vue',
    'components/reports/WaterReportPanel/index.vue',
    'pages/spot/Create.vue'
  ]
  for (const path of paths)
    assert.doesNotMatch(
      template(path),
      /Supabase|AppID|\bKey\b|数据库|接入|提交接口|直达接口|未拨号测试|前台自动同步|GCJ-02/,
      path
    )
  for (const channel of REPORT_CHANNELS)
    assert.doesNotMatch(channel.instructions, /AppID|直跳|接口|配置|接入/)
})

test('report offers direct attachment and save actions and keeps storage details in privacy settings', () => {
  const content = template('components/reports/WaterReportPanel/index.vue')
  assert.match(content, /添加图片 \/ 视频/)
  assert.match(content, /'保存材料'/)
  assert.doesNotMatch(content, /role="checkbox"|清除坐标|查看隐私说明/)
  assert.match(readFileSync(new URL('../src/utils/account/legal.ts',import.meta.url),'utf8'), /中国大陆境外的爱尔兰/)
})

test('copy cleanup preserves reporting and notification limitations', () => {
  const notifications = template('pages/notifications/index.vue')
  assert.match(notifications, /仅影响之后的站内互动提醒/)
  assert.match(notifications, /点赞、评论和回复/)
  assert.match(notifications, /<MobileGlassSwitch\b/)
  assert.match(notifications, /:model-value="pendingPreference === option.key \? !preferences\[option.key\] : preferences\[option.key\]"/)
  assert.match(notifications, /@update:model-value="toggleReminder\(option.key, \$event\)"/)
  assert.match(notifications, /v-for="option in reminderOptions"/)
  assert.match(notifications, /option\.label/)
  const dictionary = readFileSync(new URL('../src/api/content/dictionaries.ts', import.meta.url), 'utf8')
  assert.match(dictionary, /notificationReminder:.*id: 'comments', name: '评论与回复'/)
  assert.match(dictionary, /reminderOptions = computed\(\(\) => choices\.notificationReminder/)
  const channels = template('components/reports/WaterReportPanel/modules/channels/ReportChannels.vue')
  assert.doesNotMatch(channels, /本机体验/)
  assert.match(channels, /打开自己的邮箱确认发送/)
  assert.match(channels, /图片和视频需在邮件中添加/)
  assert.match(channels, /<ReportChannelDisclosure\b/)
  assert.match(template('components/reports/WaterReportPanel/modules/channels/ReportChannelDisclosure.vue'), /<MobileGlassDisclosure\b[^>]*title="举报联系方式"/)
  const channelSource = readFileSync(new URL('../src/components/reports/WaterReportPanel/modules/channels/ReportChannels.vue', import.meta.url), 'utf8')
  assert.match(channelSource, /本应用无法确认邮件是否发出/)
  assert.match(channelSource, /材料不会自动传过去/)
  assert.match(channels, /信息核对：/)
  assert.match(channels, /查看官方来源/)
  assert.match(channels, /@click="choose\(channel\)"/)
})

test('settings hide integration diagnostics and legal notices disclose SDK providers without client configuration', () => {
  const settings = readFileSync(new URL('../src/pages/settings/index.vue', import.meta.url), 'utf8')
  assert.doesNotMatch(
    settings,
    /Supabase|接入状态|公开\s*Key|jupuypvmgjpnpntfetqv|wx9f631f76bb1543e0|开发预览版|showServices/
  )
  assert.match(settings, /联系与反馈/)
  const legal = readFileSync(new URL('../src/pages/settings/Legal.vue', import.meta.url), 'utf8')
  assert.doesNotMatch(legal, /LEGAL_SERVICE|type=services|服务提供方说明|第三方服务与数据处理/)
  for (const section of [...PRIVACY_SECTIONS, ...TERMS_SECTIONS]) {
    assert.doesNotMatch(section.title, /服务提供方|数据保存与境外处理/)
    assert.doesNotMatch(section.paragraphs.join(''), /Supabase|https?:\/\/|公开\s*Key|AppID/)
  }
  const policy = PRIVACY_SECTIONS.map(section => section.paragraphs.join('')).join('\n')
  assert.match(policy, /腾讯.*SDK/)
  assert.match(policy, /AAID/)
  const references = PRIVACY_SECTIONS.flatMap(section => section.references ?? []).map(reference => reference.url)
  assert.deepEqual(references.sort(), [
    'https://dcloud.io/license/appprivacy.html',
    'https://privacy.qq.com/document/preview/a10a8634f237464da9a95f4f07e73e40'
  ].sort())
})

test('the public HarmonyOS notice discloses the native AMap SDK and preserves the normal H5 notice', () => {
  const harmony = privacyNoticeForPage('app-harmony')
  const map = harmony.sections.find(section => section.title === '鸿蒙 App 高德地图服务')
  assert.ok(map)
  assert.match(map.paragraphs.join('\n'), /北京高德图强科技有限公司/)
  assert.match(map.paragraphs.join('\n'), /你同意本说明后/)
  assert.ok(map.references?.some(reference => reference.url === 'https://lbs.amap.com/pages/privacy/'))
  assert.match(harmony.updatedLabel, /2026 年 12 月 14 日/)
  for (const notice of [JSON.stringify(harmony.sections), JSON.stringify(PRIVACY_SECTIONS)]) {
    assert.match(notice, /公开内容下的留言也会公开/)
    assert.match(notice, /暂停评论期间不能新增留言或回复/)
    assert.match(notice, /历史评论仅保留用于核查/)
    assert.doesNotMatch(notice, /评论和回复已关闭/)
  }
  assert.doesNotMatch(JSON.stringify(harmony.sections), /腾讯/)
  assert.equal(privacyNoticeForPage().sections, PRIVACY_SECTIONS)
  assert.equal(privacyNoticeForPage('unknown').sections, PRIVACY_SECTIONS)
})
