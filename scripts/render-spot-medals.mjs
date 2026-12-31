import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

// Harmony's emoji font paints red ribbons. Keep each blue ribbon, rim and
// numeral together so a font change can't shift the water type beside it.
const medals = [
  ['#f4c654', '#fa883e', '#e99a35', '#ffb34e', '#faa742', '#6f3955', 'M28 36h3v16'],
  ['#ece1f8', '#c9a6e7', '#bca3cd', '#e8daf4', '#d1bfe0', '#6a6372', 'M26 38c1-4 9-4 9 1 0 3-3 6-10 14h11'],
  ['#f5b77d', '#aa5b56', '#a96947', '#da9560', '#c47f53', '#6c3f48', 'M26 35h9l-5 7c8-1 8 11 0 11-3 0-4-1-5-3']
]

function glyph([light, shade, edge, face, end, ink, numeral]) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="138" viewBox="0 0 60 69">
    <defs>
      <linearGradient id="band" x2=".35" y2="1">
        <stop offset=".6" stop-color="#4686ec"/><stop offset="1" stop-color="#3362bd"/>
      </linearGradient>
      <linearGradient id="rim" x1=".65" x2=".35" y2="1">
        <stop stop-color="${light}"/><stop offset=".36" stop-color="${edge}"/><stop offset="1" stop-color="${shade}"/>
      </linearGradient>
      <linearGradient id="disc">
        <stop stop-color="${face}"/><stop offset="1" stop-color="${end}"/>
      </linearGradient>
    </defs>
    <path fill="url(#band)" d="M5 0h15q4 0 6 4l15 24H23Q10 23 1 8Q-2 1 5 0"/>
    <path fill="url(#band)" d="M55 0H40q-4 0-6 4L19 28h18Q50 23 59 8Q62 1 55 0"/>
    <circle cx="30" cy="44" r="25" fill="url(#rim)"/>
    <circle cx="30" cy="44" r="20" fill="url(#disc)" stroke="${face}" stroke-width="2.5"/>
    <path d="${numeral}" stroke="${ink}" fill="none" stroke-width="5.3" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`
}

const out = new URL('../src/static/medals/', import.meta.url)
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 120, height: 138 } })
  for (const [i, medal] of medals.entries()) {
    await page.setContent('<style>body{margin:0}svg{display:block}</style>' + glyph(medal))
    await page.screenshot({ path: fileURLToPath(new URL(`${i + 1}.png`, out)), omitBackground: true })
  }
} finally {
  await browser.close()
}
