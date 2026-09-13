export const validatePasswordChange = (password: string, confirmation: string): string | null => {
  if (!password || !confirmation) return 'Заполните оба поля.';
  if (password.length < 6) return 'Пароль должен содержать не менее 6 символов.';
  if (password !== confirmation) return 'Пароли не совпадают.';
  return null;
};

export const passwordChangeMessage = (error: unknown): string => {
  const code = (error as { code?: string })?.code ?? '';
  const message = (error as { message?: string })?.message?.toLowerCase() ?? '';
  if (/reauth|nonce|recent|current_password/.test(`${code} ${message}`))
    return 'Для смены пароля войдите в аккаунт заново и повторите попытку.';
  if (/weak_password|password.*(short|length|character|weak)/.test(`${code} ${message}`))
    return 'Пароль не соответствует требованиям безопасности аккаунта. Выберите более длинный и сложный пароль.';
  if (/same_password|different from (the )?old/.test(`${code} ${message}`))
    return 'Новый пароль должен отличаться от текущего.';
  if (/session|jwt|not authenticated/.test(`${code} ${message}`))
    return 'Сессия завершилась. Войдите в аккаунт заново.';
  return 'Не удалось изменить пароль. Проверьте подключение и попробуйте ещё раз.';
};

export const createPasswordChangeController = (update: (password: string) => Promise<void>) => {
  let pending = false;
  return {
    get pending() { return pending; },
    async submit(password: string, confirmation: string): Promise<{ ok: boolean; message: string }> {
      if (pending) return { ok: false, message: '' };
      const validation = validatePasswordChange(password, confirmation);
      if (validation) return { ok: false, message: validation };
      pending = true;
      try {
        await update(password);
        return { ok: true, message: 'Пароль изменён' };
      } catch (error) {
        return { ok: false, message: passwordChangeMessage(error) };
      } finally {
        pending = false;
      }
    },
  };
};
