# 집사 · 프론트엔드

원룸 계약서를 찍어 올리면 내 부담이 되는 조건과 집주인에게 물어볼 질문을 정리해 주는 서비스 **집사**의 웹 프론트엔드입니다.

> 현재 단계: 계약서 등록 · 분석 결과 화면 UI 구현. 분석 API가 없어 결과는 **목데이터**로 표시합니다.

## 기술 스택

| 구분           | 사용                                                                |
| -------------- | ------------------------------------------------------------------- |
| UI             | React 19, TypeScript (strict)                                       |
| 빌드·개발 서버 | Vite                                                                |
| 테스트         | Vitest, Testing Library                                             |
| 품질           | ESLint (jsx-a11y 포함), Prettier                                    |
| 디자인 시스템  | [`docs/toss.md`](docs/toss.md) (TDS 기반)                           |
| 디자인 하네스  | [`docs/design-harness.md`](docs/design-harness.md) (집사 화면 규칙) |

## 시작하기

Node.js 22 이상이 필요합니다.

```sh
npm install                    # scripts/setup.sh 가 자동 실행돼 git 훅을 켭니다
cp .env.example .env.local     # VITE_API_TARGET 에 백엔드 주소 입력
npm run dev                    # http://localhost:5173
```

- `http://localhost:5173/#/` : 계약서 등록
- `http://localhost:5173/#/result` : 분석 결과

## 명령어

| 명령             | 설명                                                       |
| ---------------- | ---------------------------------------------------------- |
| `npm run dev`    | 개발 서버                                                  |
| `npm run build`  | 타입 검사 후 프로덕션 빌드 (`dist/`)                       |
| `npm run test`   | 테스트                                                     |
| `npm run check`  | 포맷 · 린트 · 타입 · 디자인 규칙 · 토큰 · 테스트 전체 검사 |
| `npm run tokens` | `docs/toss.md` 에서 `src/styles/tokens.css` 재생성         |

`npm run check` 는 push 전 훅과 CI에서도 실행됩니다. 통과해야 올릴 수 있습니다.

## 폴더 구조

```
docs/
  toss.md              디자인 시스템 문서 (색·간격·라운드 토큰의 원본)
  design-harness.md    집사 화면 규칙 (화면 틀·탭바·상태 화면·배지·문구)
scripts/               토큰 생성, 디자인 규칙 검사, git 훅 설정
src/
  assets/brand/        로고 (logo.png, logo-symbol.png, 원본은 source/)
  api/                 백엔드 API 호출 (client.ts, health.ts)
  components/          공통 컴포넌트 — Name.tsx / Name.css / Name.test.tsx
  data/                화면 데이터 타입과 목데이터
  screens/             화면 단위 컴포넌트 (UploadScreen, ResultScreen)
  styles/              tokens.css(자동 생성) · typography.css · global.css
  App.tsx              화면 전환 (임시 해시 라우팅)
.githooks/  .github/   커밋·push 훅, CI
AGENTS.md              코딩 에이전트용 작업 규칙 (CLAUDE.md 는 이 파일을 불러옴)
```

## 백엔드 연결

