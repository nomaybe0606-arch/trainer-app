export interface DatabaseTransaction {
  query<T>(sql: string, parameters?: readonly unknown[]): Promise<readonly T[]>;
  execute(sql: string, parameters?: readonly unknown[]): Promise<void>;
}

export interface DatabasePool {
  transaction<T>(work: (transaction: DatabaseTransaction) => Promise<T>): Promise<T>;
}

/**
 * Every authenticated request must set its verified trainer UUID inside the
 * same transaction that performs domain queries. Never accept this UUID from
 * a request body or retain it on a pooled connection outside the transaction.
 */
export async function withTrainerTransaction<T>(
  pool: DatabasePool,
  verifiedTrainerId: string,
  work: (transaction: DatabaseTransaction) => Promise<T>,
): Promise<T> {
  return pool.transaction(async transaction => {
    await transaction.execute(
      "select set_config('app.user_id', $1, true)",
      [verifiedTrainerId],
    );
    return work(transaction);
  });
}
