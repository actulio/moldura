import { resolve } from 'node:path';

export interface Config {
  dataDir: string;
  port: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    dataDir: env.MOLDURA_DATA ? env.MOLDURA_DATA : resolve('data'),
    port: env.PORT ? Number(env.PORT) : 8080,
  };
}
