import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';

const PIP_POSITIONS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 28],
    [72, 28],
    [28, 50],
    [72, 50],
    [28, 72],
    [72, 72],
  ],
};

function DieFace({ value, isRolling }: { value: number; isRolling: boolean }) {
  const pips = PIP_POSITIONS[value] || PIP_POSITIONS[1];

  return (
    <div
      className={`w-20 h-20 sm:w-24 sm:h-24 rounded-2xl border border-[#d6d3cd] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] shadow-sm flex items-center justify-center transition-transform duration-150 ${
        isRolling ? 'scale-95 rotate-6' : 'scale-100 rotate-0'
      }`}
    >
      <svg viewBox="0 0 100 100" className="w-full h-full">
        {pips.map(([cx, cy], idx) => (
          <circle
            key={idx}
            cx={cx}
            cy={cy}
            r="9"
            className="fill-[#141413] dark:fill-[#f4f3ee]"
          />
        ))}
      </svg>
    </div>
  );
}

export function DiceGame() {
  const [diceCount, setDiceCount] = useState<number>(2);
  const [values, setValues] = useState<number[]>([3, 5]);
  const [isRolling, setIsRolling] = useState<boolean>(false);
  const [history, setHistory] = useState<{ dice: number[]; total: number }[]>([]);
  const intervalRef = useRef<number | null>(null);
  const timeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (intervalRef.current !== null) window.clearInterval(intervalRef.current);
      if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    };
  }, []);

  const handleChangeCount = (count: number) => {
    if (isRolling) return;
    setDiceCount(count);
    setValues(Array.from({ length: count }, () => Math.floor(Math.random() * 6) + 1));
  };

  const handleRoll = () => {
    if (isRolling) return;
    setIsRolling(true);

    intervalRef.current = window.setInterval(() => {
      setValues(Array.from({ length: diceCount }, () => Math.floor(Math.random() * 6) + 1));
    }, 65);

    timeoutRef.current = window.setTimeout(() => {
      if (intervalRef.current !== null) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      const finalDice = Array.from(
        { length: diceCount },
        () => Math.floor(Math.random() * 6) + 1
      );
      const total = finalDice.reduce((acc, val) => acc + val, 0);
      setValues(finalDice);
      setIsRolling(false);
      setHistory((prev) => [{ dice: finalDice, total }, ...prev].slice(0, 5));
    }, 420);
  };

  const total = values.reduce((acc, val) => acc + val, 0);

  return (
    <div className="rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-5 sm:p-8">
      {/* Pilih Jumlah Dadu */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#f3f1ec] dark:border-[#2a2a26]">
        <div>
          <p className="text-sm font-medium text-[#141413] dark:text-[#f4f3ee]">
            Jumlah Dadu
          </p>
        </div>

        <div className="flex items-center gap-1.5" role="group" aria-label="Pilih jumlah dadu">
          {[1, 2, 3, 4, 5, 6].map((count) => {
            const active = diceCount === count;
            return (
              <button
                key={count}
                type="button"
                disabled={isRolling}
                onClick={() => handleChangeCount(count)}
                className={`w-10 h-10 rounded-lg text-sm font-semibold tabular-nums transition-colors ${
                  active
                    ? 'bg-[#1d4ed8] dark:bg-[#3b82f6] text-white'
                    : 'border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-[#57534e] dark:text-[#a8a29e] hover:text-[#141413] dark:hover:text-[#f4f3ee]'
                }`}
              >
                {count}
              </button>
            );
          })}
        </div>
      </div>

      {/* Arena Dadu */}
      <div className="py-10 flex flex-col items-center">
        <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-5">
          {values.map((val, idx) => (
            <DieFace key={idx} value={val} isRolling={isRolling} />
          ))}
        </div>

        <div className="mt-8 text-center">
          <p className="text-xs font-medium text-[#78716c] dark:text-[#a8a29e]">Total Angka</p>
          <p className="font-serif font-bold text-4xl sm:text-5xl text-[#141413] dark:text-[#f4f3ee] tabular-nums mt-1">
            {total}
          </p>
        </div>

        <button
          type="button"
          disabled={isRolling}
          onClick={handleRoll}
          className="mt-7 min-h-[48px] w-full max-w-xs px-6 py-3 rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb] text-white font-semibold text-sm disabled:opacity-50 transition-colors"
        >
          {isRolling ? 'Mengocok...' : 'Kocok Dadu'}
        </button>
      </div>

      {/* Riwayat Lemparan */}
      {history.length > 0 && (
        <div className="pt-5 border-t border-[#f3f1ec] dark:border-[#2a2a26]">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-[#78716c] dark:text-[#a8a29e]">
              Riwayat Terakhir
            </span>
            <button
              type="button"
              onClick={() => setHistory([])}
              className="text-xs text-[#78716c] dark:text-[#a8a29e] hover:text-[#141413] dark:hover:text-[#f4f3ee] inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Bersihkan</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-3 text-xs text-[#57534e] dark:text-[#a8a29e] tabular-nums">
            {history.map((item, idx) => (
              <span
                key={idx}
                className="px-3 py-1.5 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c]"
              >
                [{item.dice.join(' + ')}] = <strong className="text-[#141413] dark:text-[#f4f3ee]">{item.total}</strong>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
