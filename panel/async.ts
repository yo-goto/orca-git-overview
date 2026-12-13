export const coalesce = (run: () => Promise<void>): (() => Promise<void>) => {
  let running = false;
  let again = false;
  const go = async (): Promise<void> => {
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      await run();
    } finally {
      running = false;
    }
    if (again) {
      again = false;
      await go();
    }
  };
  return go;
};

export const latest = (): (() => () => boolean) => {
  let last = 0;
  return () => {
    const mine = ++last;
    return () => mine === last;
  };
};

export const pool = async <T>(items: readonly T[], size: number, run: (item: T) => Promise<void>): Promise<void> => {
  const queue = [...items];
  const worker = async (): Promise<void> => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await run(item);
  };
  await Promise.all(Array.from({ length: size }, worker));
};
