import { QueryClientProvider } from '@tanstack/react-query';
import React, { useEffect } from 'react';

import { mobileQueryClient } from './mobileQueryClient';
import { startMobileQueryLifecycle } from './mobileQueryLifecycle';

export function MobileQueryProvider({ children }: React.PropsWithChildren) {
  useEffect(startMobileQueryLifecycle, []);

  return (
    <QueryClientProvider client={mobileQueryClient}>
      {children}
    </QueryClientProvider>
  );
}
