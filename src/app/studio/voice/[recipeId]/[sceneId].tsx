import { useLocalSearchParams } from 'expo-router';

import Studio from '@/studio/Studio';

export default function StudioScene() {
  const { recipeId, sceneId } = useLocalSearchParams<{ recipeId: string; sceneId: string }>();
  return <Studio recipeId={recipeId} sceneId={sceneId} />;
}
