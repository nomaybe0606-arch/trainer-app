import {
  assertTrainerIdentityCurrent,
  captureTrainerIdentity,
  removeTrainerIdentityScopedStorage,
  supabase,
  writeTrainerIdentityScopedStorage,
} from './supabase';
import type { TrainerIdentitySnapshot } from './sessionIsolation';
import {clientMeasurementSummary} from './clientMeasurementSummary';

export interface ClientMeasurement {
  id: string;
  client_id?: string;
  measured_at: string;
  weight: number | null;
  chest: number | null;
  waist: number | null;
  hips: number | null;
  biceps: number | null;
  thigh: number | null;
  calf: number | null;
  notes: string;
  created_at?: string;
}

export interface ClientMeasurementInput {
  measured_at: string;
  weight: number | null;
  chest: number | null;
  waist: number | null;
  hips: number | null;
  biceps: number | null;
  thigh: number | null;
  calf: number | null;
  notes: string;
}

const MEASUREMENTS_TABLE_KEY = 'coachflowUseClientMeasurementsTable';
const localMeasurementsKey = (trainerId: string, clientId: string) =>
  `coachflowClientMeasurements:${trainerId}:${clientId}`;
const measurementsCacheKey = (trainerId: string, clientId: string) =>
  `coachflowClientMeasurementsCache:${trainerId}:${clientId}`;
let measurementsTableAvailable: boolean | null = null;

export const clientMeasurementsQueryKey = (trainerId: string, clientId: string) =>
  ['measurements', trainerId, clientId] as const;

const isMissingMeasurementsTable = (error: unknown) => {
  const code = (error as { code?: string } | null)?.code;
  const message = ((error as { message?: string } | null)?.message ?? '').toLowerCase();
  return code === 'PGRST205' || code === '42P01' ||
    message.includes("could not find the table 'public.client_measurements'") ||
    message.includes('relation "client_measurements" does not exist');
};

const sortMeasurements = (measurements: ClientMeasurement[]) =>
  [...measurements].sort((a, b) => {
    const dateCompare = b.measured_at.localeCompare(a.measured_at);
    if (dateCompare !== 0) return dateCompare;
    return (b.created_at ?? '').localeCompare(a.created_at ?? '');
  });

function loadStoredMeasurements(key: string) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? sortMeasurements(JSON.parse(raw) as ClientMeasurement[]) : [];
  } catch {
    return [];
  }
}

const loadLocalMeasurements = (identity: TrainerIdentitySnapshot, clientId: string) => {
  assertTrainerIdentityCurrent(identity);
  return loadStoredMeasurements(localMeasurementsKey(identity.trainerId, clientId));
};

const loadCachedMeasurements = (identity: TrainerIdentitySnapshot, clientId: string) => {
  assertTrainerIdentityCurrent(identity);
  return loadStoredMeasurements(measurementsCacheKey(identity.trainerId, clientId));
};

function saveLocalMeasurements(
  identity: TrainerIdentitySnapshot,
  clientId: string,
  measurements: ClientMeasurement[],
) {
  assertTrainerIdentityCurrent(identity);
  writeTrainerIdentityScopedStorage(
    identity,
    localMeasurementsKey(identity.trainerId, clientId),
    JSON.stringify(sortMeasurements(measurements)),
  );
}

function saveCachedMeasurements(
  identity: TrainerIdentitySnapshot,
  clientId: string,
  measurements: ClientMeasurement[],
) {
  assertTrainerIdentityCurrent(identity);
  writeTrainerIdentityScopedStorage(
    identity,
    measurementsCacheKey(identity.trainerId, clientId),
    JSON.stringify(sortMeasurements(measurements)),
  );
}

function saveMeasurementLocally(
  identity: TrainerIdentitySnapshot,
  clientId: string,
  measurement: ClientMeasurementInput,
  measurementId?: string | null,
) {
  const measurements = loadLocalMeasurements(identity, clientId);
  const now = new Date().toISOString();
  const nextMeasurement: ClientMeasurement = {
    id: measurementId ?? crypto.randomUUID(),
    client_id: clientId,
    measured_at: measurement.measured_at,
    weight: measurement.weight,
    chest: measurement.chest,
    waist: measurement.waist,
    hips: measurement.hips,
    biceps: measurement.biceps,
    thigh: measurement.thigh,
    calf: measurement.calf,
    notes: measurement.notes.trim(),
    created_at: measurements.find(item => item.id === measurementId)?.created_at ?? now,
  };
  const next = measurementId
    ? measurements.map(item => item.id === measurementId ? nextMeasurement : item)
    : [nextMeasurement, ...measurements];
  const sorted = sortMeasurements(next);
  saveLocalMeasurements(identity, clientId, sorted);
  return sorted;
}

