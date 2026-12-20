import { router } from 'expo-router';
import { useEffect } from 'react';

import { usePro } from '@/state/ProContext';
import { isRecipeLocked } from '@/state/proAccess';

/**
 * Sends non-Pro users to the paywall when they open a Pro recipe directly
 * (deep link, 3D Kitchen, steps or AR). Returns true while the content must stay hidden.
 */
export function useProRecipeGate(recipeId: string | undefined): boolean {
  const { isPro, isLoading } = usePro();
  const locked = !!recipeId && isRecipeLocked(recipeId, isPro);
  useEffect(() => {
    if (locked && !isLoading) router.replace('/paywall');
  }, [locked, isLoading]);
  return locked;
}
