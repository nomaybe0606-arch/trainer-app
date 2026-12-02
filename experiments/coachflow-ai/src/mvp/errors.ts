/** Keep technical parser/schema/storage details on the server; chat gets actionable messages. */
export function localUserError(error:unknown):string{
 const message=error instanceof Error?error.message:'';
 if(error instanceof Error&&error.name==='LunaLocked')return message;
 if(error instanceof Error&&error.name==='DefiniteDomainRejection')return 'База отклонила сохранение тренировки; эта запись не создана. Программа сохранена в чате. Её можно сохранить повторно без новой генерации.';
 if(/^(?:Тестовая техническая ошибка|Mock поддерживает|Luna |Провайдер |Укажите |Уточните |Проверьте |Диалог |Карточка |Требуется |Недостаточно |Для |Сохранение |Сообщение |Оценка |Метод |Клиент )/u.test(message))return message;
 if(/Unknown exercise\/client/.test(message))return 'В ответе модели есть упражнение, которого нет в разрешённом каталоге. Эта программа не сохранена. Уточните доступные упражнения или попросите другой вариант; исходная задача сохранена.';
 if(/Compact target outside scope/.test(message))return 'Ответ модели относится к неподтверждённой цели. Программа не применена; уточните клиента, исходная задача сохранена.';
 if(/Historical claims|Invented conversation history/.test(message))return 'В ответе есть неподтверждённое утверждение об истории клиента. Ответ не применён, записи не изменены и AI-кредиты не списаны. Можно уточнить вопрос вручную; обращения к модели автоматически не повторяются.';
 if(/Invalid Luna command schema|Unexpected workflow|Invalid controlled tool|Incomplete command|JSON/.test(message))return 'Не удалось проверить формат ответа помощника. Новые записи по этому ответу не созданы, AI-кредиты не списаны. Повтор возможен только вручную и потребует нового обращения к модели.';
 if(error instanceof Error&&(/Abort|Timeout/.test(error.name)||/Timeweb request failed|Unknown real request charge/.test(message)))return 'Ответ модели не подтверждён. Автоматического повторного обращения не было; финансовый резерв сохранён до проверки стоимости.';
 return 'Не удалось подтвердить выполнение этой части команды. Сохранённые действия указаны отдельно; остальные не подтверждены. Автоматического повтора и повторного списания AI-кредитов не было.';
}

/** Built from durable status, never inferred from the model's success prose. */
export function recoveredFailure(stage:'planning'|'operations',error:string|undefined,progress:readonly {message:string;success?:boolean}[],uncertain:boolean,budgetAvailable=true){
 const canRetry=stage==='planning'&&!uncertain&&budgetAvailable;
 const explanation=error&&/Проверьте состояние запроса|генерация не списана/iu.test(error)?'Сохранённый ответ этой отправки не был применён.':error;
 return{canRetry,failureSummary:[explanation??'Обработка прервана.',stage==='planning'?'По этой отправке записи клиентов и тренировок не выполнялись.':progress.length?'Подтверждённые результаты действий:\n'+progress.map(p=>p.message).join('\n'):'Успешные действия не подтверждены. Запрос автоматически не выполняется повторно.',uncertain?'Стоимость или запись не подтверждены. Автоматическое повторение заблокировано; новый запрос не устранит эту неопределённость.':!budgetAvailable?'Достигнут согласованный финансовый лимит. Новое обращение к модели не будет отправлено.':canRetry?'После уточнения можно отправить сообщение вручную. Это будет новое платное обращение к модели.':'Повтор всей команды не выполняется: уже сохранённые действия могут дублироваться. Продолжайте только с невыполненной части.'].join('\n\n')};
}
