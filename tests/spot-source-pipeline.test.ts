import assert from 'node:assert/strict'
import test from 'node:test'
import { publisherSource, publicArticleSource, spotPublishers } from '../supabase/functions/_shared/spot-publishers'
import { robotsAllowed } from '../supabase/functions/_shared/spot-source-reader'
import { mediaSource, parseShareSource, splitSpotShareText, leadSourceName, platforms } from '../supabase/functions/_shared/discovery-contract'

const url = 'https://hb.people.com.cn/n2/2026/1120/c123456-78901234.html'

test('publisher recognition covers national/regional media without accepting lookalikes, unsafe URLs or whole sites', () => {
  assert.ok(spotPublishers.length >= 40)
  assert.equal(publisherSource(url)?.publisher, '人民网')
  assert.equal(publisherSource('https://cq.news.cn/20261120/abcdef123/c.html')?.publisher, '新华网')
  assert.equal(publisherSource('https://cjrb.cjn.cn/html/2026-11/20/content_123456.htm')?.publisher, '长江日报')
  assert.equal(publicArticleSource('https://www.wuhan.gov.cn/xwzx/202611/t20261120_123456.html')?.platform, 'public')
  for (const value of ['http://news.cn/123456', 'https://news.cn.attacker.test/123456', 'https://news.cn@127.0.0.1/123456',
    'https://127.0.0.1/123456', 'https://news.cn:444/123456', 'https://news.cn/', 'https://news.cn/123456.mp4',
    'https://wuhan.gov.cn.attacker.test/123456']) assert.equal(publicArticleSource(value), null, value)
})

test('robots honors named-agent priority, longest paths, wildcard rules and allow ties', () => {
  assert.equal(robotsAllowed('User-agent: *\nDisallow: /\nAllow: /news/', '/news/123'), true)
  assert.equal(robotsAllowed('User-agent: *\nDisallow: /private/*', '/private/123'), false)
  assert.equal(robotsAllowed('User-agent: *\nDisallow: /\nUser-agent: DiaoyoujiSourceBot\nAllow: /', '/news/123'), true)
  assert.equal(robotsAllowed('User-agent: OtherBot\nDisallow: /', '/news/123'), true)
})

test('Xiaohongshu notes and shares are accepted as source links without adding a fictitious OAuth provider', () => {
  const id = 'aaaaaaaaaaaaaaaaaaaaaaaa'
  const note = parseShareSource(`https://www.xiaohongshu.com/discovery/item/${id}?xsec_token=public-signed-token&xsec_source=pc_share&tracking=discard`)
  assert.equal(note?.platform, 'xiaohongshu')
  assert.equal(leadSourceName(note!), '小红书')
  assert.equal(note?.url, `https://www.xiaohongshu.com/explore/${id}?xsec_token=public-signed-token&xsec_source=pc_share`)
  assert.equal(parseShareSource('https://xhslink.com/a/Abcd123')?.platform, 'xiaohongshu')
  assert.equal(parseShareSource(`https://www.xiaohongshu.com.attacker.test/explore/${id}`), null)
  assert.equal(parseShareSource('https://www.xiaohongshu.com/user/profile/aaaaaaaaaaaaaaaaaaaaaaaa'), null)
  assert.equal(splitSpotShareText(`${note?.url} https://www.xiaohongshu.com/explore/${id}`).sources.length, 1)
  assert.equal(splitSpotShareText(`${note?.url} https://www.xiaohongshu.com/explore/${id}`).sources[0]?.url,note?.url)
  assert.deepEqual(Object.keys(platforms), ['douyin', 'toutiao', 'bilibili'])
})

test('WeChat public article links keep their content identities', () => {
  const first = 'https://mp.weixin.qq.com/s?__biz=MzA1MjM0NTY3OA==&mid=123456&idx=1&sn=abcdef1234567890'
  const second = first.replace('mid=123456','mid=654321')
  assert.equal(splitSpotShareText(first+' '+second).sources.length,2,'different WeChat articles share the /s path')
  assert.equal(parseShareSource(first)?.platform,'wechat')
  assert.equal(mediaSource(first),null,'a public account is not Tencent News')
})
