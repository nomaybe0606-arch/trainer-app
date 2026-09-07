import { getTrainerId, supabase } from './supabase';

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
const localMeasurementsKey = (clientId: string) => `coachflowClientMeasurements:${getTrainerId()}:${clientId}`;
const measurementsCacheKey = (clientId: string) => `coachflowClientMeasurementsCache:${getTrainerId()}:${clientId}`;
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

const loadLocalMeasurements = (clientId: string) => loadStoredMeasurements(localMeasurementsKey(clientId));
const loadCachedMeasurements = (clientId: string) => loadStoredMeasurements(measurementsCacheKey(clientId));

function saveLocalMeasurements(clientId: string, measurements: ClientMeasurement[]) {
  localStorage.setItem(localMeasurementsKey(clientId), JSON.stringify(sortMeasurements(measurements)));
}

function saveCachedMeasurements(clientId: string, measurements: ClientMeasurement[]) {
  localStorage.setItem(measurementsCacheKey(clientId), JSON.stringify(sortMeasurements(measurements)));
}

function saveMeasurementLocally(
  clientId: string,
  measurement: ClientMeasurementInput,
  measurementId?: string | null,
) {
  const measurements = loadLocalMeasurements(clientId);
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
  saveLocalMeasurements(clientId, sorted);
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

async function migrateLocalMeasurements(
  clientId: string,
  remoteMeasurements: ClientMeasurement[],
) {
  const localMeasurements = loadLocalMeasurements(clientId);
  if (localMeasurements.length === 0) {
    const sorted = sortMeasurements(remoteMeasurements);
    saveCachedMeasurements(clientId, sorted);
    return sorted;
  }

  const remoteIds = new Set(remoteMeasurements.map(measurement => measurement.id));
  const missingLocalMeasurements = localMeasurements.filter(measurement => !remoteIds.has(measurement.id));
  if (missingLocalMeasurements.length === 0) {
    localStorage.removeItem(localMeasurementsKey(clientId));
    const sorted = sortMeasurements(remoteMeasurements);
    saveCachedMeasurements(clientId, sorted);
    return sorted;
  }

  const { data, error } = await supabase
    .from('client_measurements')
    .upsert(missingLocalMeasurements.map(measurement => measurementPayload({ ...measurement, client_id: clientId })), { onConflict: 'id' })
    .select('*');

  if (error) {
    console.error('Migrate local measurements error:', error);
    const combined = sortMeasurements([
      ...remoteMeasurements,
      ...missingLocalMeasurements.filter(measurement => !remoteIds.has(measurement.id)),
    ]);
    saveCachedMeasurements(clientId, combined);
    return combined;
  }

  localStorage.removeItem(localMeasurementsKey(clientId));
  const uploaded = (data as ClientMeasurement[]) ?? missingLocalMeasurements;
  const combined = sortMeasurements([...remoteMeasurements, ...uploaded]);
  saveCachedMeasurements(clientId, combined);
  return combined;
}

async function updateClientMeasurementSummary(clientId: string, latest: ClientMeasurement | undefined) {
  const { error } = await supabase.from('clients').update({
    weight: latest?.weight ?? null,
    measurement_notes: latest?.notes ?? '',
  }).eq('id', clientId).eq('trainer_id', getTrainerId());

  if (error) throw error;
}

export async function loadClientMeasurements(clientId: string) {
  if (measurementsTableAvailable === false) return loadLocalMeasurements(clientId);

  const { data, error } = await supabase
    .from('client_measurements')
    .select('*')
    .eq('client_id', clientId)
    .order('measured_at', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) {
    if (isMissingMeasurementsTable(error)) {
      measurementsTableAvailable = false;
      localStorage.setItem(MEASUREMENTS_TABLE_KEY, 'false');
      return loadLocalMeasurements(clientId);
    }
    const cached = loadCachedMeasurements(clientId);
    const pendingLocal = loadLocalMeasurements(clientId);
    if (cached.length > 0 || pendingLocal.length > 0) {
      const byId = new Map([...cached, ...pendingLocal].map(measurement => [measurement.id, measurement]));
      return sortMeasurements([...byId.values()]);
    }
    throw error;
  }

  measurementsTableAvailable = true;
  localStorage.setItem(MEASUREMENTS_TABLE_KEY, 'true');
  return migrateLocalMeasurements(clientId, (data as ClientMeasurement[]) ?? []);
}

export async function saveClientMeasurement(
  clientId: string,
  measurement: ClientMeasurementInput,
  measurementId?: string | null
) {
  if (measurementsTableAvailable === false) {
    const sorted = saveMeasurementLocally(clientId, measurement, measurementId);
    await updateClientMeasurementSummary(clientId, sorted[0]);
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

  if (error) {
    if (isMissingMeasurementsTable(error)) {
      measurementsTableAvailable = false;
      localStorage.setItem(MEASUREMENTS_TABLE_KEY, 'false');
      const sorted = saveMeasurementLocally(clientId, measurement, measurementId);
      await updateClientMeasurementSummary(clientId, sorted[0]);
      return sorted;
    }
    throw error;
  }

  measurementsTableAvailable = true;
  localStorage.setItem(MEASUREMENTS_TABLE_KEY, 'true');
  const cached = loadCachedMeasurements(clientId).filter(measurement => measurement.id !== savedMeasurement.id);
  saveCachedMeasurements(clientId, [savedMeasurement as ClientMeasurement, ...cached]);
  return syncClientMeasurementSummary(clientId);
}

export async function deleteClientMeasurement(clientId: string, measurementId: string) {
  if (measurementsTableAvailable === false) {
    const remaining = loadLocalMeasurements(clientId).filter(item => item.id !== measurementId);
    saveLocalMeasurements(clientId, remaining);
    await updateClientMeasurementSummary(clientId, remaining[0]);
    return remaining;
  }

  const { error } = await supabase.from('client_measurements').delete().eq('id', measurementId).eq('client_id', clientId);
  if (error) {
    if (isMissingMeasurementsTable(error)) {
      measurementsTableAvailable = false;
      localStorage.setItem(MEASUREMENTS_TABLE_KEY, 'false');
      const remaining = loadLocalMeasurements(clientId).filter(item => item.id !== measurementId);
      saveLocalMeasurements(clientId, remaining);
      await updateClientMeasurementSummary(clientId, remaining[0]);
      return remaining;
    }
    throw error;
  }

  measurementsTableAvailable = true;
  localStorage.setItem(MEASUREMENTS_TABLE_KEY, 'true');
  saveCachedMeasurements(
    clientId,
    loadCachedMeasurements(clientId).filter(measurement => measurement.id !== measurementId),
  );
  return syncClientMeasurementSummary(clientId);
}

export async function syncClientMeasurementSummary(clientId: string) {
  const measurements = await loadClientMeasurements(clientId);
  await updateClientMeasurementSummary(clientId, measurements[0]);
  return measurements;
}

export async function saveClientData(
  clientId: string,
  data: { weight: number | null; goal: string; limitations: string },
  latestMeasurement?: ClientMeasurement | null
) {
  const { error } = await supabase.from('clients').update({
    goal: data.goal.trim(),
    limitations: data.limitations.trim(),
  }).eq('id', clientId).eq('trainer_id', getTrainerId());

  if (error) throw error;

  const previousWeight = latestMeasurement?.weight ?? null;
  if (data.weight !== previousWeight) {
    return saveClientMeasurement(clientId, {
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

  return syncClientMeasurementSummary(clientId);
}
