import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import react from 'eslint-plugin-react'
import hooks from 'eslint-plugin-react-hooks'
import jsxA11y from 'eslint-plugin-jsx-a11y'

export default tseslint.config(
  { ignores: ['dist', 'node_modules', '.agents', '.claude'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  react.configs.flat.recommended,
  react.configs.flat['jsx-runtime'],
  jsxA11y.flatConfigs.recommended,
  {
    plugins: { 'react-hooks': hooks },
    settings: { react: { version: 'detect' } },
    rules: {
      ...hooks.configs.recommended.rules,
      '@typescript-eslint/no-explicit-any': 'error',
      'jsx-a11y/label-has-associated-control': [
        'error',
        { controlComponents: ['Checkbox'], assert: 'either', depth: 3 },
      ],
      // 기본 빌드는 크롬 140 미만에서 PDF를 열지 못한다 (src/masking/pdf.ts). 타입만은 괜찮다.
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'pdfjs-dist',
              message: "Use 'pdfjs-dist/legacy/build/pdf.mjs' (old Chrome/WebView support).",
              allowTypeImports: true,
            },
          ],
          patterns: [
            {
              group: ['pdfjs-dist/build/*'],
              message: "Use 'pdfjs-dist/legacy/build/*' (old Chrome/WebView support).",
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXAttribute[name.name='style'] Literal[value=/#[0-9a-fA-F]{3,8}/]",
          message: 'Use design tokens (var(--color-*)), not raw colors.',
        },
      ],
    },
  },
  {
    files: ['**/*.{js,mjs}'],
    languageOptions: { globals: { process: 'readonly', console: 'readonly' } },
  },
)
