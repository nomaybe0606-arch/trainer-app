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

const shouldUseMeasurementsTable = () =>
  localStorage.getItem(MEASUREMENTS_TABLE_KEY) === 'true' ||
  import.meta.env.VITE_USE_CLIENT_MEASUREMENTS_TABLE === 'true';

const isMissingMeasurementsTable = (error: unknown) => {
  const code = (error as { code?: string } | null)?.code;
  const message = (error as { message?: string } | null)?.message ?? '';
  return code === 'PGRST205' || message.includes('client_measurements');
};

const sortMeasurements = (measurements: ClientMeasurement[]) =>
  [...measurements].sort((a, b) => {
    const dateCompare = b.measured_at.localeCompare(a.measured_at);
    if (dateCompare !== 0) return dateCompare;
    return (b.created_at ?? '').localeCompare(a.created_at ?? '');
  });

function loadLocalMeasurements(clientId: string) {
  try {
    const raw = localStorage.getItem(localMeasurementsKey(clientId));
    return raw ? sortMeasurements(JSON.parse(raw) as ClientMeasurement[]) : [];
  } catch {
    return [];
  }
}

function saveLocalMeasurements(clientId: string, measurements: ClientMeasurement[]) {
  localStorage.setItem(localMeasurementsKey(clientId), JSON.stringify(sortMeasurements(measurements)));
}

async function updateClientMeasurementSummary(clientId: string, latest: ClientMeasurement | undefined) {
  const { error } = await supabase.from('clients').update({
    weight: latest?.weight ?? null,
    measurement_notes: latest?.notes ?? '',
  }).eq('id', clientId).eq('trainer_id', getTrainerId());

  if (error) throw error;
}

export async function loadClientMeasurements(clientId: string) {
  if (!shouldUseMeasurementsTable()) return loadLocalMeasurements(clientId);

  const { data, error } = await supabase
    .from('client_measurements')
    .select('*')
    .eq('client_id', clientId)
    .order('measured_at', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) {
    if (isMissingMeasurementsTable(error)) {
      localStorage.setItem(MEASUREMENTS_TABLE_KEY, 'false');
      return loadLocalMeasurements(clientId);
    }
    throw error;
  }

  return (data as ClientMeasurement[]) ?? [];
}

export async function saveClientMeasurement(
  clientId: string,
  measurement: ClientMeasurementInput,
  measurementId?: string | null
) {
  if (!shouldUseMeasurementsTable()) {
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
    await updateClientMeasurementSummary(clientId, sorted[0]);
    return;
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

  const { error } = measurementId
    ? await supabase.from('client_measurements').update(payload).eq('id', measurementId)
    : await supabase.from('client_measurements').insert(payload);

  if (error) {
    if (isMissingMeasurementsTable(error)) {
      localStorage.setItem(MEASUREMENTS_TABLE_KEY, 'false');
      await saveClientMeasurement(clientId, measurement, measurementId);
      return;
    }
    throw error;
  }

  await syncClientMeasurementSummary(clientId);
}

export async function deleteClientMeasurement(clientId: string, measurementId: string) {
  if (!shouldUseMeasurementsTable()) {
    const remaining = loadLocalMeasurements(clientId).filter(item => item.id !== measurementId);
    saveLocalMeasurements(clientId, remaining);
    await updateClientMeasurementSummary(clientId, remaining[0]);
    return;
  }

  const { error } = await supabase.from('client_measurements').delete().eq('id', measurementId);
  if (error) {
    if (isMissingMeasurementsTable(error)) {
      localStorage.setItem(MEASUREMENTS_TABLE_KEY, 'false');
      await deleteClientMeasurement(clientId, measurementId);
      return;
    }
    throw error;
  }

  await syncClientMeasurementSummary(clientId);
}

export async function syncClientMeasurementSummary(clientId: string) {
  const measurements = await loadClientMeasurements(clientId);
  await updateClientMeasurementSummary(clientId, measurements[0]);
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
    await saveClientMeasurement(clientId, {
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
    return;
  }

  await syncClientMeasurementSummary(clientId);
}
