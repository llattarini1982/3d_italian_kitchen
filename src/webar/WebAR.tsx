import { Redirect } from 'expo-router';

import { findStation } from './stations';

/** In the iOS and Android apps the WebAR links open the native AR chef instead. See WebAR.web.tsx. */
export default function WebAR({ recipeId }: { recipeId: string }) {
  return <Redirect href={{ pathname: '/ar/[id]', params: { id: findStation(recipeId)?.recipeId ?? recipeId } }} />;
}
