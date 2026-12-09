import React from 'react';
import { AppNavigator } from './AppNavigator';
import { MobileQueryProvider } from './shared/query/MobileQueryProvider';

export default function App(): React.JSX.Element {
  return (
    <MobileQueryProvider>
      <AppNavigator />
    </MobileQueryProvider>
  );
}
