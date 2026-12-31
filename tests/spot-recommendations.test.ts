import assert from 'node:assert/strict'
import test from 'node:test'
import { shareSources, splitSpotShareText } from '../supabase/functions/_shared/discovery-contract'
import { evidenceSpotLabels, verifiedSpotLabels } from '../supabase/functions/_shared/spot-labels'

test('direct observations yield independent labels and avoid unsupported or prohibited claims', () => {
  assert.deepEqual(evidenceSpotLabels('清早鱼口不错。工作日人很少。岸边干净。'), {
    catch: '清早鱼口不错。',
    quiet: '工作日人很少。',
    setting: '岸边干净。'
  })
  assert.deepEqual(evidenceSpotLabels('草鱼和青鱼。鱼少。这里人少吗？岸边不干净。'), {})
  assert.deepEqual(evidenceSpotLabels('岸边干净。这里已经禁钓。鱼情好。'), {})
  assert.deepEqual(evidenceSpotLabels('早上人少。中午人很多。'), {})
  assert.deepEqual(evidenceSpotLabels('有免费停车场。适合亲子垂钓。'), {
    parking: '有免费停车场。', family: '适合亲子垂钓。'
  })
  assert.deepEqual(verifiedSpotLabels('草鱼、青鱼。', { catch: '草鱼、青鱼。' }), {})
  assert.deepEqual(verifiedSpotLabels('一上午上了十几条鲫鱼。', {
    catch: '一上午上了十几条鲫鱼。', quiet: '上午很少有人。'
  }), { catch: '一上午上了十几条鲫鱼。' })
})

test('original sources resolve to unique supported content URLs', () => {
  assert.deepEqual(shareSources([
    'https://another.example/ https://www.douyin.com.evil.test/video/123',
    'https://v.douyin.com/dyjTest/?tracking=1，https://v.douyin.com/dyjTest/',
    'https://m.toutiao.com/is/dyj-test/。B站：https://www.bilibili.com/video/BVtest/?spm=1',
    'https://www.bilibili.com https://user@www.bilibili.com/video/BVbad'
  ].join('\n')), [
    { platform: 'douyin', url: 'https://v.douyin.com/dyjTest/' },
    { platform: 'toutiao', url: 'https://m.toutiao.com/is/dyj-test/' },
    { platform: 'bilibili', url: 'https://www.bilibili.com/video/BVtest/' }
  ])
})

test('spot details preserve observations and surface supported original links', () => {
  const observation = '岸边干净。\n地图备注：https://example.test/notes'
  assert.deepEqual(splitSpotShareText(observation + '\nhttps://m.toutiao.com/is/dyj-test/?trace=1'), {
    description: observation,
    sources: [{ platform: 'toutiao', url: 'https://m.toutiao.com/is/dyj-test/' }]
  })
  assert.equal(splitSpotShareText('https://v.douyin.com/dyjTest/').description, '')
})
