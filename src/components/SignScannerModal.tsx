'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  FileText,
  Mic,
  Sparkles,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import type {
  CityNote,
  Diary,
  GuardrailStatus,
  LanguageCode,
  SarvamProduct,
  SignDocumentType,
  SignScanItem,
  SignScanResponse,
} from '@/types';
import type { ApiResponseTelemetryPayload } from '@/lib/uiHelpers';
import { getBcp47Lang, getIndicClass } from '@/lib/uiHelpers';

interface SignScannerModalProps {
  diary: Diary;
  sessionId: string;
  isOffline: boolean;
  activeAudioId: string | null;
  onPlayAudio: (opts: { id: string; text: string; pace: number; mode: 'live' | 'expressive' }) => void;
  onStopAudio: () => void;
  onSaveCityNote: (payload: {
    title: string;
    content: string;
    category: CityNote['category'];
  }) => boolean;
  onSaveSpokenPhrase: (payload: {
    nativeScript: string;
    romanized: string;
    english: string;
    context: string;
    culturalNote?: string;
  }) => boolean;
  onOpenBridge: () => void;
  onGuardrailUpdate: (status: GuardrailStatus, rateLimitSeconds?: number) => void;
  onApiTelemetry: (
    primaryProduct: SarvamProduct,
    response: ApiResponseTelemetryPayload,
    meta?: { operation?: string; model?: string }
  ) => void;
  onRecordFunnel: () => void;
  onClose: () => void;
}

interface SampleSignSpec {
  label: string;
  header: string;
  lines: string[];
}

const SAMPLE_SIGNS_BY_LANG: Record<LanguageCode, SampleSignSpec> = {
  'kn-IN': {
    label: 'Darshini Menu Board',
    header: 'BENGALURU DARSHINI',
    lines: ['ಮಸಾಲೆ ದೋಸೆ  ₹60', 'ಇಡ್ಲಿ ವಡೆ  ₹45', 'ಫಿಲ್ಟರ್ ಕಾಫಿ  ₹20', 'ಮೊದಲು ಟೋಕನ್ ತೆಗೆದುಕೊಳ್ಳಿ'],
  },
  'ta-IN': {
    label: 'MTC Bus Route Board',
    header: 'MTC BUS · 21G',
    lines: ['மயிலாப்பூர் குளம்', 'லஸ் கார்னர் வழியாக', 'பின்புறம் ஏறவும்'],
  },
  'mr-IN': {
    label: 'Mumbai Snack Stall',
    header: 'DADAR SNACKS',
    lines: ['वडा पाव  ₹20', 'कटिंग चहा  ₹15', 'कांदा पोहे  ₹30', 'गरमागरम तयार आहे'],
  },
  'te-IN': {
    label: 'Irani Cafe Board',
    header: 'CHARMINAR CAFE',
    lines: ['ఇరానీ చాయ్  ₹25', 'ఉస్మానియా బిస్కెట్  ₹10', 'బన్ మస్కా  ₹35'],
  },
  'hi-IN': {
    label: 'Metro Exit Notice',
    header: 'METRO EXIT GATE 2',
    lines: ['गेट 2 · चाँदनी चौक बाज़ार', 'प्रीपेड ऑटो बूथ बाईं ओर', 'कृपया कतार में चलें'],
  },
  'bn-IN': {
    label: 'College Street Board',
    header: 'KOLKATA · BOIPARA',
    lines: ['কলেজ স্ট্রিট বইপাড়া', 'ভাঁড়ের চা  ₹15', 'সোজা এগিয়ে যান'],
  },
  'ml-IN': {
    label: 'Ferry Jetty Board',
    header: 'FORT KOCHI JETTY',
    lines: ['ഫോർട്ട് കൊച്ചി ബോട്ട് ജെട്ടി', 'ടിക്കറ്റ് നിരക്ക്  ₹6', 'ഓരോ 20 മിനിറ്റിലും ബോട്ട്'],
  },
  'gu-IN': {
    label: 'Farsan Rate Board',
    header: 'NAVRANGPURA FARSAN',
    lines: ['નાયલોન ખમણ  ₹60 (250g)', 'ફાફડા જલેબી  ₹90', 'મસાલા છાશ  ₹20'],
  },
  'pa-IN': {
    label: 'Heritage Street Board',
    header: 'AMRITSAR HERITAGE ST',
    lines: ['ਦਰਬਾਰ ਸਾਹਿਬ 300 ਮੀਟਰ ਅੱਗੇ', 'ਅੰਮ੍ਰਿਤਸਰੀ ਕੁਲਚਾ  ₹80', 'ਮਿੱਠੀ ਲੱਸੀ  ₹50'],
  },
  'od-IN': {
    label: 'Old Town Signboard',
    header: 'EKAMRA KSHETRA',
    lines: ['ଲିଙ୍ଗରାଜ ମନ୍ଦିର ପୂର୍ବ ଦ୍ୱାର', 'ଦହିବରା ଆଳୁଦମ  ₹40', 'ଏକାମ୍ର କ୍ଷେତ୍ର'],
  },
};

