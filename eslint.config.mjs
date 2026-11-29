import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', '.local-preview/**/*']
  },
  firebaseRulesPlugin.configs['flat/recommended']
];
