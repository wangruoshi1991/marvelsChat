import { useCallback } from 'react';
import type { Language } from '../../models/language';
import { appApi } from '../../services/api/appApi';
import { textFor } from '../../shared/i18n';

export function useChangePassword(
  token: string,
  language: Language,
  showToast: (message: string) => void,
) {
  return useCallback(
    async (currentPassword: string, newPassword: string) => {
      await appApi.changePassword(token, currentPassword, newPassword);
      showToast(textFor(language, '密码已修改', 'Password changed'));
    },
    [token, language, showToast],
  );
}