const measurementPayload = (measurement: ClientMeasurement) => ({
  id: measurement.id,
  client_id: measurement.client_id,
  measured_at: measurement.measured_at,
  weight: measurement.weight,
  chest: measurement.chest,
  waist: measurement.waist,
  hips: measurement.hips,
  biceps: measurement.biceps,
  thigh: measurement.thigh,
  calf: measurement.calf,
  notes: measurement.notes,
  created_at: measurement.created_at,
});

const saveMeasurementsTableAvailability = (
  identity: TrainerIdentitySnapshot,
  available: boolean,
) => {
  assertTrainerIdentityCurrent(identity);
  measurementsTableAvailable = available;
  writeTrainerIdentityScopedStorage(identity, MEASUREMENTS_TABLE_KEY, String(available));
};

async function migrateLocalMeasurements(
  identity: TrainerIdentitySnapshot,
  clientId: string,
  remoteMeasurements: ClientMeasurement[],
) {
  const localMeasurements = loadLocalMeasurements(identity, clientId);
  if (localMeasurements.length === 0) {
    const sorted = sortMeasurements(remoteMeasurements);
    saveCachedMeasurements(identity, clientId, sorted);
    return sorted;
  }

  const remoteIds = new Set(remoteMeasurements.map(measurement => measurement.id));
  const missingLocalMeasurements = localMeasurements.filter(measurement => !remoteIds.has(measurement.id));
  if (missingLocalMeasurements.length === 0) {
    removeTrainerIdentityScopedStorage(
      identity,
      localMeasurementsKey(identity.trainerId, clientId),
    );
    const sorted = sortMeasurements(remoteMeasurements);
    saveCachedMeasurements(identity, clientId, sorted);
    return sorted;
  }

  const { data, error } = await supabase
    .from('client_measurements')
    .upsert(missingLocalMeasurements.map(measurement => measurementPayload({ ...measurement, client_id: clientId })), { onConflict: 'id' })
    .select('*');

  assertTrainerIdentityCurrent(identity);
  if (error) {
    console.error('Migrate local measurements error:', error);
    const combined = sortMeasurements([
      ...remoteMeasurements,
      ...missingLocalMeasurements.filter(measurement => !remoteIds.has(measurement.id)),
    ]);
    saveCachedMeasurements(identity, clientId, combined);
    return combined;
  }

  removeTrainerIdentityScopedStorage(
    identity,
    localMeasurementsKey(identity.trainerId, clientId),
  );
  const uploaded = (data as ClientMeasurement[]) ?? missingLocalMeasurements;
  const combined = sortMeasurements([...remoteMeasurements, ...uploaded]);
  saveCachedMeasurements(identity, clientId, combined);
  return combined;
}

async function updateClientMeasurementSummary(
  identity: TrainerIdentitySnapshot,
  clientId: string,
  latest: ClientMeasurement | undefined,
) {
  assertTrainerIdentityCurrent(identity);
  const { data: updatedClient, error } = await supabase.from('clients').update(clientMeasurementSummary(latest)).eq('id', clientId).eq('trainer_id', identity.trainerId).select('id').maybeSingle();

  assertTrainerIdentityCurrent(identity);
  if (error) throw error;
  if (!updatedClient) throw new Error('Client unavailable');
}

async function loadClientMeasurementsForIdentity(
  identity: TrainerIdentitySnapshot,
  clientId: string,
) {
  assertTrainerIdentityCurrent(identity);
  if (measurementsTableAvailable === false) return loadLocalMeasurements(identity, clientId);

  const { data, error } = await supabase
    .from('client_measurements')
    .select('*')
    .eq('client_id', clientId)
    .order('measured_at', { ascending: false })
    .order('created_at', { ascending: false });

  assertTrainerIdentityCurrent(identity);
  if (error) {
    if (isMissingMeasurementsTable(error)) {
      saveMeasurementsTableAvailability(identity, false);
      return loadLocalMeasurements(identity, clientId);
    }
    const cached = loadCachedMeasurements(identity, clientId);
    const pendingLocal = loadLocalMeasurements(identity, clientId);
    if (cached.length > 0 || pendingLocal.length > 0) {
      const byId = new Map([...cached, ...pendingLocal].map(measurement => [measurement.id, measurement]));
      return sortMeasurements([...byId.values()]);
    }
    throw error;
  }

  saveMeasurementsTableAvailability(identity, true);
  return migrateLocalMeasurements(identity, clientId, (data as ClientMeasurement[]) ?? []);
}

export async function loadClientMeasurements(clientId: string) {
  return loadClientMeasurementsForIdentity(captureTrainerIdentity(), clientId);
}

