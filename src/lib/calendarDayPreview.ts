export interface CalendarWorkoutSummary {
  id: string;
  scheduled_date: string;
  scheduled_time: string | null;
  status: string;
  name: string;
  client_id: string;
  client?: { first_name: string; last_name: string } | null;
}

export const calendarWorkoutsForDate = (workouts: CalendarWorkoutSummary[], date: string) =>
  workouts.filter(workout => workout.scheduled_date === date).sort((a, b) =>
    (a.scheduled_time ?? '99').localeCompare(b.scheduled_time ?? '99') || a.id.localeCompare(b.id));

// A missing time is genuinely unscheduled; explicit midnight remains visible.
export const calendarWorkoutTime = (time: string | null) => time ? time.slice(0, 5) : null;
export const calendarWorkoutStatus = (status: string, language: string) =>
  (language === 'en'
    ? { draft: 'Draft', scheduled: 'Scheduled', completed: 'Completed' }
    : { draft: 'Черновик', scheduled: 'Запланировано', completed: 'Завершена' })[status];
