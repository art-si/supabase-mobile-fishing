// After `npm run build:x:web`, run this from any cwd. A fresh browser profile
// reads the built files directly; no dev server, real account, or network calls.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { extname, relative, resolve } from 'node:path'
import { chromium } from 'playwright'

const project = resolve(import.meta.dirname, '..')
const manifest = JSON.parse(readFileSync(resolve(project, 'dist/uni-app-x/web-last-build.json'), 'utf8'))
const web = resolve(process.env.H5_BUILD_DIR || manifest.directory)
assert.ok(existsSync(resolve(web, 'index.html')), 'Build the Vapor web target first')
const out = resolve(process.env.UI_OUTPUT_DIR || resolve(project, 'artifacts/vapor-field-drawers'))
mkdirSync(out, { recursive: true })
const base = 'http://127.0.0.1:19271'
const id = '22222222-2222-4222-8222-222222222220'
const profile = { id, nickname: '验收用户', city: '武汉市', method: '台钓', bio: '隔离测试', avatar_url: '' }
const user = { id, email: 'drawer@example.test', email_confirmed_at: '2026-12-01T00:00:00Z', user_metadata: { nickname: profile.nickname } }
const methods = [{ code: 'fishingMethod', editable: true,
  options: ['台钓', '路亚'].map(label => ({ label, value: label, status: '1' })) }]
const report = { target: 'Vapor web, physical touch simulated in Chromium; isolated data only',
  build: web, entrySHA256: createHash('sha256').update(readFileSync(resolve(web, 'index.html'))).digest('hex'),
  cases: [], errors: [] }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-background-networking'] })
const check = (mode, name) => { report.cases.push({ mode, name, passed: true }); console.log('PASS', mode, name) }
const visible = (page, css) => page.locator(css + ':visible').first()