백엔드(Spring Boot)는 [`backend`](https://github.com/professioNULL-presoma/backend) 레포에 있습니다.

- 백엔드에 CORS 설정이 없어서 개발 중에는 Vite 프록시를 씁니다. 화면에서 `/api/*` 로 요청하면 `VITE_API_TARGET` 서버의 `/*` 로 전달됩니다. (예: `/api/health` → `/health`)
- 서버 주소는 `.env.local` 에만 둡니다. 이 파일은 커밋되지 않습니다.
- 개발 모드에서는 화면 구석에 서버 연결 상태가 표시됩니다.

### 사진과 PDF에서 개인정보 가리기

일반 빌드와 `upload-demo` 모두 원본 전송을 차단합니다. 로그인 후 계약서 등록에서 가상 사진이나 가상 PDF를 선택하고 동의하면, 업로드 요청 전에 이 기기에서 문서를 확인합니다. 새로 등록하거나 다시 올릴 때 같은 절차를 거칩니다.

- **임대차계약서**는 JPEG·PNG 사진 또는 PDF 한 건을 받습니다. 스캔 PDF와 글자가 있는 PDF를 지원합니다. Tesseract.js가 브라우저에서 인식한 글자와 위치를 사용합니다. PDF는 PDF.js로 한 쪽씩 그려서 처리하며 가로 텍스트 좌표도 보조로 씁니다.
- 주민등록번호·전화번호 패턴, 항목명이 붙은 성명·개인 주소·계좌·서명, 붉은 도장이나 파란 펜처럼 보이는 영역을 찾아 가립니다. 잘못 가린 곳은 선택해 해제하고, 빠진 곳은 대각선 양 끝을 차례로 눌러 추가하세요. 키보드로는 방향키와 Enter를 씁니다. 흐릿하거나 기울어진 글자, 표, 손글씨와 항목명이 없는 개인정보 등을 놓칠 수 있습니다. 자동 인식 실패나 결과가 없는 쪽도 직접 확인해야 합니다.
- 모든 쪽을 확인하면 가림 처리를 픽셀에 반영합니다. 한 장은 새 PNG로, 여러 장이나 PDF는 이미지로만 구성한 새 PDF 한 건으로 만듭니다. 마지막 미리보기에서 실제로 전송할 사본을 한 쪽씩 확인합니다. 취소하거나 사본 생성에 실패하면 업로드하지 않습니다. 문서에 남은 정보는 사본과 이후 OCR 결과에도 남을 수 있습니다.
- **등기부**는 글자를 선택할 수 있는 PDF만 지원합니다. 표제부·갑구·을구에서 허용된 항목만 확인한 뒤 새 텍스트 PDF로 기기에 저장합니다. 계약서 등록·다시 올리기 API로 보내지 않습니다. 스캔·혼합 문서나 지원하지 않는 권리 형식은 사본을 만들지 않습니다. PDF에 쓰는 나눔고딕의 [라이선스](public/NanumGothic-LICENSE.txt)를 함께 배포합니다.
- 최대 20쪽, 원본 한 건과 최종 사본 각각 최대 20,000,000바이트, 사진 한 장당 최대 2,400만 화소입니다. 브라우저가 만든 계약서 사본의 이름과 SHA-256 체크섬으로 기존 업로드 권한을 발급받습니다.
- 워커·언어 데이터·인식 엔진은 빌드 시 `dist/ocr/`에, PDF용 한글 문자표와 이미지 디코더 등은 `dist/pdf/`에 복사됩니다. 두 경로를 앱과 함께 배포해야 합니다. 문서나 인식한 원문을 마스킹용 외부 OCR 서비스에 전송하지 않습니다.

### 등기부 사본에서 남기는 정보

- 독립된 열람일 행은 날짜만 남기고 시각은 제외합니다. 날짜가 서로 다르면 전송을 보류합니다. 근저당의 공동담보 표시는 남기되 소재지와 명칭은 옮기지 않습니다.

- `src/masking/registry.ts`는 순위·목적·접수일·참조 순위와 허용된 금액으로 새 문서를 만듭니다. 성명, 주민번호, 원문 주소와 자유 서술은 보존하지 않습니다. 생성할 PDF의 텍스트에 주민번호 형식이 남는 경우 중단합니다.
- 갑구의 민간임대주택등기와 을구의 건물 한정 부기는 구분합니다. 부기는 원래 순위와 부기 순위가 일치해야 하며 날짜에 끼어든 열람용 표시만 제거합니다.
- 근저당권변경에서 기존 설정 순위가 확인되고 채무자·계약인수 표시와 금액 변경이 없는 사실을 함께 확인하면 두 표시만 남깁니다. 앞서 확인한 채권최고액은 AI에서 유지합니다.
- 주택임차권은 임차보증금과 채권최고액을 구별합니다. 보증금이 누락되거나 서로 충돌하면 임차권과 접수일만 남겨 AI가 금액을 미확인으로 처리하도록 합니다. 미반환액과 최초 보증금이 명시적으로 구별되면 미반환액만 남깁니다.
- 지원 범위는 순위와 목적을 행 단위로 분리할 수 있는 텍스트 문서입니다. 원본 표의 줄바꿈을 모두 복원하지 못하므로 해석이 모호한 사본은 사용자 확인에 앞서 중단합니다.

### 가상 계약서와 등기부로 검증

`npm run check`로 전체 검사를 실행합니다. Chrome이 설치된 환경에서 `npm run test:masking`을 실행하면 임시 빌드를 로컬에서 열고 가상 사진, 스캔·텍스트 혼합 PDF, 여러 사진의 처리와 전송 파일을 확인합니다. 두 사람 표에서 항목명과 값을 구분하는지, 등기부 처리 실패 후 파일을 다시 선택할 수 있는지, 등기부 사본이 업로드 없이 저장되는지도 확인합니다. OCR은 실제로 실행하고 백엔드·S3 요청은 브라우저 테스트에서 가로챕니다. `MASKING_OUTPUT`을 지정하면 해당 폴더에 합성 문서, 사본과 화면을 저장합니다. 실제 계약서를 테스트에 사용하지 마세요.

## 디자인 규칙

- 색·간격·라운드·그림자는 `var(--color-*)`, `var(--space-*)`, `var(--radius-*)`, `var(--shadow-*)` 토큰만 씁니다. 코드에 hex, `rgb()`, `oklch()` 를 직접 쓰면 `npm run check:design` 에서 실패합니다.
- `src/styles/tokens.css` 는 직접 고치지 않습니다. `docs/toss.md` 의 frontmatter를 고치고 `npm run tokens` 를 실행합니다.
- 글자 크기는 `typography.css` 의 `.t-h3`, `.t-body-2` 같은 클래스를 씁니다. 금액에는 `.tabular` 를 붙입니다.
- 문구는 해요체, 금액은 `1,000만원` 형식으로 씁니다.
- 화면 구성·탭바·상태 화면·배지 규칙은 [`docs/design-harness.md`](docs/design-harness.md)를 따릅니다. 화면 작업 전에 먼저 읽습니다.
- 디자인 시안: 피그마 `집사 - 와이어프레임` 파일의 `화면 · toss.md` 섹션

## 브랜치·PR·커밋 규칙

팀 공통 규칙은 [harness/CONVENTION.md](https://github.com/professioNULL-presoma/harness/blob/dev/CONVENTION.md)를 따릅니다. 요약:

```
기능 브랜치 ──(PR, Squash)──▶ dev ──(배포 PR, Merge commit)──▶ main
```

- `dev`(기본 브랜치)와 `main`은 직접 push할 수 없습니다. PR과 승인 1명이 필요합니다.
- 이슈를 먼저 만들고, 브랜치는 `dev`에서 `<타입>/<이슈번호>-<설명>`으로 만듭니다. 예: `feat/3-history-screen`
- PR base는 `dev`, 본문에 `Closes #번호`. 리뷰어는 채민(1순위), 예준(2순위)입니다.
- PR 제목이 `dev`에 남는 커밋 메시지가 됩니다: `<타입>: <무엇을 했는지> (#이슈번호)`
  - 타입: `feat` `fix` `refactor` `test` `docs` `infra` `chore` `style`

```sh
git switch dev && git pull
git switch -c feat/3-history-screen
git push -u origin feat/3-history-screen   # GitHub에서 base: dev 로 PR
```

### 이 레포의 git 훅

- 각자 자기 git 계정(`user.name`, `user.email`)으로 커밋합니다.
- AI 도구를 작성자나 공동 작성자로 적지 않습니다. `commit-msg` 훅이 AI `Co-authored-by`와 "Generated with" 줄을 자동으로 지우고, push 전 훅과 CI가 한 번 더 확인합니다. 사람 공동 작성자는 그대로 둡니다.
- 포맷팅과 push 전 검사(`npm run check`)는 `.githooks/`가 처리합니다. 훅은 `npm install` 때 자동으로 켜집니다.

## 남은 작업

- [ ] ERD·분석 API 확정 후 실제 데이터 연결 (`src/data/analysisResult.ts` 타입 기준)
- [ ] 질문 목록 · 전체 항목 · 약관 · 분석 중 · 오류 화면
- [ ] 라우터 도입, Pretendard 웹폰트 적용
- [ ] 배포 (백엔드 CORS·HTTPS 필요)
