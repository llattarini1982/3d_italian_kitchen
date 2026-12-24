import { useLocalSearchParams } from 'expo-router';

import Studio from '@/studio/Studio';

export default function StudioRecipe() {
  const { recipeId } = useLocalSearchParams<{ recipeId: string }>();
  return <Studio recipeId={recipeId} />;
}
