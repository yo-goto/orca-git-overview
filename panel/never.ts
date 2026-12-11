export const assertNever = (x: never): never => {
  throw new Error(`unexpected: ${JSON.stringify(x)}`);
};
