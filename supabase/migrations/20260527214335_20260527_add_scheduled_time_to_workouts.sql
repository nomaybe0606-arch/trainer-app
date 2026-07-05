/*
  # Add scheduled_time to workouts

  Adds a time component to workouts for hourly scheduling.

  1. New Columns
    - `workouts.scheduled_time` (time) - Time of day for the workout (e.g., 11:00)
  
  2. Notes
    - Allows scheduling clients at specific hours like 11:00, 12:00
    - Defaults to null for backward compatibility
*/

ALTER TABLE workouts ADD COLUMN IF NOT EXISTS scheduled_time time;
