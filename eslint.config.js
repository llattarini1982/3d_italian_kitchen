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
    files: ['src/three/**', 'src/webar/**'],
    rules: { 'react/no-unknown-property': 'off' },
  },
  {
    // The WebAR stage moves three.js objects 60 times a second. They are mutable by design and never drive React output.
    files: ['src/webar/{Stage,Effects,Chef}.tsx'],
    rules: { 'react-hooks/immutability': 'off' },
  },
]);
