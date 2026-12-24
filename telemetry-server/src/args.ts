import { DEFAULT_SERVER_PORT } from './shared';

export interface ServerArgs {
  help: boolean;
  live: boolean;
  host: string;
  port: number;
  intervalMs: number;
  /** Explicit recording path; otherwise resolved inside dataDir. */
  file: string | null;
  dataDir: string;
}

export const USAGE = `GPU Doctor telemetry server

Usage: node dist/index.js [options]

  --live              Stream live readings from nvidia-smi (host only, needs an NVIDIA GPU)
  --file <path>       Recording to replay / serve as history (default: <data-dir>/normal_test.csv)
  --data-dir <path>   Folder containing recordings (default: ../data)
  --port <n>          Port (default: ${DEFAULT_SERVER_PORT}, env PORT)
  --host <addr>       Bind address (default: 127.0.0.1, env HOST)
  --interval-ms <n>   Sample interval in ms (default: 1000)
  --help              Show this help
`;

function toPositiveInt(name: string, raw: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error(`${name} must be a positive integer, got "${raw}"`);
  }
  return n;
}

export function parseArgs(argv: readonly string[], defaults: { dataDir: string; env: NodeJS.ProcessEnv }): ServerArgs {
  const args: ServerArgs = {
    help: false,
    live: false,
    host: defaults.env.HOST ?? '127.0.0.1',
    port: defaults.env.PORT ? toPositiveInt('PORT', defaults.env.PORT) : DEFAULT_SERVER_PORT,
    intervalMs: 1000,
    file: null,
    dataDir: defaults.dataDir,
  };
  for (let i = 0; i < argv.length; i++) {
    const [flag, inline] = argv[i].split(/=(.*)/s, 2);
    const value = (): string => {
      const v = inline ?? argv[++i];
      if (v === undefined) {
        throw new Error(`${flag} needs a value`);
      }
      return v;
    };
    switch (flag) {
      case '--help':
      case '-h':
        args.help = true;
        break;
      case '--live':
        args.live = true;
        break;
      case '--file':
        args.file = value();
        break;
      case '--data-dir':
        args.dataDir = value();
        break;
      case '--port':
        args.port = toPositiveInt('--port', value());
        break;
      case '--host':
        args.host = value();
        break;
      case '--interval-ms':
        args.intervalMs = toPositiveInt('--interval-ms', value());
        break;
      default:
        throw new Error(`Unknown option "${argv[i]}". Use --help.`);
    }
  }
  return args;
}
