import { useCallback, useEffect } from 'react';
import { apiClient, isAuthSessionError } from '../../services/apiClient';
import { MiaoxunApiError } from '../../services/api/http';
import { tokenStore } from '../../services/tokenStore';
import type { AccountDeletionAttempt, SessionScope } from './useSessionScope';
import type { SessionAgents } from './useSessionAgents';
import type { SessionBootstrap } from './useSessionBootstrap';
import {
  clearLocalSession,
  type SessionLifecycle,
} from './useSessionLifecycle';

export function useSessionAuth(
  scope: SessionScope,
  directory: SessionAgents,
  bootstrapActions: SessionBootstrap,
  lifecycle: SessionLifecycle,
) {
  const {
    token,
    user,
    setIsBusy,
    setIsRestoring,
    setRestoreStatus,
    setErrorMessage,
    setAccountDeletionStatus,
    tokenRef,
    accountDeletionRef,
    sessionVersionRef,
    sessionExpiryPromiseRef,
  } = scope;
  const { agentAccessGenerationRef, agentAccessBlockedRef } = directory;
  const { applyBootstrap } = bootstrapActions;
  const { updateToken, resetAuthenticatedState, expireSession } = lifecycle;

  const restoreSession = useCallback(async () => {
    try {
      const savedToken = await tokenStore.read();
      if (!savedToken) {
        setRestoreStatus('signedOut');
        return;
      }
      const bootstrap = await apiClient.bootstrap(savedToken);
      updateToken(savedToken);
      applyBootstrap(bootstrap);
      setRestoreStatus('authenticated');
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : '登录状态恢复失败。',
      );
      if (isAuthSessionError(error)) {
        await clearLocalSession();
        updateToken('');
        setRestoreStatus('signedOut');
      } else {
        setRestoreStatus('networkError');
      }
    } finally {
      setIsRestoring(false);
    }
  }, [
    applyBootstrap,
    setErrorMessage,
    setIsRestoring,
    setRestoreStatus,
    updateToken,
  ]);

  useEffect(() => {
    restoreSession().catch(() => undefined);
  }, [restoreSession]);

  const signIn = useCallback(
    async (identifier: string, password: string) => {
      setIsBusy(true);
      setErrorMessage(null);
      try {
        await sessionExpiryPromiseRef.current;
        const response = await apiClient.login(identifier, password);
        const bootstrap = await apiClient.bootstrap(response.session.token);
        await tokenStore.save(response.session.token);
        updateToken(response.session.token);
        applyBootstrap(bootstrap);
        setRestoreStatus('authenticated');
      } catch (error) {
        if (isAuthSessionError(error)) {
          await clearLocalSession();
          updateToken('');
          setRestoreStatus('signedOut');
        }
        setErrorMessage(error instanceof Error ? error.message : '登录失败。');
      } finally {
        setIsBusy(false);
      }
    },
    [
      applyBootstrap,
      sessionExpiryPromiseRef,
      setErrorMessage,
      setIsBusy,
      setRestoreStatus,
      updateToken,
    ],
  );

  const signUp = useCallback(
    async (
      contactType: 'email' | 'phone',
      contact: string,
      password: string,
      displayName: string,
    ) => {
      setIsBusy(true);
      setErrorMessage(null);
      let registeredToken = '';
      let tokenSaved = false;
      try {
        await sessionExpiryPromiseRef.current;
        const response = await apiClient.register(
          contactType,
          contact,
          password,
          displayName,
        );
        registeredToken = response.session.token;
        await tokenStore.save(registeredToken);
        tokenSaved = true;
        const bootstrap = await apiClient.bootstrap(response.session.token);
        updateToken(registeredToken);
        applyBootstrap(bootstrap);
        setRestoreStatus('authenticated');
        return response.user;
      } catch (error) {
        if (registeredToken) {
          if (isAuthSessionError(error)) {
            await clearLocalSession();
            setRestoreStatus('signedOut');
            setErrorMessage('账号已创建，但登录状态已失效。请切换到登录。');
          } else if (tokenSaved) {
            setRestoreStatus('networkError');
            setErrorMessage('账号已创建，但资料同步失败。请重试加载。');
          } else {
            setRestoreStatus('signedOut');
            setErrorMessage('账号已创建，但无法保存登录状态。请切换到登录。');
          }
        } else {
          setErrorMessage(
            error instanceof Error ? error.message : '注册失败。',
          );
        }
        throw error;
      } finally {
        setIsBusy(false);
      }
    },
    [
      applyBootstrap,
      sessionExpiryPromiseRef,
      setErrorMessage,
      setIsBusy,
      setRestoreStatus,
      updateToken,
    ],
  );

  const signOut = useCallback(async () => {
    agentAccessGenerationRef.current += 1;
    agentAccessBlockedRef.current = true;
    const currentToken = token;
    try {
      if (currentToken) {
        await apiClient.logout(currentToken).catch(() => undefined);
      }
      await clearLocalSession({ requireTokenClear: true });
      updateToken('');
      resetAuthenticatedState();
      setErrorMessage(null);
      setRestoreStatus('signedOut');
    } finally {
      agentAccessBlockedRef.current = false;
    }
  }, [
    agentAccessBlockedRef,
    agentAccessGenerationRef,
    resetAuthenticatedState,
    setErrorMessage,
    setRestoreStatus,
    token,
    updateToken,
  ]);

  const recheckAccountDeletion = useCallback(async () => {
    const attempt = accountDeletionRef.current;
    if (!attempt || attempt.phase !== 'pending') return;

    attempt.phase = 'checking';
    setAccountDeletionStatus('checking');
    try {
      const response = await apiClient.accountSession(attempt.token);
      if (accountDeletionRef.current !== attempt) return;
      if (response?.user?.id === attempt.userId) {
        accountDeletionRef.current = null;
        setAccountDeletionStatus('session-active');
        return;
      }
    } catch (error) {
      if (accountDeletionRef.current !== attempt) return;
      if (isAuthSessionError(error)) {
        await expireSession(attempt.token);
        return;
      }
    }
    attempt.phase = 'pending';
    setAccountDeletionStatus('pending');
  }, [accountDeletionRef, expireSession, setAccountDeletionStatus]);

  const deleteAccount = useCallback(
    async (password: string): Promise<boolean> => {
      if (!token || tokenRef.current !== token || !user?.id) {
        throw new Error('请先登录。');
      }
      if (accountDeletionRef.current) return false;

      const attempt: AccountDeletionAttempt = {
        token,
        userId: user.id,
        phase: 'submitting',
      };
      const version = sessionVersionRef.current;
      accountDeletionRef.current = attempt;
      agentAccessGenerationRef.current += 1;
      setAccountDeletionStatus('submitting');
      setErrorMessage(null);
      try {
        const receipt = await apiClient.deleteAccount(attempt.token, password);
        if (accountDeletionRef.current !== attempt) return false;
        if (
          receipt?.deleted === true &&
          (receipt.cleanupStatus === 'pending' ||
            receipt.cleanupStatus === 'completed')
        ) {
          await expireSession(attempt.token, true);
          return sessionVersionRef.current === version + 1;
        }
      } catch (error) {
        if (accountDeletionRef.current !== attempt) return false;
        if (
          error instanceof MiaoxunApiError &&
          (error.status === 400 || error.status === 403 || error.status === 429)
        ) {
          accountDeletionRef.current = null;
          setAccountDeletionStatus('idle');
          setErrorMessage(error.message);
          throw error;
        }
      }
      attempt.phase = 'pending';
      setAccountDeletionStatus('pending');
      await recheckAccountDeletion();
      return false;
    },
    [
      accountDeletionRef,
      agentAccessGenerationRef,
      expireSession,
      recheckAccountDeletion,
      sessionVersionRef,
      setAccountDeletionStatus,
      setErrorMessage,
      token,
      tokenRef,
      user?.id,
    ],
  );

  const retryRestoreSession = useCallback(async () => {
    setIsBusy(true);
    setErrorMessage(null);
    try {
      const savedToken = await tokenStore.read();
      if (!savedToken) {
        setRestoreStatus('signedOut');
        return;
      }
      const bootstrap = await apiClient.bootstrap(savedToken);
      updateToken(savedToken);
      applyBootstrap(bootstrap);
      setRestoreStatus('authenticated');
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : '登录状态恢复失败。',
      );
      if (isAuthSessionError(error)) {
        await clearLocalSession();
        updateToken('');
        setRestoreStatus('signedOut');
      } else {
        setRestoreStatus('networkError');
      }
    } finally {
      setIsBusy(false);
    }
  }, [
    applyBootstrap,
    setErrorMessage,
    setIsBusy,
    setRestoreStatus,
    updateToken,
  ]);

  return {
    signIn,
    signUp,
    signOut,
    recheckAccountDeletion,
    deleteAccount,
    retryRestoreSession,
  };
}
