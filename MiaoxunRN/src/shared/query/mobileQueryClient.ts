import { QueryClient } from '@tanstack/react-query';

export const mobileQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // HTTP polling still works when only the realtime socket is down.
      networkMode: 'always',
      gcTime: 0,
      retry: false,
      refetchOnReconnect: false,
      refetchOnWindowFocus: false,
    },
    mutations: {
      networkMode: 'always',
    },
  },
});

mobileQueryClient.setQueryDefaults(['session'], { gcTime: Infinity });
