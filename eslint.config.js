import js from '@eslint/js';
import ts from 'typescript-eslint';
import hooks from 'eslint-plugin-react-hooks';
export default ts.config({ ignores: ['integrations/**', 'public/patterngen/**', 'src/vendor/pintr-core/**', 'dist/**', 'dist-server/**', 'node_modules/**', 'test-results/**', 'playwright-report/**'] }, { files: ['scripts/**/*.mjs'], languageOptions: { globals: { console: 'readonly' } } }, js.configs.recommended, ...ts.configs.recommended, { files: ['**/*.{ts,tsx}'], plugins: { 'react-hooks': hooks }, rules: { ...hooks.configs.recommended.rules, '@typescript-eslint/no-explicit-any': 'error' } });
