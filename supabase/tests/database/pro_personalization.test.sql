BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(9);

INSERT INTO auth.users(id, email, raw_user_meta_data) VALUES
  ('fabc0000-0000-4000-8000-000000000001','personalization-a@coachflow.test','{}'::jsonb),
  ('fabc0000-0000-4000-8000-000000000002','personalization-b@coachflow.test','{}'::jsonb);
INSERT INTO public.clients(id, trainer_id, first_name) VALUES
  ('fabc0000-1000-4000-8000-000000000001','fabc0000-0000-4000-8000-000000000001','A'),
  ('fabc0000-1000-4000-8000-000000000002','fabc0000-0000-4000-8000-000000000002','B');

SELECT is((SELECT color_label FROM public.clients WHERE id='fabc0000-1000-4000-8000-000000000001'), NULL::text, 'new client color defaults to null');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = 'fabc0000-0000-4000-8000-000000000001';
SET LOCAL request.jwt.claims = '{"sub":"fabc0000-0000-4000-8000-000000000001","role":"authenticated"}';
UPDATE public.clients SET color_label='olive' WHERE id='fabc0000-1000-4000-8000-000000000001';
SELECT is((SELECT color_label FROM public.clients WHERE id='fabc0000-1000-4000-8000-000000000001'), 'olive', 'own client color persists');
SELECT throws_ok($$UPDATE public.clients SET color_label='invalid' WHERE id='fabc0000-1000-4000-8000-000000000001'$$, '23514', NULL, 'invalid color is rejected');
UPDATE public.clients SET color_label='rose' WHERE id='fabc0000-1000-4000-8000-000000000002';
SELECT is((SELECT count(*)::int FROM public.clients WHERE id='fabc0000-1000-4000-8000-000000000002'), 0, 'other trainer client is invisible');

INSERT INTO public.trainer_favorite_exercises(trainer_id, exercise_id)
VALUES ('fabc0000-0000-4000-8000-000000000001','22222222-2222-2222-2222-222222222201');
SELECT is((SELECT count(*)::int FROM public.trainer_favorite_exercises), 1, 'trainer can add favorite');

SET LOCAL request.jwt.claim.sub = 'fabc0000-0000-4000-8000-000000000002';
SET LOCAL request.jwt.claims = '{"sub":"fabc0000-0000-4000-8000-000000000002","role":"authenticated"}';
SELECT is((SELECT color_label FROM public.clients WHERE id='fabc0000-1000-4000-8000-000000000002'), NULL::text, 'other trainer could not recolor client B');
SELECT is((SELECT count(*)::int FROM public.trainer_favorite_exercises), 0, 'favorite is isolated from other trainer');
DELETE FROM public.trainer_favorite_exercises WHERE exercise_id='22222222-2222-2222-2222-222222222201';
SELECT is((SELECT count(*)::int FROM public.trainer_favorite_exercises), 0, 'other trainer cannot observe favorite after delete attempt');

SET LOCAL request.jwt.claim.sub = 'fabc0000-0000-4000-8000-000000000001';
SET LOCAL request.jwt.claims = '{"sub":"fabc0000-0000-4000-8000-000000000001","role":"authenticated"}';
SELECT is((SELECT count(*)::int FROM public.trainer_favorite_exercises), 1, 'other trainer did not delete favorite');
SELECT * FROM finish();
ROLLBACK;