async function saveClientMeasurementForIdentity(
  identity: TrainerIdentitySnapshot,
  clientId: string,
  measurement: ClientMeasurementInput,
  measurementId?: string | null,
) {
  assertTrainerIdentityCurrent(identity);
  if (measurementsTableAvailable === false) {
    const sorted = saveMeasurementLocally(identity, clientId, measurement, measurementId);
    await updateClientMeasurementSummary(identity, clientId, sorted[0]);
    return sorted;
  }

  const payload = {
    client_id: clientId,
    measured_at: measurement.measured_at,
    weight: measurement.weight,
    chest: measurement.chest,
    waist: measurement.waist,
    hips: measurement.hips,
    biceps: measurement.biceps,
    thigh: measurement.thigh,
    calf: measurement.calf,
    notes: measurement.notes.trim(),
  };

  const { data: savedMeasurement, error } = measurementId
    ? await supabase.from('client_measurements').upsert({ id: measurementId, ...payload }, { onConflict: 'id' }).select('*').single()
    : await supabase.from('client_measurements').insert(payload).select('*').single();

  assertTrainerIdentityCurrent(identity);
  if (error) {
    if (isMissingMeasurementsTable(error)) {
      saveMeasurementsTableAvailability(identity, false);
      const sorted = saveMeasurementLocally(identity, clientId, measurement, measurementId);
      await updateClientMeasurementSummary(identity, clientId, sorted[0]);
      return sorted;
    }
    throw error;
  }

  saveMeasurementsTableAvailability(identity, true);
  const cached = loadCachedMeasurements(identity, clientId)
    .filter(measurementItem => measurementItem.id !== savedMeasurement.id);
  saveCachedMeasurements(identity, clientId, [savedMeasurement as ClientMeasurement, ...cached]);
  return syncClientMeasurementSummaryForIdentity(identity, clientId);
}

export async function saveClientMeasurement(
  clientId: string,
  measurement: ClientMeasurementInput,
  measurementId?: string | null,
) {
  return saveClientMeasurementForIdentity(
    captureTrainerIdentity(),
    clientId,
    measurement,
    measurementId,
  );
}

async function deleteClientMeasurementForIdentity(
  identity: TrainerIdentitySnapshot,
  clientId: string,
  measurementId: string,
) {
  assertTrainerIdentityCurrent(identity);
  if (measurementsTableAvailable === false) {
    const remaining = loadLocalMeasurements(identity, clientId)
      .filter(item => item.id !== measurementId);
    saveLocalMeasurements(identity, clientId, remaining);
    await updateClientMeasurementSummary(identity, clientId, remaining[0]);
    return remaining;
  }

  const { error } = await supabase.from('client_measurements')
    .delete()
    .eq('id', measurementId)
    .eq('client_id', clientId);

  assertTrainerIdentityCurrent(identity);
  if (error) {
    if (isMissingMeasurementsTable(error)) {
      saveMeasurementsTableAvailability(identity, false);
      const remaining = loadLocalMeasurements(identity, clientId)
        .filter(item => item.id !== measurementId);
      saveLocalMeasurements(identity, clientId, remaining);
      await updateClientMeasurementSummary(identity, clientId, remaining[0]);
      return remaining;
    }
    throw error;
  }

  saveMeasurementsTableAvailability(identity, true);
  saveCachedMeasurements(
    identity,
    clientId,
    loadCachedMeasurements(identity, clientId)
      .filter(measurement => measurement.id !== measurementId),
  );
  return syncClientMeasurementSummaryForIdentity(identity, clientId);
}

export async function deleteClientMeasurement(clientId: string, measurementId: string) {
  return deleteClientMeasurementForIdentity(
    captureTrainerIdentity(),
    clientId,
    measurementId,
  );
}

async function syncClientMeasurementSummaryForIdentity(
  identity: TrainerIdentitySnapshot,
  clientId: string,
) {
  const measurements = await loadClientMeasurementsForIdentity(identity, clientId);
  await updateClientMeasurementSummary(identity, clientId, measurements[0]);
  return measurements;
}

export async function syncClientMeasurementSummary(clientId: string) {
  return syncClientMeasurementSummaryForIdentity(captureTrainerIdentity(), clientId);
}

export async function saveClientData(
  clientId: string,
  data: { weight: number | null; goal: string; limitations: string },
  latestMeasurement?: ClientMeasurement | null,
) {
  const identity = captureTrainerIdentity();
  const { data: updatedClient, error } = await supabase.from('clients').update({
    goal: data.goal.trim(),
    limitations: data.limitations.trim(),
  }).eq('id', clientId).eq('trainer_id', identity.trainerId).select('id').maybeSingle();

  assertTrainerIdentityCurrent(identity);
  if (error) throw error;

  if (!updatedClient) throw new Error('Client unavailable');
  const previousWeight = latestMeasurement?.weight ?? null;
  if (data.weight !== previousWeight) {
    return saveClientMeasurementForIdentity(identity, clientId, {
      measured_at: new Date().toISOString().split('T')[0],
      weight: data.weight,
      chest: latestMeasurement?.chest ?? null,
      waist: latestMeasurement?.waist ?? null,
      hips: latestMeasurement?.hips ?? null,
      biceps: latestMeasurement?.biceps ?? null,
      thigh: latestMeasurement?.thigh ?? null,
      calf: latestMeasurement?.calf ?? null,
      notes: latestMeasurement?.notes ?? '',
    });
  }

  return syncClientMeasurementSummaryForIdentity(identity, clientId);
}
