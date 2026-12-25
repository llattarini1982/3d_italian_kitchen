import { Redirect } from 'expo-router';

/** Chef Studio is a web page: open it in Safari or Chrome. The iOS and Android apps have no studio. See Studio.web.tsx. */
export default function Studio(_props: { recipeId?: string; sceneId?: string }) {
  return <Redirect href="/" />;
}
