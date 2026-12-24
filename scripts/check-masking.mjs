/* global URL, Response, document, sessionStorage, getComputedStyle, FontFace */
// 실제 브라우저·워커로 합성 문서를 처리하고 네트워크 경계에서 결과를 검사한다.
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import fontkit from '@pdf-lib/fontkit'
import { PDFDocument, PDFName, PDFString, StandardFonts, rgb } from 'pdf-lib'
import { chromium } from 'playwright-core'
import { build, preview } from 'vite'

const outDir = 'node_modules/.cache/masking-browser'
const output = process.env.MASKING_OUTPUT
function keep(name, data) {
  if (output) {
    mkdirSync(output, { recursive: true })
    writeFileSync(join(output, name), data)
  }
}
Object.assign(process.env, {
  VITE_API_BASE_URL: '/api',
  VITE_USE_MOCK_CONTRACTS: 'false',
  VITE_USE_MOCK_API: 'true',
})
await build({ mode: 'upload-demo', build: { outDir }, logLevel: 'error' })
const server = await preview({
  configFile: false,
  build: { outDir },
  preview: { host: '127.0.0.1', port: 0 },
})
const origin = 'http://127.0.0.1:' + server.httpServer.address().port
const browser = await chromium
  .launch({ channel: process.env.MASKING_BROWSER || 'chrome', headless: true })
  .catch((e) => {
    server.httpServer.close()
    throw e
  })

const fontPath = '@expo-google-fonts/nanum-gothic/400Regular/NanumGothic_400Regular.ttf'
const fixtureFont = readFileSync(new URL(import.meta.resolve(fontPath)))

async function fixtures(page, omitSignatureLabel = false) {
  const input = [fixtureFont.toString('base64'), omitSignatureLabel]
  const photo = Buffer.from(
    await page.evaluate(async ([fontData, omitLabel]) => {
      // OS의 대체 글꼴에 따라 같은 서명란도 다른 모양으로 스캔되는 것을 막는다.
      const font = new FontFace('MaskingFixture', 'url(data:font/ttf;base64,' + fontData + ')')
      document.fonts.add(await font.load())
      const sheet = document.createElement('canvas')
      sheet.width = 1400
      sheet.height = 1580
      const g = sheet.getContext('2d')
      g.fillStyle = 'white'
      g.fillRect(0, 0, 1400, 1580)
      g.fillStyle = 'black'
      g.font = 'bold 60px MaskingFixture'
      g.fillText('가상 임대차계약서', 110, 140)
      g.font = '46px MaskingFixture'
      const fields = [
        ['보증금', '50,000,000 원'],
        ['월세', '450,000 원'],
        ['성명', '김가상'],
        ['주민등록번호', '000101-0000000'],
        ['전화번호', '010-0000-0000'],
        ['주소', '예시시 가상로 77'],
        ['계좌번호', '000-0000-0000'],
        ['서명', '가상인'],
      ]
      fields.forEach(([label, value], i) => {
        if (!omitLabel || label !== '서명') g.fillText(label + '  :', 110, 300 + i * 140)
        g.fillText(value, 540, 300 + i * 140)
      })
      g.lineWidth = 9
      g.strokeStyle = 'firebrick'
      g.beginPath()
      g.arc(1190, 1380, 62, 0, Math.PI * 2)
      g.stroke()
      g.strokeRect(1167, 1357, 46, 46)
      g.strokeStyle = 'navy'
      g.beginPath()
      g.moveTo(795, 1310)
      g.bezierCurveTo(990, 1120, 785, 1370, 1025, 1260)
      g.stroke()
      return sheet.toDataURL('image/jpeg', 0.97).split(',')[1]
    }, input),
    'base64',
  )
  const pdf = await PDFDocument.create()
  pdf.setTitle('SOURCE_MARKER')
  const image = await pdf.embedJpg(photo)
  const scan = pdf.addPage([700, 790])
  scan.drawImage(image, { width: 700, height: 790 })
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const digital = pdf.addPage([700, 790])
  // CMap이 없으면 오류 없이 빈칸으로 렌더링되던 한글 CID 글꼴도 확인한다.
  const ctx = pdf.context
  const descendant = ctx.register(
    ctx.obj({
      Type: 'Font',
      Subtype: 'CIDFontType0',
      BaseFont: 'HYSMyeongJo-Medium',
      CIDSystemInfo: {
        Registry: PDFString.of('Adobe'),
        Ordering: PDFString.of('Korea1'),
        Supplement: 1,
      },
    }),
  )
  const cid = ctx.register(
    ctx.obj({
      Type: 'Font',
      Subtype: 'Type0',
      BaseFont: 'HYSMyeongJo-Medium',
      Encoding: 'UniKS-UCS2-H',
      DescendantFonts: [descendant],
    }),
  )
  const key = digital.node.newFontDictionary('Korea', cid)
  const title = Buffer.from('가상계약서', 'utf16le').swap16().toString('hex')
  digital.node.addContentStream(
    ctx.register(ctx.flateStream('BT ' + key + ' 24 Tf 90 725 Td <' + title + '> Tj ET')),
  )
  for (const [i, s] of [
    'SAMPLE LEASE',
    'Rent: 450,000 KRW',
    '000101-0000000',
    '010-0000-0000',
  ].entries())
    digital.drawText(s, { x: 90, y: 670 - 110 * i, size: 24, font })
  const buffer = Buffer.from(await pdf.save())
  keep('sample.jpg', photo)
  keep('sample.pdf', buffer)
  return {
    photo: { name: 'SOURCE_MARKER.jpg', mimeType: 'image/jpeg', buffer: photo },
    pdf: { name: 'SOURCE_MARKER.pdf', mimeType: 'application/pdf', buffer },
  }
}

