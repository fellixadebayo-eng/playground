import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Shuffle, Trash2, Volume2, VolumeX, X } from 'lucide-react';

const STORAGE_KEY = 'fellix_wheel_names_v2';
const DEFAULT_NAMES: string[] = [];

interface SegmentStyle {
  fill: string;
  text: string;
}

// Palet segmen selaras dengan tema editorial website & aksen biru
const SEGMENT_PALETTE: SegmentStyle[] = [
  { fill: '#141413', text: '#faf9f6' },
  { fill: '#1d4ed8', text: '#ffffff' },
  { fill: '#e5e2dc', text: '#141413' },
  { fill: '#3f3f46', text: '#faf9f6' },
  { fill: '#3b82f6', text: '#ffffff' },
  { fill: '#f3f1ec', text: '#141413' },
];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeSector(
  cx: number,
  cy: number,
  r: number,
  startAngleDeg: number,
  endAngleDeg: number
) {
  const start = polarToCartesian(cx, cy, r, startAngleDeg);
  const end = polarToCartesian(cx, cy, r, endAngleDeg);
  const largeArcFlag = endAngleDeg - startAngleDeg <= 180 ? '0' : '1';
  return [
    `M ${cx} ${cy}`,
    `L ${start.x} ${start.y}`,
    `A ${r} ${r} 0 ${largeArcFlag} 1 ${end.x} ${end.y}`,
    'Z',
  ].join(' ');
}

function playWinChime(muted: boolean) {
  if (muted) return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      gain.gain.setValueAtTime(0.08, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.36);
    });
  } catch {
    // Abaikan jika browser memblokir AudioContext
  }
}

