-- Add client_id column to workout_templates
ALTER TABLE workout_templates ADD COLUMN IF NOT EXISTS client_id uuid REFERENCES clients(id) ON DELETE SET NULL;

-- Fix global templates: set category='global' for all is_global=true templates
UPDATE workout_templates SET category = 'global' WHERE is_global = true;

-- Fix existing trainer templates that were saved with wrong category
UPDATE workout_templates SET category = 'trainer' WHERE category = 'Мои шаблоны';

-- RLS policy for the new client_id column (already covered by existing trainer_id policies)
