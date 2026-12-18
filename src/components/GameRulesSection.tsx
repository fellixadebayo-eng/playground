import React, { useEffect, useRef, useState } from 'react';
import { Check, IndentDecrease, IndentIncrease, List, Pencil, X } from 'lucide-react';
import { GameItem } from '../data/games';
import { fetchGameRules, saveGameRules } from '../services/appsScriptRules';
import { BulletNode, parseRulesText } from '../utils/parseRulesText';

interface GameRulesSectionProps {
  game: GameItem;
}

function BulletList({ items, depth = 0 }: { items: BulletNode[]; depth?: number }) {
  const listStyle =
    depth === 0
      ? 'list-disc'
      : depth === 1
        ? 'list-[circle]'
        : 'list-[square]';

  return (
    <ul
      className={`${listStyle} pl-5 space-y-1.5 text-sm sm:text-[15px] leading-relaxed text-[#57534e] dark:text-[#a8a29e] ${
        depth > 0 ? 'mt-1.5' : ''
      }`}
    >
      {items.map((item, idx) => (
        <li key={`${depth}-${idx}`} className="pl-1">
          <span className="text-[#141413] dark:text-[#f4f3ee]">{item.text}</span>
          {item.children.length > 0 && <BulletList items={item.children} depth={depth + 1} />}
        </li>
      ))}
    </ul>
  );
}

