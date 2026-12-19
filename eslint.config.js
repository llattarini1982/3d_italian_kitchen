// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'backend/*'],
  },
  {
    // react-three-fiber JSX props (position, args, ...) are not DOM properties.
    files: ['src/three/**'],
    rules: { 'react/no-unknown-property': 'off' },
  },
]);
