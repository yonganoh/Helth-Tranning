// 앱 아이콘 PNG를 만든다 (public/favicon.svg → public/icons/*.png). 실행: node scripts/make-icons.cjs
const { chromium } = require('playwright')
const fs = require('node:fs')
const path = require('node:path')

;(async () => {
  const svg = fs.readFileSync(path.join(__dirname, '../public/favicon.svg'), 'utf8')
  const out = path.join(__dirname, '../public/icons')
  fs.mkdirSync(out, { recursive: true })
  const browser = await chromium.launch()
  // maskable: 런처가 원이나 둥근 사각형으로 잘라도 그림이 남도록 바탕을 꽉 채우고 그림을 가운데 72%로 줄인다
  const maskable = svg.replace('rx="112"', 'rx="0"').replace('<g fill="#ffffff">', '<g fill="#ffffff" transform="translate(71.68 71.68) scale(0.72)">')
  for (const [name, size, source] of [['icon-192.png', 192, svg], ['icon-512.png', 512, svg], ['icon-maskable-512.png', 512, maskable]]) {
    const page = await browser.newPage({ viewport: { width: size, height: size } })
    await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${source}`)
    await page.screenshot({ path: path.join(out, name), omitBackground: true })
    await page.close()
  }
  await browser.close()
  console.log('icons written')
})()