const DOC_TYPE_LABELS: Record<SignDocumentType, string> = {
  signboard: 'Street Sign',
  menu: 'Menu / Rate Board',
  transit: 'Transit / Bus Board',
  fare_card: 'Fare Card',
  notice: 'Local Notice',
  other: 'Street Text',
};

async function normalizeImageForUpload(file: File): Promise<{ blob: Blob; filename: string }> {
  if (file.type === 'application/pdf' || file.type === 'image/tiff') {
    return { blob: file, filename: file.name || 'street-document.pdf' };
  }

  // Re-encode WebP or large phone photos (>1.8 MB) to crisp JPEG under 1600px width
  const needsCanvasConvert =
    file.type !== 'image/jpeg' && file.type !== 'image/png' ? true : file.size > 1_800_000;

  if (!needsCanvasConvert) {
    return { blob: file, filename: file.name || 'street-sign.jpg' };
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxSide = 1600;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve({ blob: file, filename: file.name || 'street-sign.jpg' });
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (outBlob) => {
            URL.revokeObjectURL(objectUrl);
            if (!outBlob) {
              resolve({ blob: file, filename: file.name || 'street-sign.jpg' });
              return;
            }
            const base = (file.name || 'street-sign').replace(/\.[^.]+$/, '');
            resolve({ blob: outBlob, filename: `${base}.jpg` });
          },
          'image/jpeg',
          0.86
        );
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({ blob: file, filename: file.name || 'street-sign.jpg' });
    };
    img.src = objectUrl;
  });
}

async function renderSampleSignPng(
  spec: SampleSignSpec,
  languageCode: LanguageCode
): Promise<{ blob: Blob; previewUrl: string; filename: string }> {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 540;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize canvas for sample sign.');
  }

  // Clean high-contrast Indian signboard styling for clear Vision OCR
  ctx.fillStyle = '#fefce8';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 10;
  ctx.strokeRect(20, 20, canvas.width - 40, canvas.height - 40);

  ctx.fillStyle = '#111111';
  ctx.fillRect(20, 20, canvas.width - 40, 88);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(spec.header, canvas.width / 2, 64);

  ctx.fillStyle = '#111111';
  ctx.font = 'bold 42px "Noto Sans", "Noto Sans Kannada", "Noto Sans Tamil", "Noto Sans Devanagari", "Noto Sans Telugu", "Noto Sans Bengali", "Noto Sans Malayalam", "Noto Sans Gujarati", "Noto Sans Gurmukhi", "Noto Sans Oriya", sans-serif';
  ctx.textAlign = 'center';

  const startY = 178;
  const stepY = Math.min(92, Math.floor(310 / Math.max(1, spec.lines.length)));
  spec.lines.forEach((line, idx) => {
    ctx.fillText(line, canvas.width / 2, startY + idx * stepY);
  });

  const previewUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Failed to render sample sign PNG.'));
    }, 'image/png');
  });

  return {
    blob,
    previewUrl,
    filename: `sample-${languageCode}-sign.png`,
  };
}

