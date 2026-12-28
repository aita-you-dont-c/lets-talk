import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  computeRmsLevel,
  createLiveMicSession,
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

describe('someone already talking when the microphone comes back', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function listen() {
    vi.useFakeTimers();
    const node = { connect() {}, disconnect() {}, gain: {}, frequencyBinCount: 128, getByteFrequencyData() {} };
    const processor = { ...node, onaudioprocess: null as null | ((event: unknown) => void) };
    class FakeContext {
      state = 'running';
      sampleRate = 48000;
      createMediaStreamSource = () => node;
      createAnalyser = () => node;
      createGain = () => node;
      createScriptProcessor = () => processor;
      close = async () => {};
    }
    const getUserMedia = async () => ({ getTracks: () => [] });
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    vi.stubGlobal('window', { AudioContext: FakeContext });
    const heard = vi.fn();
    const late = vi.fn();
    const session = await createLiveMicSession({ mode: 'hands_free', onUtterance: heard, onMissed: late });
    /** Room noise or a voice, for this long. */
    const play = (loudness: number, ms: number) => {
      for (let t = 0; t < ms; t += 85) {
        vi.advanceTimersByTime(85);
        processor.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(4096).fill(loudness) } });
      }
    };
    return { session, play, heard, late };
  }

  it('hands over a whole sentence', async () => {
    const { session, play, heard, late } = await listen();
    session.setPaused(true);
    session.ignoreOwnVoice();
    play(0.2, 1500);
    session.setPaused(false);
    play(0.001, 800);
    play(0.2, 1500);
    play(0.001, 1500);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(late).not.toHaveBeenCalled();
  });

  it('says so instead of handing over half of one, then hears the next', async () => {
    const { session, play, heard, late } = await listen();
    session.setPaused(true);
    session.ignoreOwnVoice();
    play(0.2, 500);
    session.setPaused(false);
    play(0.2, 1500);
    play(0.001, 1500);
    expect(late).toHaveBeenCalledTimes(1);
    expect(heard).not.toHaveBeenCalled();
    play(0.2, 1500);
    play(0.001, 1500);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('says so when all of it came while the phone was working', async () => {
    const { session, play, heard, late } = await listen();
    play(0.001, 800);
    session.setPaused(true);
    play(0.2, 1500);
    play(0.001, 1500);
    session.setPaused(false);
    expect(late).toHaveBeenCalledTimes(1);
    expect(heard).not.toHaveBeenCalled();
  });

  it('ignores the tail of its own voice', async () => {
    const { session, play, heard, late } = await listen();
    session.setPaused(true);
    session.setPaused(false);
    play(0.1, 200);
    play(0.001, 1500);
    expect(heard).not.toHaveBeenCalled();
    expect(late).not.toHaveBeenCalled();
  });

  it('uses fast 750ms silence tail after >=600ms speech with a clean energy drop, and 1050ms fallback otherwise', async () => {
    const { play, heard } = await listen();
    // Calibrate quiet room noise floor (~0.001)
    play(0.001, 600);
    // Speak clearly for ~850ms (>= 600ms)
    play(0.2, 850);
    // Clean drop to 0.001 (< 0.35 * threshold): should flush right around 750ms (well before 950ms)
    play(0.001, 850);
    expect(heard).toHaveBeenCalledTimes(1);

    // Second utterance: speak ~850ms, then hover at 0.010 (>= 0.35 * 0.018 = 0.0063, but < continueThreshold ~0.013)
    play(0.2, 850);
    play(0.01, 850);
    // Not flushed yet at ~850ms because energy drop was not clean
    expect(heard).toHaveBeenCalledTimes(1);
    // Finish waiting past 1050ms fallback -> flushes cleanly
    play(0.01, 350);
    expect(heard).toHaveBeenCalledTimes(2);
  });
});
