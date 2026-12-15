'use client';

import { useEffect, useState } from 'react';
import { MessageSquareText } from 'lucide-react';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

interface WordBubble {
  word: string;
  count: number;
}

const BUBBLE_TONES = [
  'bg-primary/15 text-primary border-primary/30 hover:bg-primary/25',
  'bg-sky-500/15 text-sky-400 border-sky-500/30 hover:bg-sky-500/25',
  'bg-emerald-500/15 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/25',
  'bg-amber-500/15 text-amber-400 border-amber-500/30 hover:bg-amber-500/25',
  'bg-violet-500/15 text-violet-400 border-violet-500/30 hover:bg-violet-500/25',
];

export function WordBubbleChart() {
  const [words, setWords] = useState<WordBubble[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/dashboard/word-bubbles', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : { words: [] }))
      .then((data: { words?: WordBubble[] }) => {
        if (active) {
          setWords(data.words ?? []);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const maxCount = words[0]?.count ?? 1;
  const minCount = words[words.length - 1]?.count ?? 1;

  return (
    <Card className="border-border bg-card">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="flex items-center gap-2 text-sm font-medium text-foreground">
          <MessageSquareText className="size-4 text-primary" />
          Top recent words
        </CardTitle>
        <span className="text-xs text-muted-foreground">
          Last 500 inbound messages
        </span>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex h-44 items-center justify-center text-xs text-muted-foreground">
            Loading word bubbles...
          </div>
        ) : words.length === 0 ? (
          <div className="flex h-44 items-center justify-center text-xs text-muted-foreground">
            No inbound messages yet to analyze.
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-center gap-2.5 py-2">
            {words.map((item, idx) => {
              const ratio =
                maxCount === minCount
                  ? 0.5
                  : (item.count - minCount) / (maxCount - minCount);
              const sizePx = Math.round(56 + ratio * 52); // 56px .. 108px
              const fontSizePx = Math.round(11 + ratio * 5); // 11px .. 16px
              const tone = BUBBLE_TONES[idx % BUBBLE_TONES.length];

              return (
                <div
                  key={item.word}
                  title={`${item.word}: ${item.count} mentions`}
                  style={{
                    width: `${sizePx}px`,
                    height: `${sizePx}px`,
                  }}
                  className={`flex flex-col items-center justify-center rounded-full border text-center transition-transform duration-150 hover:scale-105 cursor-default select-none px-1.5 ${tone}`}
                >
                  <span
                    style={{ fontSize: `${fontSizePx}px` }}
                    className="font-medium leading-tight truncate max-w-full"
                  >
                    {item.word}
                  </span>
                  <span className="text-[10px] opacity-75">{item.count}</span>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
