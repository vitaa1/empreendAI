'use client';

import type { Suggestion } from '@/lib/suggestions';

interface SuggestionCardsProps {
  suggestions: Suggestion[];
  onSelect: (prompt: string) => void;
}

export function SuggestionCards({ suggestions, onSelect }: SuggestionCardsProps) {
  if (suggestions.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-3 px-6 pb-2">
      {suggestions.map((suggestion) => (
        // key pelo tipo: o SuggestionsService emite no máximo um card por
        // tipo de sugestão — não trocar por índice.
        <button
          key={suggestion.type}
          type="button"
          onClick={() => onSelect(suggestion.prompt)}
          className="max-w-xs cursor-pointer border-2 border-rule bg-white/40 px-4 py-3 text-left transition-colors hover:border-ink"
        >
          <span className="block font-display text-xs font-bold uppercase tracking-wide">
            {suggestion.title}
          </span>
          <span className="mt-1 block text-sm text-ink/70">{suggestion.description}</span>
        </button>
      ))}
    </div>
  );
}
