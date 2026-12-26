import { describe, expect, it } from 'vitest';
import {
  computeRmsLevel,
  downsampleTo16kHz,
  encodePcmToWavBytes,
  resolveSpeakerFromDetectedLanguage,
} from '@/lib/vadRecorder';

describe('vadRecorder WAV encoding & auto-language speaker routing', () => {
  it('computes normalized RMS level cleanly', () => {
    expect(computeRmsLevel(new Float32Array([0, 0, 0, 0]))).toBe(0);
    expect(computeRmsLevel(new Float32Array([0.5, -0.5, 0.5, -0.5]))).toBeCloseTo(0.5, 4);
  });

  it('downsamples 48kHz PCM cleanly to 16kHz', () => {
    const input = new Float32Array(4800);
    for (let i = 0; i < input.length; i += 1) {
      input[i] = Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.25;
    }
    const down = downsampleTo16kHz(input, 48000, 16000);
    expect(down.length).toBe(1600);
  });

  it('writes a valid 16kHz mono PCM RIFF/WAVE header', () => {
    const samples = new Float32Array(1600);
    samples[10] = 0.5;
    samples[11] = -0.5;
    const bytes = encodePcmToWavBytes(samples, 16000);
    expect(bytes.byteLength).toBe(44 + 1600 * 2);

    const ascii = (start: number, len: number) =>
      String.fromCharCode(...bytes.slice(start, start + len));
    expect(ascii(0, 4)).toBe('RIFF');
    expect(ascii(8, 4)).toBe('WAVE');
    expect(ascii(12, 4)).toBe('fmt ');
    expect(ascii(36, 4)).toBe('data');

    const view = new DataView(bytes.buffer);
    expect(view.getUint16(20, true)).toBe(1); // PCM
    expect(view.getUint16(22, true)).toBe(1); // Mono
    expect(view.getUint32(24, true)).toBe(16000); // 16 kHz
    expect(view.getUint16(34, true)).toBe(16); // 16-bit
  });

  it('routes detected language automatically to user vs local speaker', () => {
    // Bengaluru (kn-IN)
    expect(resolveSpeakerFromDetectedLanguage('kn-IN', 'kn-IN')).toBe('local');
    expect(resolveSpeakerFromDetectedLanguage('kn', 'kn-IN')).toBe('local');
    expect(resolveSpeakerFromDetectedLanguage('en-IN', 'kn-IN')).toBe('user');
    expect(resolveSpeakerFromDetectedLanguage('hi-IN', 'kn-IN')).toBe('user');
    expect(resolveSpeakerFromDetectedLanguage('unknown', 'kn-IN')).toBe('user');

    // Chennai (ta-IN)
    expect(resolveSpeakerFromDetectedLanguage('ta-IN', 'ta-IN')).toBe('local');
    expect(resolveSpeakerFromDetectedLanguage('en-IN', 'ta-IN')).toBe('user');

    // Delhi (hi-IN)
    expect(resolveSpeakerFromDetectedLanguage('hi-IN', 'hi-IN')).toBe('local');
    expect(resolveSpeakerFromDetectedLanguage('en-IN', 'hi-IN')).toBe('user');
  });
});