async function run(mode) {
  const context = await browser.newContext({ viewport: { width: 393, height: 810 }, isMobile: true, hasTouch: true,
    locale: 'zh-CN', colorScheme: 'light', reducedMotion: mode, serviceWorkers: 'block' })
  let page
  try {
    await context.routeWebSocket(/.*/, ws => ws.close())
    await context.addInitScript(({ base, user }) => {
      if (location.origin !== base || sessionStorage.getItem('drawer-qa-seeded')) return
      sessionStorage.setItem('drawer-qa-seeded','1')
      localStorage.setItem('dyj.auth.v1', JSON.stringify({ type:'object', data: {
        user, access_token:'fixture-ui-only', refresh_token:'fixture-refresh', expires_at: Date.now()/1000+3600 } }))
    }, { base, user })
    await context.route('**/*', async route => {
      const url = new URL(route.request().url())
      if (url.origin === base) {
        const file = resolve(web, '.'+decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname))
        const rel = relative(web, file)
        if (rel.startsWith('..') || !existsSync(file) || !statSync(file).isFile()) return route.fulfill({status:404})
        return route.fulfill({path:file, ...(extname(file)==='.js' ? {contentType:'application/javascript'} : {})})
      }
      const headers = {'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'}
      if (route.request().method() === 'OPTIONS') return route.fulfill({status:204,headers})
      const send = json => route.fulfill({json,headers})
      if (url.pathname === '/auth/v1/user') return send(user)
      if (url.pathname.endsWith('/fishing_dictionaries')) return send(methods)
      if (url.pathname.endsWith('/fishing_read')) {
        const action = route.request().postDataJSON()?.action
        return send(action === 'profile' ? {profile} : {items:[],next:null})
      }
      return route.abort('blockedbyclient')
    })
    page = await context.newPage()
    page.setDefaultTimeout(12000)
    page.on('pageerror', error => report.errors.push({mode,message:error.message}))
    const goto = async path => { await page.goto(base+'/#/'+path, {waitUntil:'domcontentloaded',timeout:45000}) }
    const tap = async loc => { await loc.waitFor({state:'visible',timeout:25000}); await loc.scrollIntoViewIfNeeded(); await loc.tap({timeout:10000}) }
    const trigger = page.locator('[aria-label="选择喜欢的钓法"]:visible').first()
    const sheet = visible(page,'.mobile-sheet')
    const close = (label) => page.locator('[aria-label="'+label+'"]:visible').last()
    const waitClosed = async () => { await sheet.waitFor({state:'hidden'}); assert.ok(!await sheet.isVisible()) }
    const search = s => s.locator('input[aria-label^="搜索"]:visible').first()
    const route = text => page.getByText(text,{exact:true})
    const option = name => sheet.getByRole('checkbox',{name,exact:true}).first()
    const settled = async (tag) => {
      const frames = await sheet.evaluate(async el => {
        const trace=[], start=performance.now()
        do {
          await new Promise(done=>requestAnimationFrame(done))
          const bounds=el.getBoundingClientRect()
          trace.push({t:Math.round(performance.now()-start), y:Math.round(bounds.top), bottom:Math.round(bounds.bottom)})
        } while (performance.now()-start<800 && trace.length<150)
        return trace
      })
      writeFileSync(resolve(out,mode+'-'+tag+'-frames.json'),JSON.stringify(frames))
      const end=frames.at(-1), prev=frames.findLast(f=>f.t<=end.t-75)
      assert.ok(prev && Math.abs(end.y-prev.y)<=1 && Math.abs(end.bottom-prev.bottom)<=1,'drawer must be stable before the reference screenshot')
    }

    await goto('pages/mine/profile')
    await tap(trigger)
    await sheet.waitFor({state:'visible',timeout:8000})
    assert.equal(await page.evaluate(() => matchMedia('(prefers-reduced-motion:reduce)').matches), mode === 'reduce')
    await option('台钓').waitFor()
    assert.equal(await option('台钓').getAttribute('aria-checked'),'true')
    check(mode,'profile: actual options panel opens with previous choice')
    await search(sheet).fill('路亚')
    await option('台钓').waitFor({state:'hidden'})
    await option('路亚').waitFor()
    await tap(visible(sheet,'.mobile-search__clear'))
    await option('台钓').waitFor()
    await tap(option('路亚'))
    await tap(close('取消选择喜欢的钓法'))
    await waitClosed()
    assert.equal((await trigger.innerText()).trim(),'台钓')
    check(mode,'profile: filter, clear, change draft and cancel leaves value intact')
    await tap(trigger); await tap(option('路亚'))
    await tap(sheet.getByRole('button',{name:/确定/}).last())
    await waitClosed()
    assert.ok((await trigger.innerText()).includes('路亚'))
    await tap(trigger); assert.equal(await option('路亚').getAttribute('aria-checked'),'true')
    await settled('method')
    await page.screenshot({path:resolve(out,mode+'-method.png')})
    await tap(option('路亚')); await tap(sheet.getByRole('button',{name:/确定/}).last()); await waitClosed()
    assert.equal((await trigger.innerText()).trim(),'台钓')
    check(mode,'profile: confirm updates field, reopen preserves both checks, restore without saving')
    await goto('pages/water-report/index')
    const area = page.locator('[aria-label="选择事发地区"]:visible').first()
    await tap(area); await sheet.waitFor({state:'visible',timeout:8000})
    const citySearch=search(sheet); await citySearch.fill('武汉'); await sheet.getByText(/武汉/).first().waitFor()
    await tap(visible(sheet,'.mobile-search__clear'))
    await settled('region')
    await page.screenshot({path:resolve(out,mode+'-region.png')})
    await tap(close('关闭地区选择')); await waitClosed()
    await tap(area); await sheet.waitFor(); await tap(close('关闭地区选择')); await waitClosed()
    assert.ok(await route('保存材料').last().isVisible())
    check(mode,'water report: second picker opens, searches, clears, closes and reopens')
  } catch (error) {
    if (page && !page.isClosed()) {
      await page.screenshot({path:resolve(out,mode+'-failure.png'),timeout:4000}).catch(()=>{})
      const info=await page.locator('body').evaluate(el=>({
        text:(el.innerText||'').slice(-1200),
        inputs:[...el.querySelectorAll('input')].map(i=>({name:i.getAttribute('aria-label'),placeholder:i.placeholder})),
        checks:[...el.querySelectorAll('[role=checkbox]')].slice(-10).map(i=>({text:i.innerText,label:i.getAttribute('aria-label'),checked:i.getAttribute('aria-checked')}))
      })).catch(()=>({}))
      writeFileSync(resolve(out,mode+'-failure.json'),JSON.stringify(info,null,2))
    }
    throw error
  } finally { await context.close() }
}

let failures=0
try {
  for (const mode of ['no-preference','reduce']) {
    try { await run(mode) } catch(error) {
      failures++; report.cases.push({mode,passed:false,error:String(error.message||error).replace(/\u001b\[[\d;]*m/g,'').slice(0,700)})
    }
  }
} finally {
  await browser.close()
  writeFileSync(resolve(out,'results.json'),JSON.stringify(report,null,2))
  console.log('Evidence:',out)
}
if (failures || report.errors.length) process.exitCode=1