export function SpinningWheelGame() {
  const [names, setNames] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.every((n) => typeof n === 'string')) {
          return parsed;
        }
      }
    } catch {
      // Abaikan error storage
    }
    return DEFAULT_NAMES;
  });

  const [inputValue, setInputValue] = useState('');
  const [rotation, setRotation] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);
  const [winner, setWinner] = useState<{ name: string; index: number } | null>(null);
  const [removeAfterWin, setRemoveAfterWin] = useState(false);
  const [muted, setMuted] = useState(false);
  const spinTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(names));
    } catch {
      // Abaikan error storage
    }
  }, [names]);

  useEffect(() => {
    return () => {
      if (spinTimeoutRef.current !== null) {
        window.clearTimeout(spinTimeoutRef.current);
      }
    };
  }, []);

  const segmentColors = useMemo(() => {
    return names.map((_, idx) => {
      let styleIdx = idx % SEGMENT_PALETTE.length;
      // Pastikan segmen terakhir tidak sama warnanya dengan segmen pertama
      if (names.length > 1 && idx === names.length - 1 && styleIdx === 0) {
        styleIdx = 2;
      }
      return SEGMENT_PALETTE[styleIdx];
    });
  }, [names]);

  const handleAddName = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSpinning) return;

    const raw = inputValue.trim();
    if (!raw) return;

    // Mendukung input banyak nama sekaligus dipisah koma
    const incoming = raw
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    if (incoming.length === 0) return;
    setNames((prev) => [...prev, ...incoming]);
    setInputValue('');
    setWinner(null);
  };

  const handleRemoveName = (indexToRemove: number) => {
    if (isSpinning) return;
    setNames((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    setWinner(null);
  };

  const handleShuffleNames = () => {
    if (isSpinning || names.length < 2) return;
    setNames((prev) => {
      const copy = [...prev];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    });
    setWinner(null);
  };

  const handleClearAll = () => {
    if (isSpinning) return;
    setNames([]);
    setWinner(null);
  };

  const handleSpin = () => {
    if (isSpinning || names.length < 2) return;

    setIsSpinning(true);
    setWinner(null);

    const count = names.length;
    const sliceAngle = 360 / count;
    const extraTurns = (5 + Math.floor(Math.random() * 3)) * 360;
    const targetSlice = Math.floor(Math.random() * count);
    // Hindari berhenti tepat di garis batas segmen
    const offsetInsideSlice = (0.15 + Math.random() * 0.7) * sliceAngle;
    const targetLocalAngle = targetSlice * sliceAngle + offsetInsideSlice;
    const desiredMod = (360 - targetLocalAngle) % 360;
    const currentMod = ((rotation % 360) + 360) % 360;
    const deltaMod = (desiredMod - currentMod + 360) % 360;
    const nextRotation = rotation + extraTurns + deltaMod;

    setRotation(nextRotation);

    spinTimeoutRef.current = window.setTimeout(() => {
      const normalizedMod = ((nextRotation % 360) + 360) % 360;
      const angleFromTop = (360 - normalizedMod) % 360;
      const pickedIndex = Math.floor(angleFromTop / sliceAngle) % count;
      const pickedName = names[pickedIndex];

      setIsSpinning(false);
      setWinner({ name: pickedName, index: pickedIndex });
      playWinChime(muted);

      if (removeAfterWin) {
        setNames((prev) => prev.filter((_, idx) => idx !== pickedIndex));
      }
    }, 4200);
  };

  const sliceAngle = names.length > 0 ? 360 / names.length : 360;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Kolom Kiri: Roda & Hasil */}
      <div className="lg:col-span-7 rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-5 sm:p-8 flex flex-col items-center">
        <div className="w-full flex items-center justify-between mb-4">
          <span className="text-xs font-medium text-[#57534e] dark:text-[#a8a29e] tabular-nums">
            {names.length} nama di roda
          </span>
          <button
            type="button"
            onClick={() => setMuted((prev) => !prev)}
            aria-label={muted ? 'Aktifkan suara' : 'Matikan suara'}
            className="h-10 w-10 inline-flex items-center justify-center rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] text-[#57534e] dark:text-[#a8a29e] hover:text-[#141413] dark:hover:text-[#f4f3ee] transition-colors"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>

        {/* Roda Putar SVG */}
        <div className="relative w-full max-w-[360px] aspect-square flex items-center justify-center my-2">
          {/* Jarum Penunjuk Atas (Aksen Biru Website) */}
          <div
            aria-hidden="true"
            className="absolute -top-2.5 left-1/2 -translate-x-1/2 z-20 drop-shadow-sm"
          >
            <svg width="28" height="28" viewBox="0 0 28 28">
              <polygon
                points="14,26 2,4 26,4"
                className="fill-[#1d4ed8] dark:fill-[#60a5fa] stroke-[#faf9f6] dark:stroke-[#0d0d0c]"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
            </svg>
          </div>

          {names.length >= 2 ? (
            <div
              className="w-full h-full rounded-full border-4 border-[#141413] dark:border-[#2a2a26] shadow-sm overflow-hidden"
              style={{
                transform: `rotate(${rotation}deg)`,
                transition: isSpinning
                  ? 'transform 4.2s cubic-bezier(0.12, 0.85, 0.18, 1)'
                  : 'none',
              }}
            >
              <svg viewBox="0 0 400 400" className="w-full h-full block">
                {names.map((label, idx) => {
                  const startAngle = idx * sliceAngle - 90;
                  const endAngle = (idx + 1) * sliceAngle - 90;
                  const midAngle = (startAngle + endAngle) / 2;
                  const style = segmentColors[idx];
                  const pathData = describeSector(200, 200, 200, startAngle, endAngle);

                  // Sesuaikan ukuran font berdasarkan banyaknya potongan
                  const fontSize =
                    names.length <= 6
                      ? 16
                      : names.length <= 10
                        ? 14
                        : names.length <= 14
                          ? 12
                          : 10;

                  const truncatedLabel =
                    label.length > 14 ? `${label.slice(0, 13)}…` : label;

                  return (
                    <g key={`${idx}-${label}`}>
                      <path
                        d={pathData}
                        fill={style.fill}
                        stroke="#faf9f6"
                        strokeOpacity="0.22"
                        strokeWidth="1.5"
                      />
                      <text
                        x={200 + 124 * Math.cos((midAngle * Math.PI) / 180)}
                        y={200 + 124 * Math.sin((midAngle * Math.PI) / 180)}
                        fill={style.text}
                        fontSize={fontSize}
                        fontWeight="600"
                        fontFamily="Plus Jakarta Sans, sans-serif"
                        textAnchor="middle"
                        dominantBaseline="central"
                        transform={`rotate(${midAngle}, ${
                          200 + 124 * Math.cos((midAngle * Math.PI) / 180)
                        }, ${200 + 124 * Math.sin((midAngle * Math.PI) / 180)})`}
                      >
                        {truncatedLabel}
                      </text>
                    </g>
                  );
                })}
                {/* Titik Pusat Roda */}
                <circle
                  cx="200"
                  cy="200"
                  r="22"
                  className="fill-[#faf9f6] dark:fill-[#0d0d0c] stroke-[#1d4ed8] dark:stroke-[#60a5fa]"
                  strokeWidth="4"
                />
              </svg>
            </div>
          ) : (
            <div className="w-full h-full rounded-full border border-dashed border-[#d6d3cd] dark:border-[#2a2a26] flex flex-col items-center justify-center p-6 text-center">
              <p className="font-serif text-lg font-semibold text-[#141413] dark:text-[#f4f3ee]">
                Minimal 2 nama
              </p>
              <p className="text-xs text-[#78716c] dark:text-[#a8a29e] mt-1">
                Tambahkan nama di kolom sebelah untuk mulai memutar roda.
              </p>
            </div>
          )}
        </div>

        {/* Tombol Putar Utama */}
        <div className="mt-6 w-full max-w-[360px] flex flex-col gap-3">
          <button
            type="button"
            disabled={isSpinning || names.length < 2}
            onClick={handleSpin}
            className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb] text-white font-semibold text-sm disabled:opacity-45 disabled:cursor-not-allowed transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1d4ed8] dark:focus-visible:ring-[#60a5fa]"
          >
            {isSpinning ? 'Roda Sedang Berputar...' : 'Putar Roda'}
          </button>

          {/* Kartu Hasil Pemenang */}
          {winner && (
            <div
              role="status"
              aria-live="polite"
              className="mt-1 p-4 rounded-xl border border-[#1d4ed8]/30 dark:border-[#60a5fa]/40 bg-[#eff6ff] dark:bg-[#1e3a8a]/20 text-center"
            >
              <p className="text-xs font-medium text-[#1d4ed8] dark:text-[#60a5fa]">
                Hasil Terpilih
              </p>
              <p className="font-serif font-bold text-2xl sm:text-3xl text-[#141413] dark:text-[#f4f3ee] mt-1">
                {winner.name}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Kolom Kanan: Tempat Isi Nama */}
      <div className="lg:col-span-5 rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-5 sm:p-6">
        <h2 className="font-serif font-bold text-xl text-[#141413] dark:text-[#f4f3ee]">
          Daftar Nama
        </h2>
        <p className="text-xs text-[#78716c] dark:text-[#a8a29e] mt-1">
          Isi nama satu per satu atau pisahkan dengan koma.
        </p>

        <form onSubmit={handleAddName} className="mt-4 flex gap-2">
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder="Ketik nama pemain..."
            aria-label="Masukkan nama"
            className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-sm text-[#141413] dark:text-[#f4f3ee] placeholder:text-[#78716c] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8] dark:focus-visible:ring-[#60a5fa]"
          />
          <button
            type="submit"
            disabled={isSpinning || !inputValue.trim()}
            className="min-h-[44px] px-4 py-2 rounded-lg bg-[#141413] text-[#faf9f6] dark:bg-[#f4f3ee] dark:text-[#0d0d0c] text-sm font-medium hover:opacity-90 disabled:opacity-40 transition-opacity inline-flex items-center gap-1.5 shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah</span>
          </button>
        </form>

        {/* Opsi & Aksi Cepat */}
        <div className="mt-4 pt-4 border-t border-[#f3f1ec] dark:border-[#2a2a26] flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex items-center gap-2 text-xs text-[#57534e] dark:text-[#a8a29e] cursor-pointer select-none min-h-[36px]">
            <input
              type="checkbox"
              checked={removeAfterWin}
              onChange={(e) => setRemoveAfterWin(e.target.checked)}
              className="rounded border-[#d6d3cd] dark:border-[#57534e] accent-[#1d4ed8] dark:accent-[#3b82f6] w-4 h-4"
            />
            <span>Hapus nama setelah terpilih</span>
          </label>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isSpinning || names.length < 2}
              onClick={handleShuffleNames}
              title="Acak urutan nama"
              className="min-h-[36px] px-2.5 py-1.5 rounded-md border border-[#e5e2dc] dark:border-[#2a2a26] text-xs font-medium text-[#57534e] dark:text-[#a8a29e] hover:text-[#141413] dark:hover:text-[#f4f3ee] disabled:opacity-40 inline-flex items-center gap-1"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>Acak</span>
            </button>
            <button
              type="button"
              disabled={isSpinning || names.length === 0}
              onClick={handleClearAll}
              title="Hapus semua nama"
              className="min-h-[36px] px-2.5 py-1.5 rounded-md border border-[#e5e2dc] dark:border-[#2a2a26] text-xs font-medium text-[#57534e] dark:text-[#a8a29e] hover:text-red-600 dark:hover:text-red-400 disabled:opacity-40 inline-flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Kosongkan</span>
            </button>
          </div>
        </div>

        {/* Daftar Nama */}
        <div className="mt-4 max-h-[340px] overflow-y-auto divide-y divide-[#f3f1ec] dark:divide-[#2a2a26] pr-1">
          {names.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#78716c] dark:text-[#a8a29e]">
              Daftar nama masih kosong. Tambahkan minimal 2 nama di atas.
            </p>
          ) : (
            names.map((name, idx) => (
              <div
                key={`${idx}-${name}`}
                className="py-2 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    aria-hidden="true"
                    className="w-3 h-3 rounded-full shrink-0 border border-black/10 dark:border-white/15"
                    style={{ backgroundColor: segmentColors[idx]?.fill }}
                  />
                  <span className="text-sm text-[#141413] dark:text-[#f4f3ee] truncate">
                    {name}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={isSpinning}
                  onClick={() => handleRemoveName(idx)}
                  aria-label={`Hapus ${name}`}
                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md text-[#78716c] hover:text-red-600 dark:text-[#a8a29e] dark:hover:text-red-400 disabled:opacity-40"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