async function koreanSheet() {
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  const font = await pdf.embedFont(fixtureFont, { subset: true })
  const sheet = pdf.addPage([595, 842])
  const fields = []
  function cell(text, x, top, mask = false, color = rgb(0, 0, 0)) {
    // 나눔고딕의 빈 글리프를 fontkit이 읽지 못해 공백은 좌표로 띄운다.
    let right = x
    for (const word of text.split(' ')) {
      sheet.drawText(word, { x: right, y: 842 - top, size: 12, font, color })
      right += font.widthOfTextAtSize(word, 12) + 4
    }
    fields.push({ text, x, y: top - 10, w: right - x - 4, h: 10, mask })
  }
  return { pdf, sheet, fields, cell }
}

async function registryFile(photo, scanned) {
  const { pdf, sheet, cell } = await koreanSheet()
  // 같은 화소 수의 이미지를 작은 QR·띠 크기 또는 본문을 덮는 두 조각으로 배치한다.
  const image = await pdf.embedJpg(photo.buffer)
  if (scanned) {
    for (const y of [80, 400]) sheet.drawImage(image, { x: 30, y, width: 530, height: 320 })
  } else {
    sheet.drawImage(image, { x: 520, y: 770, width: 42, height: 42 })
    sheet.drawImage(image, { x: 50, y: 30, width: 480, height: 7 })
  }
  pdf.setTitle('SOURCE_MARKER')
  const lines = [
    '등기사항전부증명서',
    '[표제부]',
    '1 2018년1월1일 제3층제301호',
    '[갑구]',
    '1 소유권이전 2019년5월14일 소유자 김가상',
    '1-1 민간임대주택등기 2020년1월1일 임대사업자 예시인',
    '2 소유권이전청구권가등기 2025년3월1일 제12345호 가등기권자 가상권리자',
    '[을구]',
    '1 근저당권설정 2024년3월2일 채권최고액 금120,000,000원 채무자 가상인',
    '1-1 1번근저당권변경 2025년1월1일 계약인수 채무자 견본인',
    '2 주택임차권 2025년2월1일 임차보증금 금70,000,000원 임차권자 예시인',
    '2-1 2번 등기는 건물만에 관한 것임 2025년2월3일 부기',
  ]
  lines.forEach((line, i) => cell(line, 55, 100 + i * 30))
  return {
    name: 'SOURCE_MARKER.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await pdf.save()),
  }
}

