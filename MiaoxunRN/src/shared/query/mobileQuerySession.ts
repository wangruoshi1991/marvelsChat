import { mobileQueryClient } from './mobileQueryClient';

let nextScope = 0;

export function createMobileQueryScope() {
  return ++nextScope;
}

export function mobileSessionQueryKey(
  scope: number,
  ...parts: readonly unknown[]
) {
  return ['session', scope, ...parts] as const;
}

export function retireMobileQueryScope(scope: number) {
  const filter = { queryKey: mobileSessionQueryKey(scope) };
  mobileQueryClient.cancelQueries(filter);
  mobileQueryClient.removeQueries(filter);
}
