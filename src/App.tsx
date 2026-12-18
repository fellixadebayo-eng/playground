import { useEffect, useState } from 'react';
import { GameContainer } from './components/GameContainer';
import { GameDropdownBar } from './components/GameDropdownBar';
import { GameGrid } from './components/GameGrid';
import { GAMES_LIST, GameItem } from './data/games';

function getGameFromHash(): GameItem | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash;
  if (hash.startsWith('#game/')) {
    const id = hash.replace('#game/', '').trim();
    return GAMES_LIST.find((g) => g.id === id) ?? null;
  }
  return null;
}

export default function App() {
  const [activeGame, setActiveGame] = useState<GameItem | null>(getGameFromHash);

  useEffect(() => {
    const handleHashChange = () => {
      setActiveGame(getGameFromHash());
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const handleOpenGame = (game: GameItem) => {
    setActiveGame(game);
    window.location.hash = `game/${game.id}`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigateHome = () => {
    setActiveGame(null);
    if (window.location.hash.startsWith('#game/')) {
      window.history.pushState(
        '',
        document.title,
        window.location.pathname + window.location.search
      );
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#faf9f6] text-[#141413] dark:bg-[#0d0d0c] dark:text-[#f4f3ee] transition-colors duration-200">
      {/* Dropdown Daftar Game hanya muncul saat berada di halaman game, rata kanan */}
      {activeGame && (
        <GameDropdownBar
          activeGame={activeGame}
          onSelectGame={handleOpenGame}
          onSelectAllGames={handleNavigateHome}
        />
      )}

      <main className="flex-1">
        {activeGame ? (
          <GameContainer game={activeGame} onBackHome={handleNavigateHome} />
        ) : (
          <GameGrid onOpenGame={handleOpenGame} />
        )}
      </main>
    </div>
  );
}
