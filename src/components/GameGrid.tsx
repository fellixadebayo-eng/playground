import { ArrowRight } from 'lucide-react';
import { GAMES_LIST, GameItem } from '../data/games';
import { GameIcon } from './GameIcon';

interface GameGridProps {
  onOpenGame: (game: GameItem) => void;
}

export function GameGrid({ onOpenGame }: GameGridProps) {
  return (
    <section id="daftar-game" className="py-10 sm:py-14">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <h1 className="font-serif font-bold text-3xl sm:text-4xl tracking-tight text-[#141413] dark:text-[#f4f3ee] mb-8">
          Daftar Game
        </h1>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {GAMES_LIST.map((game) => {
            const isComingSoon = game.status === 'coming-soon';

            return (
              <button
                key={game.id}
                type="button"
                onClick={() => onOpenGame(game)}
                className="group text-left flex flex-col justify-between p-6 rounded-xl bg-white dark:bg-[#161614] border border-[#e5e2dc] dark:border-[#2a2a26] hover:border-[#a8a29e] dark:hover:border-[#57534e] transition-colors duration-200 min-h-[200px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1d4ed8] dark:focus-visible:ring-[#60a5fa]"
              >
                <div>
                  {/* Baris Atas: Ikon per game + Nomor/Kategori */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="w-10 h-10 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] flex items-center justify-center text-[#141413] dark:text-[#f4f3ee]">
                      <GameIcon name={game.icon} className="w-5 h-5" />
                    </div>

                    <span className="text-xs text-[#78716c] dark:text-[#a8a29e] tabular-nums">
                      {game.order} · {isComingSoon ? 'Segera Hadir' : game.category}
                    </span>
                  </div>

                  {/* Judul Game (Serif) */}
                  <h2 className="font-serif font-bold text-2xl text-[#141413] dark:text-[#f4f3ee] mt-4 tracking-tight">
                    {game.title}
                  </h2>

                  {/* Deskripsi Singkat */}
                  <p className="mt-2 text-sm leading-relaxed text-[#57534e] dark:text-[#a8a29e] line-clamp-2">
                    {game.description}
                  </p>
                </div>

                {/* Footer Kartu tanpa keterangan jumlah pemain */}
                <div className="mt-6 pt-4 border-t border-[#f3f1ec] dark:border-[#2a2a26] flex items-center justify-end text-xs">
                  <span className="inline-flex items-center gap-1 font-medium text-[#141413] dark:text-[#f4f3ee] whitespace-nowrap">
                    <span>Buka</span>
                    <ArrowRight
                      className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                      strokeWidth={1.75}
                    />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
