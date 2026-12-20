import { ArrowLeft } from 'lucide-react';
import { GameItem } from '../data/games';
import { GameIcon } from './GameIcon';
import { GameRulesSection } from './GameRulesSection';
import { DiceGame } from './games/DiceGame';
import { ScoreCounterGame } from './games/ScoreCounterGame';
import { SpinningWheelGame } from './games/SpinningWheelGame';
import { UndercoverGame } from './games/UndercoverGame';
import { WerewolfGame } from './games/WerewolfGame';

interface GameContainerProps {
  game: GameItem;
  onBackHome: () => void;
}

// ============================================================================
// FUNGSI RENDER KOMPONEN GAME (TEMPAT MENYISIPKAN GAME BARU)
// ============================================================================
// Saat Anda membuat komponen game baru, impor komponennya di atas file ini
// lalu tambahkan `case '<id-game>':` di dalam fungsi `renderGameContent` di bawah.
// ============================================================================

function renderGameContent(game: GameItem) {
  switch (game.id) {
    case 'spinning-wheel':
      return <SpinningWheelGame />;
    case 'dadu':
      return <DiceGame />;
    case 'counter-poin':
      return <ScoreCounterGame />;
    case 'segera-hadir-satu':
      return <WerewolfGame />;
    case 'undercover':
      return <UndercoverGame />;

    // // ... Tambahkan case game baru di sini ...
    // case 'nama-game-baru':
    //   return <NamaGameBaru />;

    default:
      return (
        <div className="w-full min-h-[320px] rounded-2xl border border-dashed border-[#d6d3cd] dark:border-[#2a2a26] bg-white dark:bg-[#161614] flex flex-col items-center justify-center px-6 py-14 text-center transition-colors duration-200">
          <code className="px-4 py-2.5 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-sm font-mono text-[#141413] dark:text-[#f4f3ee]">
            &lt;!-- Masukkan komponen game di sini --&gt;
          </code>

          <p className="mt-4 text-sm text-[#57534e] dark:text-[#a8a29e] max-w-md leading-relaxed">
            Wadah kosong untuk{' '}
            <span className="font-medium text-[#141413] dark:text-[#f4f3ee]">
              {game.title}
            </span>{' '}
            (<span className="font-mono text-xs">{game.id}</span>).
          </p>
        </div>
      );
  }
}

export function GameContainer({ game, onBackHome }: GameContainerProps) {
  return (
    <section
      aria-label={`Halaman ${game.title}`}
      className="py-8 sm:py-12 min-h-[calc(100vh-8rem)]"
    >
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Navigasi Atas Wadah Game */}
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackHome}
            className="min-h-[44px] px-4 py-2.5 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] text-sm font-medium text-[#141413] dark:text-[#f4f3ee] hover:border-[#a8a29e] dark:hover:border-[#57534e] transition-colors duration-150 inline-flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1d4ed8] dark:focus-visible:ring-[#60a5fa]"
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
            <span>Kembali ke Beranda</span>
          </button>

          <div className="flex items-center gap-2 text-xs text-[#78716c] dark:text-[#a8a29e] tabular-nums">
            <span>{game.order}</span>
            <span aria-hidden="true">·</span>
            <span>{game.category}</span>
          </div>
        </div>

        {/* Tajuk Game */}
        <div className="mb-8 pb-6 border-b border-[#e5e2dc] dark:border-[#2a2a26] flex items-start gap-4">
          <div className="w-12 h-12 rounded-xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] flex items-center justify-center text-[#141413] dark:text-[#f4f3ee] shrink-0 mt-0.5">
            <GameIcon name={game.icon} className="w-6 h-6" />
          </div>
          <div>
            <h1 className="font-serif font-bold text-3xl sm:text-4xl tracking-tight text-[#141413] dark:text-[#f4f3ee]">
              {game.title}
            </h1>
            <p className="mt-2 text-sm sm:text-base text-[#57534e] dark:text-[#a8a29e] max-w-2xl leading-relaxed">
              {game.description}
            </p>
          </div>
        </div>

        {/* Komponen Game Aktif atau Wadah Kosong */}
        {renderGameContent(game)}

        {/* Bagian Cara Main Khusus Halaman Game (Terhubung ke Backend Apps Script) */}
        <GameRulesSection game={game} />
      </div>
    </section>
  );
}
