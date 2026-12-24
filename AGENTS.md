# 작업 규칙 (코딩 에이전트용)

이 레포에서 코딩 에이전트(Claude Code 등)가 따르는 규칙이다. 사람도 같은 규칙을 따른다.

Stack: React 19 + TypeScript (strict) + Vite + Vitest + Testing Library. Package manager: npm.

## 화면 작업 전에 읽을 것

1. [`docs/design-harness.md`](docs/design-harness.md): 집사 화면 구성·내비게이션·상태 화면·배지·문구 규칙. **화면 작업은 이 문서의 "작업 순서"를 따른다.**
2. [`docs/toss.md`](docs/toss.md): 시각 언어(TDS). Do's and Don'ts와 쓰려는 컴포넌트 절을 읽는다.

두 문서가 다르면 `design-harness.md`가 우선한다.

## 디자인 토큰

- `src/styles/tokens.css`는 `docs/toss.md` frontmatter에서 만들어진다. 직접 고치지 않는다. toss.md를 고친 뒤 `npm run tokens`를 실행한다.
- `var(--color-*)`, `var(--space-*)`, `var(--radius-*)`, `var(--shadow-*)`만 쓴다. `tokens.css` 밖에서 hex, `rgb()`, `oklch()`를 쓰면 `npm run check:design`이 실패한다.
- 글자는 `typography.css`의 `.t-*` 클래스를 쓴다 (Pretendard).

## 코드 규칙

- 공통 컴포넌트는 `src/components/`에 `Name.tsx`, `Name.css`, `Name.test.tsx` 세 파일로 둔다. 화면은 `src/screens/`에 같은 방식으로 둔다.
- `any`를 쓰지 않는다. 접근성을 기본으로 한다 (eslint jsx-a11y). 테스트는 역할과 이름으로 찾는다.
- 브랜드 파일(로고)은 `src/assets/brand/`에 둔다.

## 끝내기 전에

`npm run check`(포맷·린트·타입·디자인 규칙·토큰·테스트)를 통과해야 작업이 끝난 것이다. 같은 명령이 push 전 훅과 CI에서도 돈다.

## 커밋

- 커밋 작성자는 작업한 사람 본인의 git 계정이다.
- AI 도구를 작성자로 올리지 않는다: AI 이름의 `Co-authored-by:` 줄, "Generated with ..." 줄, PR 본문·코드 머리말의 AI 표시를 넣지 않는다. 사람 공동 작성자는 괜찮다.
- `user.name`, `user.email`, `GIT_AUTHOR_*`, `GIT_COMMITTER_*`를 바꾸지 않는다. `--author`, `--no-verify`, `-c user.*`를 쓰지 않는다.
- 이 규칙은 `.githooks/`(로컬, `npm install` 때 `scripts/setup.sh`가 켬)와 `.github/workflows/ci.yml`(서버)에서 검사한다.
- 사용자가 요청할 때만 커밋하거나 push한다.
