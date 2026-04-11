import { argon2id } from 'hash-wasm';

type Challenge = {
  challengeId: string;
  seed: string;
  salt: string;
  difficulty: number;
  memoryKiB: number;
  timeCost: number;
  parallelism: number;
  expiresAt: string;
};

type StartMessage = {
  type: 'start';
  challenge: Challenge;
  throttleMs: number;
  progressEvery: number;
  workerId: number;
};

function leadingZeros(hex: string): number {
  let count = 0;
  for (const char of hex) {
    if (char === '0') count += 1;
    else break;
  }
  return count;
}

function hexToBytes(hex: string): Uint8Array {
  const normalized = hex.trim();
  const bytes = new Uint8Array(normalized.length / 2);

  for (let index = 0; index < normalized.length; index += 2) {
    bytes[index / 2] = Number.parseInt(normalized.slice(index, index + 2), 16);
  }

  return bytes;
}

function randomNonce() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function sleep(ms: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

self.onmessage = async (event: MessageEvent<StartMessage>) => {
  if (event.data.type !== 'start') return;

  const { challenge, throttleMs, progressEvery, workerId } = event.data;
  let attempts = 0;
  const startedAt = Date.now();

  try {
    while (Date.now() < new Date(challenge.expiresAt).getTime()) {
      attempts += 1;
      const nonce = randomNonce();
      const hashHex = await argon2id({
        password: `${challenge.seed}:${nonce}`,
        salt: hexToBytes(challenge.salt),
        iterations: challenge.timeCost,
        memorySize: challenge.memoryKiB,
        parallelism: challenge.parallelism,
        hashLength: 32,
        outputType: 'hex'
      });

      if (attempts % progressEvery === 0) {
        self.postMessage({ type: 'progress', attempts, hash: hashHex, workerId });
      }

      if (leadingZeros(hashHex) >= challenge.difficulty) {
        self.postMessage({ type: 'done', nonce, hash: hashHex, attempts, durationMs: Date.now() - startedAt, workerId });
        return;
      }

      if (throttleMs > 0) {
        await sleep(throttleMs);
      }
    }

    self.postMessage({ type: 'error', message: '挑战过期，请重新获取', workerId });
  } catch (error) {
    self.postMessage({ type: 'error', message: (error as Error).message, workerId });
  }
};
