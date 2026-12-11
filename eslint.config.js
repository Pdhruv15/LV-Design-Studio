import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

// Lint (npm run lint): rules that find real mistakes. Formatting is left to the code's own style.
export default tseslint.config(
  { ignores: ['dist/**', 'dist-cli/**', 'dist-electron/**', 'release/**', 'build/**', 'node_modules/**', 'engines/**', 'electron/cad/**', 'docs/**', '.archify/**', '.claude/worktrees/**', 'tools/assistant-model/.venv/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_' }]
    }
  },
  {
    files: ['src/**/*.{ts,tsx}', 'tests/**/*.ts', '*.ts'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules
    }
  },
  // ELV module boundary (docs/notes/Future development/ELV module boundary - decision - 2026-10-28.md): ELV and LV
  // share the core (types, rooms, exchange contracts, util, ui) and exchange loads only through src/exchange.
  // App.tsx and src/headless wire both together; tests may cross.
  {
    files: ['src/elv/**/*.ts', 'src/components/elv/{Elv,elv}*.{ts,tsx}'],
    ignores: ['**/*.test.*'],
    rules: {
      '@typescript-eslint/no-restricted-imports': ['error', { patterns: [{
        group: ['**/calc/*', '!**/calc/building', '**/model/*', '**/database/*', '**/diagram/*', '**/engines/*', '**/headless/*'],
        message: 'ELV may use only the shared core (types, calc/building, exchange, util, components/ui). Send loads to LV as an exchange package.'
      }] }]
    }
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['**/*.test.*', 'src/elv/**', 'src/components/elv/{Elv,elv}*.{ts,tsx}', 'src/App.tsx', 'src/headless/**'],
    rules: {
      '@typescript-eslint/no-restricted-imports': ['error', { patterns: [{
        group: ['**/elv/*', '!**/components/elv/*', '!./elv/*'], allowTypeImports: true,
        message: 'LV must not use ELV internals. Read accepted ELV loads from src/exchange (acceptedElvLoads); show ELV on a page through src/components/elv.'
      }] }]
    }
  },
  // Design CAD and the SLD tabs can run in their own window (src/components/detached): their code must reach the window and document it is
  // drawn in (useOwnerWindow, useOwnerDocument, or el.ownerDocument.defaultView), never the page's globals, and test
  // elements with the realm-safe checks (isHtmlEl, isEl, ...) instead of instanceof.
  {
    files: ['src/components/cad/**/*.{ts,tsx}', 'src/components/detached/**/*.{ts,tsx}', 'src/components/Ribbon.tsx', 'src/components/MenuButton.tsx', 'src/components/ui.tsx',
      // an SLD tab can run in its own window too
      'src/components/SystemDiagram.tsx', 'src/components/SingleLineDiagram.tsx', 'src/components/BoardSheetView.tsx', 'src/components/EarthingView.tsx', 'src/components/RiserView.tsx',
      'src/components/DiagramResultsBar.tsx', 'src/components/EquipmentPalette.tsx', 'src/components/sld/**/*.{ts,tsx}', 'src/diagram/dragItem.ts', 'src/model/sldMenu.ts'],
    ignores: ['**/*.test.*'],
    rules: {
      'no-restricted-syntax': ['error',
        ...[
          "CallExpression[callee.object.name='window'][callee.property.name=/^(add|remove)EventListener$/]",
          "MemberExpression[object.name='window'][property.name=/^(innerWidth|innerHeight|devicePixelRatio)$/]",
          "MemberExpression[object.name='document'][property.name=/^(body|activeElement|getElementById|querySelector|querySelectorAll|addEventListener|removeEventListener)$/]",
          "BinaryExpression[operator='instanceof'][right.name=/^(HTML\\w*Element|Element|Node|SVG\\w*Element)$/]"
        ].map((selector) => ({ selector, message: 'Design CAD and the SLD tabs can run in their own window: use the owner window or document (src/components/detached/ownerWindow)' }))
      ]
    }
  },
  { files: ['electron/**/*.cjs', 'tests/**/*.cjs', 'scripts/**/*.{js,cjs,mjs}'], languageOptions: { sourceType: 'commonjs', globals: { ...globals.node } }, rules: { '@typescript-eslint/no-require-imports': 'off', 'no-redeclare': ['error', { builtinGlobals: false }] } },
  { files: ['tools/**/*.ts'], languageOptions: { globals: { ...globals.node } } }
);
