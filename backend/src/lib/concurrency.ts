/**
 * Runs `fn` over `items` with at most `limit` calls in flight at once.
 *
 * Dispatch (the call to `fn`) always happens in index order — JS runs each
 * worker synchronously up to its first `await`, so results preserve input
 * order regardless of which call resolves first. Concurrency only affects
 * how many are *in flight*, not the order they were started in.
 */
export function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const current = nextIndex++;
      results[current] = await fn(items[current], current);
    }
  }

  const workerCount = Math.min(limit, items.length);
  const workers = Array.from({ length: workerCount }, () => worker());
  return Promise.all(workers).then(() => results);
}