// 항목명을 공유하는 두 열의 성명·주소와 도장으로 잘못 잡히던 갈색 제목을 함께 검증한다.
async function partyTable() {
  const { pdf, sheet, fields, cell } = await koreanSheet()
  const brown = rgb(0.47, 0.26, 0.13)
  cell('임대인 인적 사항', 55, 130)
  cell('보증금', 55, 185, false, brown)
  cell('월세', 305, 185, false, brown)
  cell('10,000,000 원', 55, 210)
  cell('580,000 원', 305, 210)
  const rule = (start, end) =>
    sheet.drawLine({ start, end, thickness: 0.6, color: rgb(0.76, 0.8, 0.83) })
  for (const y of [422, 383, 344, 305, 266, 212]) rule({ x: 42, y }, { x: 553, y })
  for (const x of [157, 354]) rule({ x, y: 454 }, { x, y: 212 })
  cell('구분', 55, 405, false, brown)
  cell('임대인', 177, 405, false, brown)
  cell('임차인', 374, 405, false, brown)
  for (const [i, [label, owner, tenant]] of [
    ['성명', '박견본', '정예시'],
    ['주민등록번호', '7701010000000', '0004040000000'],
    ['연락처', '01000000404', '010.0000.0440'],
    ['주소', '가상시 그림로 44', '가상시 표본길 4'],
  ].entries()) {
    const y = 445 + i * 39
    cell(label, 55, y)
    cell(owner, 177, y, true)
    cell(tenant, 374, y, true)
  }
  cell('서명 또는 날인', 55, 607)
  sheet.drawCircle({ x: 212, y: 240, size: 17, borderWidth: 2, borderColor: rgb(0.8, 0.15, 0.15) })
  sheet.drawSvgPath('M0 0 Q30 -40 17 -6 T70 -10', {
    x: 374,
    y: 240,
    borderWidth: 2,
    borderColor: rgb(0.1, 0.3, 0.7),
  })
  fields.push(
    { text: '도장', x: 196, y: 586, w: 32, h: 32, mask: true },
    { text: '서명', x: 377, y: 595, w: 61, h: 13, mask: true },
  )
  const file = {
    name: 'SOURCE_MARKER.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await pdf.save()),
  }
  keep('sample-table.pdf', file.buffer)
  return { file, fields }
}

async function checkTable(page, fields) {
  // 후보 개수 대신 각 칸의 실제 가림 범위를 검사한다. 항목명은 어느 부분도 가리면 안 된다.
  const mismatches = await page.locator('.photo-mask__page').evaluate((el, cells) => {
    const doc = el.getBoundingClientRect()
    const masks = Array.from(el.querySelectorAll('.photo-mask__cover'), (node) =>
      node.getBoundingClientRect(),
    )
    return cells.flatMap(({ text, x, y, w, h, mask }, i) => {
      const left = doc.left + (doc.width * x) / 595,
        right = doc.left + (doc.width * (x + w)) / 595
      const top = doc.top + (doc.height * y) / 842,
        bottom = doc.top + (doc.height * (y + h)) / 842
      const ok = mask
        ? masks.some(
            (m) => m.left <= left && m.right >= right && m.top <= top && m.bottom >= bottom,
          )
        : !masks.some((m) => m.left < right && m.right > left && m.top < bottom && m.bottom > top)
      return ok ? [] : [mask ? 'missed cell ' + i : 'masked ' + text]
    })
  }, fields)
  assert.deepEqual(mismatches, [])
  const view = page.locator('.photo-mask__viewport')
  assert.ok((await page.locator('.sheet').boundingBox()).width >= 850)
  assert.ok(
    await view.evaluate((box) => {
      const css = getComputedStyle(box)
      box.scrollTop = 80
      return (
        box.clientHeight >= 500 &&
        box.scrollTop > 0 &&
        ['auto', 'scroll'].includes(css.overflowY) &&
        css.scrollbarWidth !== 'none' &&
        getComputedStyle(box, '::-webkit-scrollbar').display !== 'none'
      )
    }),
    'desktop document needs a large, scrollable viewport with a scrollbar',
  )
}

