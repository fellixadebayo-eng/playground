import { Dices, Disc, EyeOff, Hash, Moon, Plus, Puzzle } from 'lucide-react';
import { GameIconKey } from '../data/games';

interface GameIconProps {
  name: GameIconKey;
  className?: string;
}

export function GameIcon({ name, className = 'w-5 h-5' }: GameIconProps) {
  switch (name) {
    case 'wheel':
      return <Disc className={className} strokeWidth={1.75} aria-hidden="true" />;
    case 'dice':
      return <Dices className={className} strokeWidth={1.75} aria-hidden="true" />;
    case 'counter':
      return <Hash className={className} strokeWidth={1.75} aria-hidden="true" />;
    case 'werewolf':
      return <Moon className={className} strokeWidth={1.75} aria-hidden="true" />;
    case 'undercover':
      return <EyeOff className={className} strokeWidth={1.75} aria-hidden="true" />;
    case 'puzzle':
      return <Puzzle className={className} strokeWidth={1.75} aria-hidden="true" />;
    case 'plus':
    default:
      return <Plus className={className} strokeWidth={1.75} aria-hidden="true" />;
  }
}
