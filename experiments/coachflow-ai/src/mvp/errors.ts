/** Keep technical parser/schema/storage details on the server; chat gets actionable messages. */
export function localUserError(error:unknown):string{
 const message=error instanceof Error?error.message:'';
 if(error instanceof Error&&error.name==='LunaLocked')return message;
 if(/^(?:Тестовая техническая ошибка|Mock поддерживает|Luna |Провайдер |Укажите |Уточните |Проверьте |Диалог |Карточка |Требуется |Недостаточно |Для |Сохранение |Сообщение |Оценка |Метод |Клиент )/u.test(message))return message;
 return 'Не удалось подготовить или сохранить полный результат. Кредиты за неудачную генерацию не списаны. Проверьте состояние запроса перед повторной отправкой.';
}
