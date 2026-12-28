import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** A stand-in for a voice: about 1.4 seconds of sound, then quiet. Chrome plays it as the microphone, over and over. */
export function speechFile(): string {
  const file = path.join(os.tmpdir(), 'sartha-e2e-speech.wav');
  const rate = 16000;
  const quietFirst = 0.8;
  const speech = 1.4;
  const seconds = 6;
  const samples = rate * seconds;
  const data = Buffer.alloc(44 + samples * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(36 + samples * 2, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(rate, 24);
  data.writeUInt32LE(rate * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i += 1) {
    const t = i / rate;
    const on = t > quietFirst && t < quietFirst + speech;
    const value = on ? 0.35 * Math.sin(2 * Math.PI * 170 * t) + 0.2 * Math.sin(2 * Math.PI * 510 * t) + 0.1 * Math.sin(2 * Math.PI * 1190 * t) : 0;
    data.writeInt16LE(Math.round(value * 32767), 44 + i * 2);
  }
  fs.writeFileSync(file, data);
  return file;
}
