/** Limits concurrent async jobs; the others wait their turn in order of arrival. */
export const createLimiter = (max: number): (<T>(job: () => Promise<T>) => Promise<T>) => {
  let busy = 0;
  const waiters: Array<() => void> = [];
  return async function limited<T>(job: () => Promise<T>): Promise<T> {
    if (busy >= max) await new Promise<void>((res) => waiters.push(res));
    else busy++;
    try {
      return await job();
    } finally {
      // Hand-off: the freed slot goes to the first in the queue without going through 0.
      const next = waiters.shift();
      if (next) next();
      else busy--;
    }
  };
};
