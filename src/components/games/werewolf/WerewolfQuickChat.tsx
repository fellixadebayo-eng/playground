import React, { useState } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import { QUICK_CHAT_PRESETS } from '../../../games/werewolf/constants';
import { ChatMessage, Role } from '../../../games/werewolf/types';

interface WerewolfQuickChatProps {
  title: string;
  messages: ChatMessage[];
  allowedCategories: (Role | 'refusal')[];
  defaultCategory: Role | 'refusal';
  disabled?: boolean;
  onSendMessage: (text: string, isPreset: boolean) => void;
}

export function WerewolfQuickChat({
  title,
  messages,
  allowedCategories,
  defaultCategory,
  disabled = false,
  onSendMessage,
}: WerewolfQuickChatProps) {
  const [selectedCategory, setSelectedCategory] = useState<Role | 'refusal'>(defaultCategory);
  const [customInput, setCustomInput] = useState('');

  const activePresetGroup = QUICK_CHAT_PRESETS[selectedCategory];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled || !customInput.trim()) return;
    onSendMessage(customInput.trim(), false);
    setCustomInput('');
  };

  return (
    <div className="rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-4 sm:p-5 space-y-4">
      <div className="flex items-center gap-2">
        <MessageSquare className="w-4 h-4 text-[#1d4ed8] dark:text-[#60a5fa]" />
        <h3 className="font-serif font-bold text-lg text-[#141413] dark:text-[#f4f3ee]">
          {title}
        </h3>
      </div>

      {/* Daftar Pesan */}
      <div className="max-h-48 overflow-y-auto space-y-2 rounded-xl border border-[#f3f1ec] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] p-3">
        {messages.length === 0 ? (
          <p className="text-xs text-[#78716c] dark:text-[#a8a29e] text-center py-3">
            Belum ada pesan. Pilih tombol Quick-Chat di bawah atau ketik pesan singkat.
          </p>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className="text-xs leading-relaxed">
              <span className="font-semibold text-[#141413] dark:text-[#f4f3ee]">
                {msg.senderName}:{' '}
              </span>
              <span className="text-[#57534e] dark:text-[#a8a29e]">{msg.text}</span>
            </div>
          ))
        )}
      </div>

      {/* Pemilih Kategori Quick-Chat Preset + Refusal */}
      {!disabled && (
        <>
          <div className="space-y-2.5">
            <div className="flex flex-wrap gap-1.5">
              {allowedCategories.map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`min-h-[36px] px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[#141413] text-[#faf9f6] dark:bg-[#f4f3ee] dark:text-[#0d0d0c]'
                        : 'border border-[#e5e2dc] dark:border-[#2a2a26] text-[#57534e] dark:text-[#a8a29e]'
                    }`}
                  >
                    {QUICK_CHAT_PRESETS[cat].label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col gap-1.5">
              {activePresetGroup.presets.map((presetText) => (
                <button
                  key={presetText}
                  type="button"
                  onClick={() => onSendMessage(presetText, true)}
                  className="min-h-[40px] px-3 py-2 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] hover:border-[#1d4ed8] dark:hover:border-[#60a5fa] text-left text-xs text-[#141413] dark:text-[#f4f3ee] transition-colors"
                >
                  {presetText}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="flex gap-2">
            <input
              type="text"
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              placeholder="Ketik pesan singkat..."
              className="flex-1 min-w-0 min-h-[42px] px-3 py-2 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-xs sm:text-sm text-[#141413] dark:text-[#f4f3ee] placeholder:text-[#78716c] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8] dark:focus:ring-[#60a5fa]"
            />
            <button
              type="submit"
              disabled={!customInput.trim()}
              aria-label="Kirim pesan"
              className="min-h-[42px] px-3.5 rounded-lg bg-[#1d4ed8] dark:bg-[#3b82f6] text-white disabled:opacity-40 inline-flex items-center justify-center shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </>
      )}
    </div>
  );
}
