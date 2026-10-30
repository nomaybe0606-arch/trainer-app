export function registrationErrorMessage(error: unknown) {
  const value = error as { message?: string; code?: string; status?: number } | null;
  const message = typeof value?.message === 'string' ? value.message.toLowerCase() : '';
  if (value?.code === 'over_email_send_rate_limit' || message.includes('email rate limit')) {
    return 'Сервис подтверждения почты временно достиг лимита. Оставьте форму открытой и попробуйте позже.';
  }
  if (message.includes('referral service maintenance') || value?.code === 'signup_disabled') {
    return 'Сервис временно обновляется. Оставьте форму открытой и попробуйте позже.';
  }
  if (message.includes('referral service')) return 'Не удалось проверить приглашение. Код сохранён — попробуйте позже.';
  if (message.includes('referral')) return 'Проверьте код приглашения или удалите его для регистрации без приглашения';
  if (message.includes('already') || message.includes('registered') || message.includes('exists')) return 'Аккаунт с таким email уже существует';
  if (message.includes('password')) return 'Пароль не соответствует требованиям безопасности';
  return 'Не удалось создать аккаунт. Проверьте данные и подключение.';
}
