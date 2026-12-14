// 빌드 후 실행: 산별 정적 페이지(dist/<id>.html)와 sitemap.xml을 만든다.
// 검색엔진(특히 JS를 잘 안 돌리는 크롤러)이 산마다 고유한 제목·설명·본문을 읽을 수 있게 하는 용도.
import { build } from 'esbuild'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DIST = join(ROOT, 'dist')
const SITE = 'https://mountaineyes.kr'

// feeds.ts를 Node에서 읽을 수 있게 번들
const tmp = mkdtempSync(join(tmpdir(), 'me-seo-'))
const outfile = join(tmp, 'feeds.mjs')
await build({
  entryPoints: [join(ROOT, 'src/data/feeds.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile,
  define: { 'import.meta.env': '{}' },
  logLevel: 'silent',
})
const { mountains, feeds, worldPicks } = await import(pathToFileURL(outfile).href)
rmSync(tmp, { recursive: true, force: true })

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const kindKo = { summit: '정상', access: '진입부', view: '풍경' }
const worldCount = new Set(worldPicks.map((f) => f.mountainId)).size
const today = new Date().toISOString().slice(0, 10)

const template = readFileSync(join(DIST, 'index.html'), 'utf8')

const setMeta = (html, attr, key, value) =>
  html.replace(
    new RegExp(`(<meta\\s+${attr}="${key}"\\s+content=")[^"]*(")`),
    `$1${esc(value)}$2`,
  )

const mountainNav = (currentId) =>
  `<nav aria-label="산 목록"><h2>다른 산 CCTV</h2><ul>${mountains
    .filter((m) => m.id !== currentId)
    .map((m) => `<li><a href="/${m.id}">${esc(m.name.ko)} CCTV</a> <small>(${esc(m.region.ko)})</small></li>`)
    .join('')}</ul></nav>`

// 루트 페이지: 본문에 22개 산 링크를 넣어 크롤러가 개별 페이지를 찾게 한다
const rootBody = `<main class="seo-fallback"><h1>MountainEyes — 전국 산 CCTV 실시간 모아보기</h1><p>한라산, 설악산, 지리산 등 전국 ${mountains.length}개 산과 세계 ${worldCount}개 산의 실시간 CCTV·웹캠과 현재 날씨를 한곳에서 무료로 볼 수 있습니다.</p><nav aria-label="산 목록"><h2>산별 실시간 CCTV</h2><ul>${mountains
  .map((m) => `<li><a href="/${m.id}">${esc(m.name.ko)} CCTV</a> <small>(${esc(m.region.ko)}, ${feeds.filter((f) => f.mountainId === m.id).length}곳)</small></li>`)
  .join('')}</ul></nav></main>`

const rootHtml = template.replace('<div id="root"></div>', `<div id="root">${rootBody}</div>`)
writeFileSync(join(DIST, 'index.html'), rootHtml)

for (const m of mountains) {
  const list = feeds.filter((f) => f.mountainId === m.id)
  const names = list.map((f) => f.name.ko)
  const url = `${SITE}/${m.id}`
  const title = `${m.name.ko} CCTV 실시간 영상·날씨 (${m.region.ko}) — MountainEyes`
  const shortNames = names.slice(0, 4).join('·') + (names.length > 4 ? ' 등' : '')
  const desc = `${m.name.ko} 실시간 CCTV ${list.length}곳(${shortNames})과 현재 기온·바람·일출일몰을 한 화면에서 무료로 확인하세요. ${m.description.ko}`

  let html = template
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
  html = setMeta(html, 'name', 'description', desc)
  html = setMeta(html, 'property', 'og:title', title)
  html = setMeta(html, 'property', 'og:description', desc)
  html = setMeta(html, 'property', 'og:url', url)
  html = setMeta(html, 'name', 'twitter:title', title)
  html = setMeta(html, 'name', 'twitter:description', desc)
  html = html.replace(/<link rel="canonical" href="[^"]*"\s*\/>/, `<link rel="canonical" href="${url}" />`)
  // 루트 전용 구조화 데이터(목록·FAQ 등)는 빼고 이 산 전용 데이터로 교체
  html = html.replace(/\s*<!--[^>]*-->\s*<script type="application\/ld\+json">[\s\S]*?<\/script>/g, '')
  html = html.replace(/\s*<script type="application\/ld\+json">[\s\S]*?<\/script>/g, '')
  const ld = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: title,
      url,
      description: desc,
      inLanguage: 'ko',
      isPartOf: { '@type': 'WebSite', name: 'MountainEyes', url: `${SITE}/` },
      about: {
        '@type': 'Mountain',
        name: m.name.ko,
        alternateName: m.name.en,
        geo: { '@type': 'GeoCoordinates', latitude: m.lat, longitude: m.lng },
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'MountainEyes', item: `${SITE}/` },
        { '@type': 'ListItem', position: 2, name: `${m.name.ko} CCTV`, item: url },
      ],
    },
  ]
  html = html.replace(
    '</head>',
    `    <script type="application/ld+json">${JSON.stringify(ld)}</script>\n  </head>`,
  )

  const body = `<main class="seo-fallback"><p><a href="/">MountainEyes</a> › ${esc(m.name.ko)}</p><h1>${esc(m.name.ko)} CCTV 실시간 영상</h1><p>${esc(m.description.ko)}</p><h2>${esc(m.name.ko)} CCTV 목록 (${list.length}곳)</h2><ul>${list
    .map((f) => `<li>${esc(f.name.ko)} — ${kindKo[f.kind] ?? ''} · 제공: ${esc(f.provider.ko)}</li>`)
    .join('')}</ul><p>지역: ${esc(m.region.ko)} · 좌표 ${m.lat}, ${m.lng} · <a href="${esc(m.officialPage)}" rel="noreferrer">공식 정보</a></p>${mountainNav(m.id)}</main>`
  html = html.replace('<div id="root"></div>', `<div id="root">${body}</div>`)

  writeFileSync(join(DIST, `${m.id}.html`), html)
}

// sitemap.xml
const urls = [`${SITE}/`, ...mountains.map((m) => `${SITE}/${m.id}`)]
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url>\n    <loc>${u}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`).join('\n')}
</urlset>
`
writeFileSync(join(DIST, 'sitemap.xml'), sitemap)

console.log(`prerender-seo: ${mountains.length}개 산 페이지 + sitemap(${urls.length} URL) 생성`)
