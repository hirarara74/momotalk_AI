import js from '@eslint/js'
import pluginVue from 'eslint-plugin-vue'
import { defineConfigWithVueTs, vueTsConfigs } from '@vue/eslint-config-typescript'
import skipFormatting from 'eslint-config-prettier'
import globals from 'globals'

export default defineConfigWithVueTs(
  { ignores: ['dist/**', 'coverage/**', '.codex/**'] },
  { languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  pluginVue.configs['flat/essential'],
  js.configs.recommended,
  vueTsConfigs.recommended,
  skipFormatting,
  {
    // 新しい推奨セットで増えたルールは旧設定の厳しさに合わせる
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': 'warn',
      'no-useless-assignment': 'off'
    }
  }
)
