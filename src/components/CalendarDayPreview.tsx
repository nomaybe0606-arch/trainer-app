import HoldPreviewShell from './HoldPreviewShell';
import { calendarWorkoutStatus, calendarWorkoutTime, type CalendarWorkoutSummary } from '../lib/calendarDayPreview';
import type { CalendarDayPreviewState } from '../lib/useCalendarDayPreview';

export default function CalendarDayPreview({preview,id,workouts,loading,error,language}: {
  preview:CalendarDayPreviewState|null;id:string;workouts:CalendarWorkoutSummary[];loading:boolean;error:boolean;language:string;
}) {
  if(!preview)return null;
  const english=language==='en';
  const title=new Date(`${preview.date}T00:00:00`).toLocaleDateString(english?'en-US':'ru-RU',{weekday:'short',day:'numeric',month:'long',year:'numeric'});
  return <HoldPreviewShell title={title} anchor={preview.anchor} id={id}
    overflowHint={english?'Select the date to see the full list':'Полный список — по нажатию на дату'}>
    {loading?<p className="cf-calendar-preview-message">{english?'Loading…':'Загружаем…'}</p>
      :error&&!workouts.length?<p className="cf-calendar-preview-message">{english?'Unable to load workouts':'Не удалось загрузить тренировки'}</p>
      :!workouts.length?<p className="cf-calendar-preview-message">{english?'No workouts':'Нет тренировок'}</p>
      :<ul>{workouts.map(workout=>{
        const time=calendarWorkoutTime(workout.scheduled_time),status=calendarWorkoutStatus(workout.status,language);
        return <li key={workout.id} data-preview-workout={workout.id}>
          <p className="cf-calendar-preview-client" data-no-translate>{workout.client?[workout.client.first_name,workout.client.last_name].filter(Boolean).join(' '):english?'Client':'Клиент'}</p>
          {workout.name?.trim()&&<p className="cf-calendar-preview-name" data-no-translate>{workout.name}</p>}
          {(time||status)&&<p className="cf-calendar-preview-meta">{time&&<time>{time}</time>}{time&&status?' · ':''}{status&&<span className="cf-calendar-preview-status" data-status={workout.status}>{status}</span>}</p>}
        </li>;
      })}</ul>}
    {error&&workouts.length>0&&<p className="cf-calendar-preview-message">{english?'Data may be out of date':'Данные могли устареть'}</p>}
  </HoldPreviewShell>;
}
