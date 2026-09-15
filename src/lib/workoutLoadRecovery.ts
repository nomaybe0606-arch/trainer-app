export const workoutLoadFailureMessage = (online: boolean) => online
  ? 'Не удалось загрузить тренировку. Попробуйте ещё раз.'
  : 'Не удалось загрузить тренировку. Проверьте соединение и попробуйте ещё раз.';
