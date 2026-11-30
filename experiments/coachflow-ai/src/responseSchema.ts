/** Provider-neutral JSON Schema. Runtime validation also checks catalog, scope and evidence. */
export const RESPONSE_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  type: 'object', additionalProperties: false, required: ['schemaVersion', 'drafts'],
  properties: {
    schemaVersion: { const: 'coachflow.ai/v1' },
    drafts: { type: 'array', minItems: 1, items: { $ref: '#/$defs/draft' } },
  },
  $defs: {
    set: { type: 'object', additionalProperties: false, required: ['weightKg', 'reps', 'seconds'], properties: {
      weightKg: { type: ['number', 'null'], minimum: 0 },
      reps: { type: ['integer', 'null'], minimum: 1, maximum: 200 },
      seconds: { type: ['number', 'null'], exclusiveMinimum: 0, maximum: 3600 },
    } },
    exercise: { type: 'object', additionalProperties: false,
      required: ['exerciseId', 'measurement', 'weightUnit', 'sets', 'restSeconds', 'reasonCode', 'evidenceIds'], properties: {
        exerciseId: { type: 'string' }, measurement: { enum: ['reps', 'time'] }, weightUnit: { enum: ['kg', 'lb'] },
        sets: { type: 'array', minItems: 1, maxItems: 20, items: { $ref: '#/$defs/set' } },
        restSeconds: { type: 'integer', minimum: 0, maximum: 3600 },
        reasonCode: { enum: ['repeat_last_load', 'small_progression', 'reduce_load', 'first_exposure'] },
        evidenceIds: { type: 'array', maxItems: 1, uniqueItems: true, items: { type: 'string' } },
      } },
    draft: { type: 'object', additionalProperties: false, required: ['draftId', 'clientId', 'date', 'exercises'], properties: {
      draftId: { type: 'string' }, clientId: { type: 'string' }, date: { type: 'string', format: 'date' },
      exercises: { type: 'array', minItems: 1, maxItems: 24, items: { $ref: '#/$defs/exercise' } },
    } },
  },
} as const;
