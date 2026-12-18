import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, LayoutGrid } from 'lucide-react';
import { GAMES_LIST, GameItem } from '../data/games';
import { GameIcon } from './GameIcon';

interface GameDropdownBarProps {
  activeGame: GameItem;
  onSelectGame: (game: GameItem) => void;
  onSelectAllGames: () => void;
}

export function GameDropdownBar({
  activeGame,
  onSelectGame,
  onSelectAllGames,
}: GameDropdownBarProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div className="border-b border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] transition-colors duration-200">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-13 flex items-center justify-end gap-4">
        <div ref={containerRef} className="relative">
          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            aria-expanded={open}
            aria-haspopup="listbox"
            className="min-h-[40px] inline-flex items-center gap-2.5 px-3 py-1.5 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] text-sm font-medium text-[#141413] dark:text-[#f4f3ee] hover:border-[#a8a29e] dark:hover:border-[#57534e] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1d4ed8] dark:focus-visible:ring-[#60a5fa]"
          >
            <GameIcon
              name={activeGame.icon}
              className="w-4 h-4 shrink-0 text-[#57534e] dark:text-[#a8a29e]"
            />
            <span className="truncate max-w-[180px] sm:max-w-[260px]">
              {activeGame.title}
            </span>
            <ChevronDown
              className={`w-4 h-4 text-[#78716c] dark:text-[#a8a29e] transition-transform duration-150 ${
                open ? 'rotate-180' : ''
              }`}
              strokeWidth={1.75}
            />
          </button>

          {open && (
            <div
              role="listbox"
              aria-label="Daftar Game"
              className="absolute right-0 mt-2 w-72 rounded-xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] shadow-lg shadow-black/10 dark:shadow-black/40 py-1.5 z-30"
            >
              <button
                type="button"
                role="option"
                aria-selected={false}
                onClick={() => {
                  setOpen(false);
                  onSelectAllGames();
                }}
                className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-sm text-[#57534e] dark:text-[#a8a29e] hover:bg-[#f3f1ec] dark:hover:bg-[#1e1e1b] hover:text-[#141413] dark:hover:text-[#f4f3ee] transition-colors min-h-[44px]"
              >
                <LayoutGrid className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span>Semua Daftar Game</span>
              </button>

              <div className="my-1 border-t border-[#e5e2dc] dark:border-[#2a2a26]" />

              {GAMES_LIST.map((game) => {
                const isSelected = activeGame.id === game.id;
                return (
                  <button
                    key={game.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      setOpen(false);
                      onSelectGame(game);
                    }}
                    className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 text-sm transition-colors min-h-[44px] ${
                      isSelected
                        ? 'bg-[#f3f1ec] dark:bg-[#1e1e1b] font-semibold text-[#1d4ed8] dark:text-[#60a5fa]'
                        : 'text-[#57534e] dark:text-[#a8a29e] hover:bg-[#f3f1ec] dark:hover:bg-[#1e1e1b] hover:text-[#141413] dark:hover:text-[#f4f3ee]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <GameIcon name={game.icon} className="w-4 h-4 shrink-0" />
                      <span className="truncate">{game.title}</span>
                    </span>
                    {isSelected && <Check className="w-4 h-4 shrink-0" strokeWidth={2} />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
