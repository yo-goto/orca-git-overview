import { spawn, type ExecFileOptions } from 'node:child_process';

import { checkOperation, operationSignal, trackProcess } from './operations';

/** A separate process group lets cancellation stop hooks and transports as well as git. */
export const run = (
  file: string,
  args: readonly string[],
  options: ExecFileOptions = {},
): Promise<{ stdout: string; stderr: string }> => {
  checkOperation();
  const signal = operationSignal();
  return trackProcess(
    new Promise((resolve, reject) => {
      const child = spawn(file, args, {
        cwd: options.cwd,
        env: options.env,
        detached: process.platform !== 'win32',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const out: Buffer[] = [];
      const err: Buffer[] = [];
      let bytes = 0;
      let failure: Error | undefined;
      let force: ReturnType<typeof setTimeout> | undefined;
      const kill = (killSignal: NodeJS.Signals = 'SIGKILL'): void => {
        if (child.pid === undefined) return;
        try {
          if (process.platform === 'win32') {
            spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
          } else process.kill(-child.pid, killSignal);
        } catch (e) {
          failure ??= e instanceof Error ? e : new Error(String(e));
        }
      };
      const abort = (): void => {
        failure = new Error('repository trust revoked');
        kill('SIGTERM');
        force = setTimeout(() => kill(), 1000);
      };
      signal?.addEventListener('abort', abort, { once: true });
      if (signal?.aborted === true) abort();
      const timer =
        options.timeout !== undefined && options.timeout !== 0
          ? setTimeout(() => {
              failure = new Error('command timed out');
              kill();
            }, options.timeout)
          : undefined;
      const collect = (chunks: Buffer[], chunk: Buffer): void => {
        chunks.push(chunk);
        bytes += chunk.length;
        if (bytes > (options.maxBuffer ?? 8 << 20)) {
          failure = Object.assign(new Error('command output too large'), { code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' });
          kill();
        }
      };
      child.stdout.on('data', (chunk: Buffer) => collect(out, chunk));
      child.stderr.on('data', (chunk: Buffer) => collect(err, chunk));
      child.on('error', (e) => {
        failure = e;
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        clearTimeout(force);
        if (signal?.aborted === true) kill();
        signal?.removeEventListener('abort', abort);
        const stdout = Buffer.concat(out).toString();
        const stderr = Buffer.concat(err).toString();
        if (failure || code !== 0)
          reject(
            Object.assign(failure ?? new Error(stderr || `command exited ${code}`), {
              ...(failure ? {} : { code }),
              stdout,
              stderr,
            }),
          );
        else resolve({ stdout, stderr });
      });
    }),
  );
};
