module.exports = {
  preset: '@react-native/jest-preset',
  setupFiles: [
    './jest.setup.js',
    'react-native-gesture-handler/jest-setup/disableRootViewCheck.js',
  ],
  // Load the JS implementations of Reanimated and Worklets under Jest.
  resolver: 'react-native-reanimated/jest/resolver',
  // Let React's async work flush even while a test controls timeout timers.
  fakeTimers: {
    doNotFake: ['setImmediate', 'clearImmediate'],
  },
  // Match Metro's runtime resolution for contracts imported from ../shared.
  modulePaths: ['<rootDir>/node_modules'],
  moduleNameMapper: {
    '\\.(glb|gltf|html|ktx)$': '<rootDir>/__mocks__/assetMock.js',
  },
  // Transform React Native libraries that ship ESM for Jest (CommonJS).
  transformIgnorePatterns: [
    'node_modules/(?!(react-native|@react-native|react-native-gesture-handler|react-native-screens|@react-navigation|@shopify/flash-list|react-native-safe-area-context|react-native-keyboard-controller|react-native-reanimated|react-native-worklets)/)',
  ],
};
