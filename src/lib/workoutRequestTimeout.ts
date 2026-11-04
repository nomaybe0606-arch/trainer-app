/** Bound workout requests while retaining ambiguous writes for exact-ID replay. */
export async function withWorkoutRequestTimeout<T>(request: (signal: AbortSignal) => PromiseLike<T>, milliseconds = 15_000): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(Object.assign(new Error('Не удалось дождаться ответа. Изменения остаются на устройстве.'), { code: 'CF_NETWORK', status: 0 }));
    }, milliseconds);
  });
  try { return await Promise.race([Promise.resolve(request(controller.signal)), timeout]); }
  finally { clearTimeout(timer); }
}
