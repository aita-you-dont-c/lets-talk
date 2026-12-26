'use client';

import { useState } from 'react';
import { ThumbsDown, ThumbsUp, X } from 'lucide-react';

const DOWN_REASONS = ['Too formal', 'Wrong meaning', 'Misheard', 'Unnatural'] as const;

interface FeedbackRowProps {
  targetType: 'bridge_turn' | 'cultural_tip' | 'practice';
  targetId: string;
  requestId?: string;
  initialRating?: 'up' | 'down';
  initialReason?: string;
  onSubmit: (payload: {
    targetType: 'bridge_turn' | 'cultural_tip' | 'practice';
    targetId: string;
    rating: 'up' | 'down';
    requestId?: string;
    note?: string;
  }) => void;
  compact?: boolean;
}

export function FeedbackRow({
  targetType,
  targetId,
  requestId,
  initialRating,
  initialReason,
  onSubmit,
  compact = false,
}: FeedbackRowProps) {
  const [rating, setRating] = useState<'up' | 'down' | undefined>(initialRating);
  const [reason, setReason] = useState<string | undefined>(initialReason);
  const [showReasons, setShowReasons] = useState(false);

  const handleVote = (next: 'up' | 'down') => {
    setRating(next);
    if (next === 'down') {
      setShowReasons(true);
      onSubmit({ targetType, targetId, rating: 'down', requestId });
    } else {
      setShowReasons(false);
      setReason(undefined);
      onSubmit({ targetType, targetId, rating: 'up', requestId });
    }
  };

  const handleReason = (selected: string) => {
    setReason(selected);
    setShowReasons(false);
    onSubmit({ targetType, targetId, rating: 'down', requestId, note: selected });
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => handleVote('up')}
          aria-pressed={rating === 'up'}
          aria-label="Helpful"
          className={`inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border transition ${
            rating === 'up'
              ? 'border-[#111111] bg-[#111111] text-white'
              : 'border-[#d4d4d4] bg-white text-[#525252] hover:border-[#111111] hover:text-[#111111]'
          }`}
        >
          <ThumbsUp className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => handleVote('down')}
          aria-pressed={rating === 'down'}
          aria-label="Needs improvement"
          className={`inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border transition ${
            rating === 'down'
              ? 'border-[#111111] bg-[#111111] text-white'
              : 'border-[#d4d4d4] bg-white text-[#525252] hover:border-[#111111] hover:text-[#111111]'
          }`}
        >
          <ThumbsDown className="h-4 w-4" aria-hidden="true" />
        </button>
        {rating === 'up' && (
          <span className="text-xs font-medium text-[#525252]">Noted</span>
        )}
        {rating === 'down' && reason && !showReasons && (
          <span className="rounded-full border border-[#737373] border-dashed px-2 py-0.5 text-xs font-medium text-[#111111]">
            {reason}
          </span>
        )}
      </div>

      {showReasons && (
        <div
          className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-[#737373] bg-[#f5f5f4] p-2"
          role="group"
          aria-label="Optional feedback reason"
        >
          {DOWN_REASONS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => handleReason(chip)}
              className="min-h-12 rounded-lg border border-[#d4d4d4] bg-white px-3 text-xs font-semibold text-[#111111] transition hover:border-[#111111]"
            >
              {chip}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowReasons(false)}
            aria-label="Dismiss feedback reasons"
            className="ml-auto inline-flex min-h-12 min-w-12 items-center justify-center rounded-lg border border-[#d4d4d4] bg-white text-[#525252]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
