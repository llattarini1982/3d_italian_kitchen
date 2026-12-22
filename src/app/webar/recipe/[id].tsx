import { useLocalSearchParams } from 'expo-router';

import WebAR from '@/webar/WebAR';

export default function WebARRecipe() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <WebAR recipeId={id} />;
}
