const reactNativeConfig = require('@react-native/eslint-config/flat');
const featureColorBaseline = require('./lint/feature-color-baseline.json');
const { createFeatureColorRule } = require('./lint/featureColorLiterals');

module.exports = [
  {
    ignores: ['android/**', 'ios/**'],
  },
  ...reactNativeConfig,
  {
    files: ['src/features/**/*.{js,jsx,ts,tsx}'],
    plugins: {
      miaoxun: {
        rules: {
          'feature-color-literals': createFeatureColorRule(
            __dirname,
            featureColorBaseline,
          ),
        },
      },
    },
    // When replacing a legacy literal, reduce its count or remove its entry.
    rules: { 'miaoxun/feature-color-literals': 'error' },
  },
  {
    files: ['src/app/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'react-native',
              importNames: ['Modal', 'PanResponder', 'KeyboardAvoidingView'],
              message: 'Use the mobile navigation and interaction components.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['jest.setup.js'],
    languageOptions: {
      globals: {
        jest: 'readonly',
      },
    },
  },
  {
    linterOptions: {
      reportUnusedDisableDirectives: 'error',
    },
  },
];