export function SignScannerModal({
  diary,
  sessionId,
  isOffline,
  activeAudioId,
  onPlayAudio,
  onStopAudio,
  onSaveCityNote,
  onSaveSpokenPhrase,
  onOpenBridge,
  onGuardrailUpdate,
  onApiTelemetry,
  onRecordFunnel,
  onClose,
}: SignScannerModalProps) {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLabel, setPreviewLabel] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SignScanResponse | null>(null);
  const [showRawText, setShowRawText] = useState(false);
  const [noteSaved, setNoteSaved] = useState(false);
  const [savedSpokenKeys, setSavedSpokenKeys] = useState<Set<string>>(() => new Set());

  const sampleSpec = SAMPLE_SIGNS_BY_LANG[diary.languageCode] ?? SAMPLE_SIGNS_BY_LANG['kn-IN'];

  // Clean up object URL on unmount/change
  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onStopAudio();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, onStopAudio]);

  const submitScanBlob = useCallback(
    async (blob: Blob, filename: string, label: string, nextPreviewUrl: string | null) => {
      if (isOffline) {
        setError('You are offline. Reconnect to scan a street sign or menu with Document AI.');
        return;
      }

      onStopAudio();
      setScanning(true);
      setError(null);
      setResult(null);
      setShowRawText(false);
      setNoteSaved(false);
      setSavedSpokenKeys(new Set());
      setPreviewLabel(label);
      setPreviewUrl((prev) => {
        if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
        return nextPreviewUrl;
      });

      try {
        const formData = new FormData();
        formData.append('file', blob, filename);
        formData.append('city', diary.city);
        formData.append('languageName', diary.languageName);
        formData.append('languageCode', diary.languageCode);
        formData.append('sessionId', sessionId);

        const res = await fetch('/api/sarvam/scan', {
          method: 'POST',
          body: formData,
        });

        const data = (await res.json()) as SignScanResponse & {
          error?: string;
          code?: string;
          guardrailStatus?: GuardrailStatus;
        };

        if (data.guardrailStatus) {
          onGuardrailUpdate(
            data.guardrailStatus,
            data.code === 'BURST_LIMIT' ? 20 : undefined
          );
        }

        if (!res.ok) {
          setError(data.error || 'Could not read this photo. Try a clearer shot.');
          return;
        }

        setResult(data);
        onApiTelemetry('document_ai', data, {
          operation: 'docAi.parse',
          model: data.mocked ? 'sarvam-vision-v1 (mock)' : 'sarvam-vision-v1',
        });
        onRecordFunnel();
      } catch {
        setError('Network error while scanning. Please try again.');
      } finally {
        setScanning(false);
      }
    },
    [
      diary.city,
      diary.languageCode,
      diary.languageName,
      isOffline,
      onApiTelemetry,
      onGuardrailUpdate,
      onRecordFunnel,
      onStopAudio,
      sessionId,
    ]
  );

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const { blob, filename } = await normalizeImageForUpload(file);
      const nextPreview =
        file.type === 'application/pdf' ? null : URL.createObjectURL(blob);
      await submitScanBlob(blob, filename, file.name || 'Street photo', nextPreview);
    } catch {
      setError('Could not prepare this photo. Please try a JPEG, PNG, or PDF.');
    }
  };

  const handleTrySampleSign = async () => {
    try {
      const rendered = await renderSampleSignPng(sampleSpec, diary.languageCode);
      await submitScanBlob(
        rendered.blob,
        rendered.filename,
        `${sampleSpec.label} (${diary.city})`,
        rendered.previewUrl
      );
    } catch {
      setError('Could not create sample signboard image.');
    }
  };

  const handleSaveNote = () => {
    if (!result?.suggestedCityNote) return;
    onSaveCityNote(result.suggestedCityNote);
    setNoteSaved(true);
  };

  const handleSaveItem = (item: SignScanItem, idx: number) => {
    const key = `${idx}-${item.nativeScript}`;
    onSaveSpokenPhrase({
      nativeScript: item.nativeScript,
      romanized: item.romanized,
      english: item.english,
      context: `Scanned ${DOC_TYPE_LABELS[result?.documentType ?? 'signboard']} (${diary.city})`,
      culturalNote: item.note,
    });
    setSavedSpokenKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Scan street sign or menu in ${diary.city}`}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
    >
      <div className="flex max-h-[92dvh] w-full max-w-[420px] flex-col overflow-hidden rounded-t-2xl border-2 border-[#111111] bg-[#f5f5f4] shadow-xl sm:rounded-2xl">
        {/* Header */}
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[#d4d4d4] bg-white px-4 py-3">
          <div className="min-w-0">
            <h2 className="truncate text-[16px] font-bold text-[#111111]">
              Sign &amp; Menu Camera
            </h2>
            <p className="truncate text-xs text-[#525252]">
              {diary.city} · {diary.languageName} · Sarvam Document AI
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onStopAudio();
              onClose();
            }}
            aria-label="Close sign scanner"
            className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-xl border border-[#d4d4d4] bg-[#f5f5f4] text-[#111111]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        {/* Scrollable Body */}
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4">
          <p className="rounded-xl border border-dashed border-[#737373] bg-white px-3 py-2.5 text-[13px] leading-snug text-[#525252]">
            <strong className="text-[#111111]">Navigate without learning the script:</strong>{' '}
            snap a local signboard, bus board, or menu to read what it means and hear how to say
            key words aloud.
          </p>

          {/* Hidden file inputs */}
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
            aria-hidden="true"
          />
          <input
            ref={uploadInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
            aria-hidden="true"
          />

          {/* Capture Actions */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={scanning || isOffline}
              onClick={() => cameraInputRef.current?.click()}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-[#111111] bg-[#111111] px-3 text-[14px] font-bold text-white transition hover:bg-[#262626] disabled:opacity-50"
            >
              <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Take Photo</span>
            </button>

            <button
              type="button"
              disabled={scanning || isOffline}
              onClick={() => uploadInputRef.current?.click()}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#111111] bg-white px-3 text-[14px] font-semibold text-[#111111] transition hover:bg-[#ebebea] disabled:opacity-50"
            >
              <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Photo / PDF</span>
            </button>
          </div>

          <button
            type="button"
            disabled={scanning || isOffline}
            onClick={() => void handleTrySampleSign()}
            className="flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border border-dashed border-[#111111] bg-[#ebebea] px-3.5 py-2 text-left text-[13px] font-semibold text-[#111111] transition hover:bg-white disabled:opacity-50"
          >
            <span className="flex min-w-0 items-center gap-2">
              <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">
                Try sample: {sampleSpec.label} ({diary.city})
              </span>
            </span>
            <span className="shrink-0 text-xs font-bold underline">Scan</span>
          </button>

          {/* Preview */}
          {(previewUrl || previewLabel) && (
            <div className="overflow-hidden rounded-xl border border-[#d4d4d4] bg-white">
              {previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewUrl}
                  alt={previewLabel || 'Scanned signboard preview'}
                  className="max-h-40 w-full object-contain bg-[#fefce8]"
                />
              ) : (
                <div className="flex items-center gap-2 px-3 py-3 text-xs font-semibold text-[#525252]">
                  <FileText className="h-4 w-4 shrink-0 text-[#111111]" aria-hidden="true" />
                  <span className="truncate">{previewLabel}</span>
                </div>
              )}
            </div>
          )}

          {/* Loading State */}
          {scanning && (
            <div
              role="status"
              aria-live="polite"
              className="calm-pulse rounded-xl border border-[#111111] bg-white p-4 text-center"
            >
              <p className="text-[14px] font-bold text-[#111111]">
                Reading {diary.languageName} sign with Sarvam Document AI...
              </p>
              <p className="mt-1 text-xs text-[#525252]">
                Extracting street text and preparing spoken navigation cues.
              </p>
            </div>
          )}

          {/* Error Banner */}
          {error && (
            <div
              role="alert"
              className="pattern-warn rounded-xl p-3 text-[13px] font-semibold text-[#111111]"
            >
              {error}
            </div>
          )}

          {/* Parsed Navigation Result */}
          {result && (
            <div className="flex flex-col gap-3">
              {/* Hero Street Meaning */}
              <section
                aria-label="Translated street meaning"
                className="rounded-xl border-2 border-[#111111] bg-white p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full border border-[#111111] bg-[#ebebea] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#111111]">
                    {DOC_TYPE_LABELS[result.documentType]}
                  </span>
                  <span className="font-mono text-[11px] text-[#525252]">
                    {result.cached
                      ? 'cached · 0 cr'
                      : result.mocked
                        ? 'sample · 0 cr'
                        : `${result.latencyMs}ms`}
                  </span>
                </div>

                <p className="mt-2.5 text-[16px] font-bold leading-snug text-[#111111]">
                  {result.headlineEnglish}
                </p>

                <p className="mt-2 rounded-lg border border-dashed border-[#737373] bg-[#f5f5f4] px-2.5 py-2 text-[13px] leading-snug text-[#111111]">
                  <strong>Street tip:</strong> {result.navigationTip}
                </p>
              </section>

              {/* Key Items to Say Aloud (No script memorization required) */}
              {result.items.length > 0 && (
                <section aria-label="Items and spoken pronunciation" className="flex flex-col gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#525252]">
                    What it says &amp; how to say it aloud
                  </h3>
                  {result.items.map((item, idx) => {
                    const playIdNormal = `scan-norm-${idx}`;
                    const playIdSlow = `scan-slow-${idx}`;
                    const savedKey = `${idx}-${item.nativeScript}`;
                    const isSaved = savedSpokenKeys.has(savedKey);

                    return (
                      <div
                        key={savedKey}
                        className="rounded-xl border border-[#d4d4d4] bg-white p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[15px] font-bold leading-tight text-[#111111]">
                              {item.english}
                            </p>
                            <p className="mt-0.5 text-[14px] font-semibold text-[#525252]">
                              Say: <span className="text-[#111111]">{item.romanized}</span>
                            </p>
                            <p
                              lang={getBcp47Lang(diary.languageCode)}
                              className={`${getIndicClass(diary.languageCode)} mt-0.5 text-[13px] text-[#525252]`}
                            >
                              {item.nativeScript}
                            </p>
                            {item.note && (
                              <p className="mt-1 text-xs text-[#525252]">{item.note}</p>
                            )}
                          </div>
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              activeAudioId === playIdNormal
                                ? onStopAudio()
                                : onPlayAudio({
                                    id: playIdNormal,
                                    text: item.nativeScript,
                                    pace: 1.0,
                                    mode: 'live',
                                  })
                            }
                            className={`inline-flex min-h-12 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
                              activeAudioId === playIdNormal
                                ? 'border-[#111111] bg-[#111111] text-white'
                                : 'border-[#111111] bg-white text-[#111111] hover:bg-[#ebebea]'
                            }`}
                          >
                            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{activeAudioId === playIdNormal ? 'Stop' : 'Listen'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              activeAudioId === playIdSlow
                                ? onStopAudio()
                                : onPlayAudio({
                                    id: playIdSlow,
                                    text: item.nativeScript,
                                    pace: 0.75,
                                    mode: 'live',
                                  })
                            }
                            className={`inline-flex min-h-12 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
                              activeAudioId === playIdSlow
                                ? 'border-[#111111] bg-[#111111] text-white'
                                : 'border-[#d4d4d4] bg-[#f5f5f4] text-[#111111] hover:border-[#111111]'
                            }`}
                          >
                            <span>0.75× Slow</span>
                          </button>

                          <button
                            type="button"
                            disabled={isSaved}
                            onClick={() => handleSaveItem(item, idx)}
                            className="ml-auto inline-flex min-h-12 items-center gap-1 rounded-xl border border-[#d4d4d4] bg-white px-3 text-xs font-semibold text-[#111111] hover:border-[#111111] disabled:border-[#111111] disabled:bg-[#ebebea]"
                          >
                            {isSaved ? (
                              <>
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Saved</span>
                              </>
                            ) : (
                              <>
                                <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Save spoken</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </section>
              )}

              {/* Save City Note & Bridge Escalation */}
              <div className="flex flex-col gap-2">
                {result.suggestedCityNote && (
                  <button
                    type="button"
                    disabled={noteSaved}
                    onClick={handleSaveNote}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-[#111111] bg-white px-4 text-[14px] font-bold text-[#111111] transition hover:bg-[#ebebea] disabled:bg-[#ebebea]"
                  >
                    {noteSaved ? (
                      <>
                        <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Saved to {diary.city} City Notes</span>
                      </>
                    ) : (
                      <>
                        <BookmarkPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Save City Note: {result.suggestedCityNote.title}</span>
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onStopAudio();
                    onOpenBridge();
                  }}
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-[#111111] bg-[#111111] px-4 text-[14px] font-bold text-white transition hover:bg-[#262626]"
                >
                  <Mic className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Ask a Local in Live Bridge</span>
                </button>
              </div>

              {/* Collapsible Raw OCR Text */}
              <div className="rounded-xl border border-[#d4d4d4] bg-white">
                <button
                  type="button"
                  aria-expanded={showRawText}
                  onClick={() => setShowRawText((prev) => !prev)}
                  className="flex min-h-12 w-full items-center justify-between px-3 text-xs font-semibold text-[#525252]"
                >
                  <span>
                    Raw text read by Document AI ({result.blockCount}{' '}
                    {result.blockCount === 1 ? 'block' : 'blocks'})
                  </span>
                  {showRawText ? (
                    <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
                {showRawText && (
                  <pre
                    lang={getBcp47Lang(diary.languageCode)}
                    className={`${getIndicClass(diary.languageCode)} whitespace-pre-wrap border-t border-[#d4d4d4] bg-[#f5f5f4] px-3 py-2.5 text-[13px] text-[#111111]`}
                  >
                    {result.rawExtractedText}
                  </pre>
                )}
              </div>
            </div>
          )}

          <p className="text-center text-[11px] text-[#525252]">
            Camera images are parsed transiently by Sarvam Document AI (Vision) and never stored.
          </p>
        </div>
      </div>
    </div>
  );
}
