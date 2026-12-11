/** Limita i lavori asincroni concorrenti; gli altri attendono il turno in ordine di arrivo. */
export const createLimiter = (max: number): (<T>(job: () => Promise<T>) => Promise<T>) => {
  let busy = 0;
  const waiters: Array<() => void> = [];
  return async function limited<T>(job: () => Promise<T>): Promise<T> {
    if (busy >= max) await new Promise<void>((res) => waiters.push(res));
    else busy++;
    try {
      return await job();
    } finally {
      // Passaggio di consegna: lo slot liberato va al primo in attesa senza passare da 0.
      const next = waiters.shift();
      if (next) next();
      else busy--;
    }
  };
};