export function GameRulesSection({ game }: GameRulesSectionProps) {
  const [rulesText, setRulesText] = useState<string>(game.defaultRules);
  const [draftText, setDraftText] = useState<string>(game.defaultRules);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setIsEditing(false);
    setFeedback(null);

    fetchGameRules(game.id, game.defaultRules).then((result) => {
      if (!active) return;
      setRulesText(result.content);
      setDraftText(result.content);
      setIsLoading(false);
    });

    return () => {
      active = false;
    };
  }, [game.id, game.defaultRules]);

  const adjustSelectedLines = (transform: (line: string) => string) => {
    const el = textareaRef.current;
    if (!el) return;

    const start = el.selectionStart;
    const end = el.selectionEnd;
    const value = draftText;

    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    const lineEndIndex = value.indexOf('\n', end);
    const lineEnd = lineEndIndex === -1 ? value.length : lineEndIndex;

    const selectedBlock = value.slice(lineStart, lineEnd);
    const lines = selectedBlock.split('\n');
    const updatedLines = lines.map(transform);
    const updatedBlock = updatedLines.join('\n');

    const nextValue = value.slice(0, lineStart) + updatedBlock + value.slice(lineEnd);
    const delta = updatedBlock.length - selectedBlock.length;

    setDraftText(nextValue);
    requestAnimationFrame(() => {
      el.focus();
      const nextStart = Math.max(lineStart, start + (lines.length === 1 ? delta : 0));
      const nextEnd = Math.max(lineStart, end + delta);
      el.setSelectionRange(nextStart, nextEnd);
    });
  };

  const handleIndent = () => {
    adjustSelectedLines((line) => '  ' + line);
  };

  const handleOutdent = () => {
    adjustSelectedLines((line) => {
      if (line.startsWith('  ')) return line.slice(2);
      if (line.startsWith('\t')) return line.slice(1);
      if (line.startsWith(' ')) return line.slice(1);
      return line;
    });
  };

  const handleToggleBullet = () => {
    adjustSelectedLines((line) => {
      const match = line.match(/^([ \t]*)(?:[-*•]\s+)(.*)$/);
      if (match) {
        return match[1] + match[2];
      }
      const leading = line.match(/^([ \t]*)/)?.[1] ?? '';
      return leading + '- ' + line.slice(leading.length);
    });
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) {
        handleOutdent();
      } else {
        handleIndent();
      }
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      const el = e.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;

      if (start !== end) return;

      const value = draftText;
      const lineStart = value.lastIndexOf('\n', start - 1) + 1;
      const currentLineBeforeCursor = value.slice(lineStart, start);
      const bulletMatch = currentLineBeforeCursor.match(/^([ \t]*[-*•]\s+)(.*)$/);

      if (bulletMatch) {
        e.preventDefault();
        const prefix = bulletMatch[1];
        const contentOnLine = bulletMatch[2];

        // Jika baris bullet masih kosong, hapus bullet agar bisa Enter bebas
        if (contentOnLine.trim() === '') {
          const nextValue = value.slice(0, lineStart) + '\n' + value.slice(start);
          setDraftText(nextValue);
          requestAnimationFrame(() => {
            el.setSelectionRange(lineStart + 1, lineStart + 1);
          });
          return;
        }

        // Lanjutkan bullet dengan indentasi yang sama di baris baru
        const insertion = '\n' + prefix;
        const nextValue = value.slice(0, start) + insertion + value.slice(end);
        setDraftText(nextValue);
        requestAnimationFrame(() => {
          const cursorPos = start + insertion.length;
          el.setSelectionRange(cursorPos, cursorPos);
        });
      }
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    setFeedback(null);
    const result = await saveGameRules(game.id, draftText);
    setRulesText(draftText);
    setIsSaving(false);
    setIsEditing(false);

    if (result.ok && result.source === 'apps-script') {
      setFeedback('Cara main tersimpan ke Google Apps Script.');
    } else if (result.ok) {
      setFeedback('Cara main tersimpan lokal. Hubungkan URL Apps Script untuk sinkronisasi cloud.');
    } else {
      setFeedback(`Tersimpan lokal (Apps Script gagal dihubungi: ${result.error}).`);
    }
  };

  const parsedBlocks = parseRulesText(rulesText);

  return (
    <div className="mt-10 pt-8 border-t border-[#e5e2dc] dark:border-[#2a2a26]">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <h2 className="font-serif font-bold text-2xl text-[#141413] dark:text-[#f4f3ee]">
          Cara Main
        </h2>

        {!isEditing && (
          <button
            type="button"
            onClick={() => {
              setDraftText(rulesText);
              setFeedback(null);
              setIsEditing(true);
            }}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] text-xs font-medium text-[#141413] dark:text-[#f4f3ee] hover:border-[#a8a29e] dark:hover:border-[#57534e] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1d4ed8] dark:focus-visible:ring-[#60a5fa]"
          >
            <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>{rulesText.trim() ? 'Edit Cara Main' : 'Tambah Cara Main'}</span>
          </button>
        )}
      </div>

      {feedback && !isEditing && (
        <p className="mb-4 text-xs text-[#57534e] dark:text-[#a8a29e]">{feedback}</p>
      )}

      {isLoading ? (
        <div className="py-6 text-sm text-[#78716c] dark:text-[#a8a29e]">
          Memuat cara main...
        </div>
      ) : isEditing ? (
        <div className="rounded-xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-4 sm:p-5">
          {/* Toolbar Pemformatan Bullet Bertingkat (Ramah Mobile & Desktop) */}
          <div className="flex flex-wrap items-center gap-2 pb-3 mb-3 border-b border-[#f3f1ec] dark:border-[#2a2a26]">
            <button
              type="button"
              onClick={handleToggleBullet}
              className="min-h-[40px] px-3 py-1.5 rounded-md border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-xs font-medium text-[#141413] dark:text-[#f4f3ee] hover:border-[#a8a29e] dark:hover:border-[#57534e] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <List className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Bullet</span>
            </button>

            <button
              type="button"
              onClick={handleIndent}
              className="min-h-[40px] px-3 py-1.5 rounded-md border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-xs font-medium text-[#141413] dark:text-[#f4f3ee] hover:border-[#a8a29e] dark:hover:border-[#57534e] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <IndentIncrease className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Sub-poin</span>
            </button>

            <button
              type="button"
              onClick={handleOutdent}
              className="min-h-[40px] px-3 py-1.5 rounded-md border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-xs font-medium text-[#141413] dark:text-[#f4f3ee] hover:border-[#a8a29e] dark:hover:border-[#57534e] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <IndentDecrease className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Kurangi Indent</span>
            </button>
          </div>

          <textarea
            ref={textareaRef}
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            onKeyDown={handleTextareaKeyDown}
            rows={9}
            placeholder={'- Tulis langkah utama di sini\n  - Tekan Tab atau tombol Sub-poin untuk bullet bertingkat\n- Tekan Enter untuk baris baru'}
            aria-label="Editor Cara Main"
            className="w-full rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] px-3.5 py-3 text-sm leading-relaxed text-[#141413] dark:text-[#f4f3ee] placeholder:text-[#78716c] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8] dark:focus:ring-[#60a5fa] resize-y"
          />

          <p className="mt-2.5 text-xs text-[#78716c] dark:text-[#a8a29e]">
            Tekan <span className="font-medium">Enter</span> untuk baris baru. Awali baris dengan{' '}
            <code className="font-mono">- </code> untuk poin dan{' '}
            <code className="font-mono">&nbsp;&nbsp;- </code> (atau tombol Sub-poin / Tab) untuk poin bertingkat.
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={isSaving}
              onClick={handleSave}
              className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#141413] text-[#faf9f6] dark:bg-[#f4f3ee] dark:text-[#0d0d0c] text-sm font-medium hover:opacity-90 disabled:opacity-50 transition-opacity inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Check className="w-4 h-4" strokeWidth={2} />
              <span>{isSaving ? 'Menyimpan...' : 'Simpan'}</span>
            </button>

            <button
              type="button"
              disabled={isSaving}
              onClick={() => {
                setDraftText(rulesText);
                setIsEditing(false);
              }}
              className="min-h-[44px] px-4 py-2.5 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] text-sm font-medium text-[#141413] dark:text-[#f4f3ee] hover:bg-[#f3f1ec] dark:hover:bg-[#1e1e1b] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
              <span>Batal</span>
            </button>
          </div>
        </div>
      ) : parsedBlocks.length === 0 ? (
        <p className="text-sm text-[#78716c] dark:text-[#a8a29e]">
          Belum ada panduan cara main. Klik &ldquo;Tambah Cara Main&rdquo; untuk menulis aturan permainan.
        </p>
      ) : (
        <div className="space-y-3 max-w-3xl">
          {parsedBlocks.map((block, index) => {
            if (block.type === 'spacer') {
              return <div key={`spacer-${index}`} className="h-2" aria-hidden="true" />;
            }
            if (block.type === 'list') {
              return <BulletList key={`list-${index}`} items={block.items} />;
            }
            return (
              <p
                key={`para-${index}`}
                className="text-sm sm:text-[15px] leading-relaxed text-[#57534e] dark:text-[#a8a29e]"
              >
                {block.lines.map((line, lineIdx) => (
                  <React.Fragment key={lineIdx}>
                    {lineIdx > 0 && <br />}
                    {line}
                  </React.Fragment>
                ))}
              </p>
            );
          })}
        </div>
      )}
    </div>
  );
}
