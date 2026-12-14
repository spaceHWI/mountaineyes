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

const footer = '<footer><a href="/about">소개</a> · <a href="/privacy">개인정보처리방침</a></footer>'

const mountainNav = (currentId) =>
  `<nav aria-label="산 목록"><h2>다른 산 CCTV</h2><ul>${mountains
    .filter((m) => m.id !== currentId)
    .map((m) => `<li><a href="/${m.id}">${esc(m.name.ko)} CCTV</a> <small>(${esc(m.region.ko)})</small></li>`)
    .join('')}</ul></nav>`

// 루트 페이지: 본문에 22개 산 링크를 넣어 크롤러가 개별 페이지를 찾게 한다
const rootBody = `<main class="seo-fallback"><h1>MountainEyes — 전국 산 CCTV 실시간 모아보기</h1><p>한라산, 설악산, 지리산 등 전국 ${mountains.length}개 산과 세계 ${worldCount}개 산의 실시간 CCTV·웹캠과 현재 날씨를 한곳에서 무료로 볼 수 있습니다.</p><nav aria-label="산 목록"><h2>산별 실시간 CCTV</h2><ul>${mountains
  .map((m) => `<li><a href="/${m.id}">${esc(m.name.ko)} CCTV</a> <small>(${esc(m.region.ko)}, ${feeds.filter((f) => f.mountainId === m.id).length}곳)</small></li>`)
  .join('')}</ul></nav>${footer}</main>`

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
    .join('')}</ul><p>지역: ${esc(m.region.ko)} · 좌표 ${m.lat}, ${m.lng} · <a href="${esc(m.officialPage)}" rel="noreferrer">공식 정보</a></p>${mountainNav(m.id)}${footer}</main>`
  html = html.replace('<div id="root"></div>', `<div id="root">${body}</div>`)

  writeFileSync(join(DIST, `${m.id}.html`), html)
}

const contact = '<h2>문의</h2><p>인스타그램 <a href="https://www.instagram.com/spacehwi/">@spacehwi</a>로 메시지를 보내 주세요.</p>'

function writeInfoPage(id, title, description, content) {
  const html = `<!doctype html>
<html lang="ko">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${esc(title)} — MountainEyes</title>
    <meta name="description" content="${esc(description)}">
    <link rel="canonical" href="${SITE}/${id}">
    <link rel="stylesheet" href="/info.css">
  </head>
  <body>
    <main>
      <a href="/">MountainEyes</a>
      <h1>${esc(title)}</h1>
      ${content}
      ${contact}
      ${footer}
    </main>
  </body>
</html>`
  writeFileSync(join(DIST, `${id}.html`), html)
}

const providers = [...new Set([...feeds, ...worldPicks].map((feed) => feed.provider.ko))]
  .sort((a, b) => a.localeCompare(b, 'ko'))

writeInfoPage('about', '소개·문의', 'MountainEyes에서 볼 수 있는 산과 CCTV 영상 제공처, 문의 방법을 안내합니다.', `
      <p>MountainEyes는 전국 ${mountains.length}개 산의 실시간 CCTV와 날씨를 한곳에 모았습니다. 산을 고르면 정상과 진입로의 모습, 기온과 바람을 함께 확인할 수 있습니다. 세계 ${worldCount}개 산의 웹캠도 볼 수 있습니다.</p>
      <h2 id="mountains">산 목록</h2>
      <ul>${mountains.map((m) => `<li><a href="/${m.id}">${esc(m.name.ko)}</a></li>`).join('')}</ul>
      <h2>영상 제공처와 저작권</h2>
      <p>각 기관과 리조트 등이 공개한 CCTV와 웹캠 영상을 연결해 보여 줍니다. 영상의 저작권은 각 제공처에 있습니다.</p>
      <ul>${providers.map((name) => `<li>${esc(name)}</li>`).join('')}</ul>`)

writeInfoPage('privacy', '개인정보처리방침', 'MountainEyes의 브라우저 설정 저장, 위치정보 이용, 방문 통계와 맞춤 광고 설정에 대해 안내합니다.', `
      <p>시행일 <time datetime="2026-12-14">2026-12-14</time></p>
      <p>MountainEyes는 회원가입 없이 이용할 수 있으며 개인정보를 직접 수집하지 않습니다.</p>
      <h2>브라우저에 저장하는 설정</h2>
      <p>브라우저의 localStorage에는 선택한 언어와 핀으로 고정한 산 정보만 저장합니다. 저장한 설정은 서버로 보내지 않습니다.</p>
      <h2>위치정보와 날씨</h2>
      <p>위치 사용을 허용하면 브라우저에서 가까운 산을 추천할 때만 현재 위치를 사용합니다. MountainEyes는 이용자의 위치를 저장하거나 전송하지 않습니다. Open-Meteo에 날씨를 요청할 때는 산의 좌표만 보냅니다.</p>
      <h2>방문 통계</h2>
      <p>Cloudflare Web Analytics로 쿠키 없이 방문 통계를 집계합니다.</p>
      <h2>맞춤 광고</h2>
      <p>향후 Google AdSense 등 광고 서비스를 도입하면 Google을 포함한 제3자가 쿠키를 사용해 이 사이트와 다른 사이트의 방문 기록에 따라 맞춤 광고를 제공할 수 있습니다. Google의 맞춤 광고는 <a href="https://adssettings.google.com">Google 광고 설정</a>에서 끌 수 있습니다.</p>`)

// sitemap.xml
const urls = [`${SITE}/`, `${SITE}/about`, `${SITE}/privacy`, ...mountains.map((m) => `${SITE}/${m.id}`)]
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url>\n    <loc>${u}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`).join('\n')}
</urlset>
`
writeFileSync(join(DIST, 'sitemap.xml'), sitemap)

console.log(`prerender-seo: ${mountains.length}개 산 페이지 + sitemap(${urls.length} URL) 생성`)
