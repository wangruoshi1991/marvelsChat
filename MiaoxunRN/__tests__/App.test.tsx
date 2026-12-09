/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';
import { appNavigation } from '../__fixtures__/appNavigation';

test('renders correctly', async () => {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<App />);
  });
  expect(appNavigation(renderer).getCurrentRoute()?.name).toBe('Root');
  await ReactTestRenderer.act(async () => {
    renderer?.unmount();
  });
});