async function checkRegistry(page, button, photo) {
  // 스캔이 섞인 문서는 거절한다. 다시 선택할 때 이전 PDF가 함께 처리되면 안 된다.
  await button('등기부 항목 확인하기').click()
  await button('파일 다시 선택하기').click()
  await page.locator('.upload__thumb').waitFor({ state: 'detached' })
  // 텍스트가 있는 쪽도 대부분이 스캔 이미지라면 전송할 수 없다.
  await page.getByTestId('file-input').setInputFiles(await registryFile(photo, true))
  await button('분석 시작하기').click()
  await button('등기부 항목 확인하기').click()
  await button('파일 다시 선택하기').click()
  await page.locator('.upload__thumb').waitFor({ state: 'detached' })
  const file = await registryFile(photo, false)
  await page.getByTestId('file-input').setInputFiles(file)
  await button('분석 시작하기').click()
  await button('등기부 항목 확인하기').click()
  const preview = await page.locator('.masking__preview').innerText()
  assert.match(preview, /소유권이전 2019년5월14일/)
  assert.match(preview, /민간임대주택등기/)
  assert.match(preview, /2 소유권이전청구권가등기 2025년3월1일/)
  assert.match(preview, /채무자 계약인수/)
  assert.match(preview, /임차보증금금70,000,000원/)
  assert.match(preview, /2번등기는건물만에관한것임 2025년2월3일 부기/)
  assert.doesNotMatch(preview, /김가상|예시인|가상인|견본인|제12345호|가상권리자/)
  assert.equal(await button('등기부 사본 만들기').isEnabled(), false)
  await page.locator('.masking__confirm').click()
  await button('등기부 사본 만들기').click()
  const pending = page.waitForEvent('download')
  await page.getByRole('link', { name: '가린 등기부 PDF 저장' }).click()
  const download = await pending
  assert.equal(download.suggestedFilename(), 'masked-registry.pdf')
  const bytes = readFileSync(await download.path())
  assert.ok(!bytes.equals(file.buffer))
  keep('masked-registry.pdf', bytes)
  const doc = await PDFDocument.load(bytes)
  assert.equal(doc.getPageCount(), 1)
  assert.equal(doc.getTitle(), undefined)
  assert.equal(doc.getPage(0).node.Resources().lookup(PDFName.of('XObject'))?.keys().length ?? 0, 0)
  await button('계약서 선택으로 돌아가기').click()
  await page.locator('.upload__thumb').waitFor({ state: 'detached' })
  assert.equal(await button('분석 시작하기').isEnabled(), false)
}

async function run(kind, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, serviceWorkers: 'block' })
  page.setDefaultTimeout(45000)
  const errors = [],
    outside = [],
    assets = []
  let grant, stored, registered
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (u.pathname.startsWith('/ocr/')) assets.push(u.pathname)
    if (u.protocol.startsWith('http') && u.origin !== origin) outside.push(u.hostname)
  })
  await page.addInitScript(() =>
    sessionStorage.setItem(
      'jipsa.session',
      JSON.stringify({ nickname: '가상', accessToken: 'fixture' }),
    ),
  )
  await page.route('**/*', async (route) => {
    const req = route.request(),
      u = new URL(req.url())
    if (u.origin !== origin) return route.abort()
    if (!u.pathname.startsWith('/api/')) return route.continue()
    if (u.pathname.endsWith('/consent-documents')) {
      const type = 'CONTRACT_PROCESSING'
      return route.fulfill({
        json: {
          success: true,
          data: {
            items: [
              {
                id: type,
                title: '가상 문서',
                documentType: type,
                version: '1',
                content: '가상 약관',
                effectiveAt: '2026-12-21',
                isRequired: true,
              },
            ],
          },
        },
      })
    }
    if (u.pathname.endsWith('/uploads')) {
      grant = req.postDataJSON()
      return route.fulfill({
        json: {
          uploadId: 'safe',
          fields: {},
          uploadUrl: origin + '/api/storage',
          objectUrl: origin + '/api/safe',
        },
      })
    }
    if (u.pathname.endsWith('/storage')) {
      const data = await new Response(req.postDataBuffer(), { headers: req.headers() }).formData()
      const file = data.get('file')
      stored = { name: file.name, bytes: Buffer.from(await file.arrayBuffer()) }
      return route.fulfill({ status: 204 })
    }
    if (u.pathname.endsWith('/contracts') && req.method() === 'POST') {
      registered = req.postDataJSON()
      return route.fulfill({ json: { contractId: 'test' } })
    }
    return route.fulfill({ status: 404, json: {} })
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  try {
    await page.goto(origin + '/#/upload')
    const table = kind === 'table' ? await partyTable() : undefined
    const isPhoto = kind === 'photo' || kind === 'unlabeled'
    const { photo, pdf } = table ? { pdf: table.file } : await fixtures(page, kind === 'unlabeled')
    const count = isPhoto || table ? 1 : 2
    await page
      .getByTestId('file-input')
      .setInputFiles(isPhoto ? photo : kind === 'multi' ? [photo, photo] : pdf)
    await page.getByText('모두 동의하기', { exact: true }).click()
    for (let i = 0; i < 2; i++) await button('확인').click()
    await button('분석 시작하기').click()
    if (kind === 'registry') {
      await checkRegistry(page, button, photo)
      assert.equal(grant, undefined)
      assert.equal(stored, undefined)
      assert.equal(registered, undefined)
      assert.deepEqual(outside, [])
      assert.deepEqual(errors, [])
      console.log('OK', width, kind)
      return
    }
    if (kind === 'pdf' || table) await button('임대차계약서 가리기').click()
    for (let i = 0; i < count; i++) {
      await page.getByText(i + 1 + ' / ' + count + '쪽', { exact: true }).waitFor()
      await page.locator('.photo-mask__page canvas').waitFor()
      await page
        .locator('.sheet')
        .evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
      const labels = await page.getByLabel('가린 곳 선택').locator('option').allTextContents()
      console.log(kind, i + 1, labels.join(' / '))
      if (output && kind === 'pdf' && i === 0)
        keep(
          'sample-scan.png',
          Buffer.from(
            await page
              .locator('.photo-mask__page canvas')
              .evaluate((c) => c.toDataURL().split(',')[1]),
            'base64',
          ),
        )
      keep(kind + '-edit-' + i + '.png', await page.screenshot())
      if (table) {
        await checkTable(page, table.fields)
        assert.equal(grant, undefined)
        assert.deepEqual(outside, [])
        assert.deepEqual(errors, [])
        console.log('OK', width, kind)
        return
      }
      assert.ok(
        labels.some((s) => s.includes('주민등록번호')) &&
          labels.some((s) => s.includes('전화번호')),
        'missing ID or phone',
      )
      if (kind !== 'pdf' || i === 0) {
        for (const field of ['이름', '주소', '계좌번호', '서명', '도장'])
          assert.ok(
            labels.some((s) => s.includes(field)),
            field + ' missing',
          )
      }
      assert.ok(await page.locator('.sheet').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
      if (i === 0) {
        const editor = page.locator('.photo-mask__page')
        await editor.focus()
        await page.keyboard.press('Home')
        await page.keyboard.press('Enter')
        await page.keyboard.press('ArrowRight')
        await page.keyboard.press('ArrowDown')
        await page.keyboard.press('Enter')
        await button('한 단계 되돌리기').click()
        const size = await editor.boundingBox()
        for (const [x, y] of [
          [0.76, 0.1],
          [0.86, 0.15],
        ]) {
          await editor.click({ position: { x: x * size.width, y: y * size.height } })
        }
      }
      const next = button(i === count - 1 ? '전송 전 미리보기' : '다음 쪽 확인하기')
      assert.equal(await next.isEnabled(), false)
      await page.locator('.masking__confirm').click()
      await next.click()
    }
    for (let i = 0; i < count; i++) {
      await page.getByRole('dialog', { name: '전송할 사본 확인' }).waitFor()
      await page.getByText(i + 1 + ' / ' + count + '쪽', { exact: true }).waitFor()
      const canvas = page.locator('.review__copy canvas')
      await canvas.waitFor()
      await page
        .locator('.sheet')
        .evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
      assert.equal(grant, undefined)
      const next = button(i === count - 1 ? '가린 파일 올리기' : '다음 쪽 보기')
      const notice = page.getByText('서명과 도장은 꼭 직접 확인해 주세요', { exact: true })
      for (const item of [notice, next]) {
        const box = await item.boundingBox()
        assert.ok(
          box && box.y >= 0 && box.y + box.height <= height,
          'confirmation outside viewport',
        )
      }
      const stats = await canvas.evaluate(
        (c, { digital, manual }) => {
          const ctx = c.getContext('2d')
          function dark(x, y) {
            const [r, g, b] = ctx.getImageData(
              Math.floor(c.width * x),
              Math.floor(c.height * y),
              1,
              1,
            ).data
            return r + g + b < 100
          }
          const samples = digital
            ? [
                ['주민등록번호', 0.18, 0.422],
                ['전화번호', 0.18, 0.561],
              ]
            : [
                ['이름', 0.438, 560 / 1580],
                ['주민등록번호', 0.438, 700 / 1580],
                ['전화번호', 0.438, 840 / 1580],
                ['주소', 0.438, 980 / 1580],
                ['계좌번호', 0.438, 1120 / 1580],
                ['서명란 이름', 0.438, 1260 / 1580],
                ['도장', 1190 / 1400, 1380 / 1580],
                ['펜 서명', 900 / 1400, 1270 / 1580],
                ['서명란 이름 왼쪽', 545 / 1400, 1260 / 1580],
                ['서명란 이름 오른쪽', 660 / 1400, 1260 / 1580],
              ]
          if (manual) samples.push(['수동 가리기', 0.81, 0.125])
          // 짙은 글자 획이 한 점만 우연히 덮어도 통과하는 오류를 막는다.
          const signerCovered =
            digital ||
            ctx
              .getImageData(
                Math.floor((c.width * 540) / 1400),
                Math.floor((c.height * 1240) / 1580),
                Math.ceil((c.width * 134) / 1400),
                Math.ceil((c.height * 48) / 1580),
              )
              .data.every((v, index) => index % 4 === 3 || v < 30)
          const heading = ctx.getImageData(
            Math.round(c.width * 0.12),
            Math.round(c.height * 0.04),
            Math.round(c.width * 0.24),
            Math.round(c.height * 0.05),
          )
          return {
            signerCovered,
            hasTitle: !digital || heading.data.some((channel) => channel < 80),
            missed: samples.flatMap(([field, x, y]) => (dark(x, y) ? [] : [field])),
            moneyVisible: !dark(0.51, 253 / 1580) && !dark(0.51, 395 / 1580),
          }
        },
        { digital: kind === 'pdf' && i === 1, manual: i === 0 },
      )
      assert.deepEqual(
        stats,
        { missed: [], moneyVisible: true, hasTitle: true, signerCovered: true },
        `${kind} ${i + 1}쪽 검사 실패 ${JSON.stringify(stats)}`,
      )
      keep(kind + '-preview-' + i + '.png', await page.screenshot())
      await next.click()
    }
    await page.waitForURL('**/#/analysis/test')
    assert.equal(registered.files.length, 1)
    assert.ok(!JSON.stringify(grant).includes('SOURCE_MARKER'))
    assert.equal(stored.name, grant.displayName)
    assert.equal(grant.checksumSha256, createHash('sha256').update(stored.bytes).digest('base64'))
    assert.equal(grant.fileSizeBytes, stored.bytes.length)
    assert.ok(!stored.bytes.equals(photo.buffer) && !stored.bytes.equals(pdf.buffer))
    assert.ok(!stored.bytes.includes(Buffer.from('SOURCE_MARKER')))
    if (count === 2) {
      const doc = await PDFDocument.load(stored.bytes)
      assert.equal(doc.getPageCount(), 2)
      assert.equal(doc.getTitle(), undefined)
      assert.equal(grant.fileType, 'application/pdf')
    } else assert.equal(grant.fileType, 'image/png')
    keep(kind + '-' + stored.name, stored.bytes)
    assert.deepEqual(outside, [])
    assert.deepEqual(errors, [])
    console.log('OK', width, kind, stored.name, stored.bytes.length, 'bytes')
  } catch (err) {
    console.log(
      'diagnostic',
      errors,
      assets,
      await page
        .locator('.sheet')
        .innerText({ timeout: 1000 })
        .catch(() => '-'),
    )
    keep(kind + '-failure.png', await page.screenshot())
    throw err
  } finally {
    await page.close()
  }
}

try {
  await run('registry', 390, 844)
  await run('table', 1360, 940)
  await run('photo', 390, 844)
  // 항목명이 보이지 않는 경우에도 사진의 서명란 이름을 전송 사본에서 가려야 한다.
  await run('unlabeled', 390, 844)
  await run('pdf', 1360, 940)
  await run('multi', 390, 844)
} finally {
  await browser.close()
  server.httpServer.close()
}
