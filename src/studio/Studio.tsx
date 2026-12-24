import { Redirect } from 'expo-router';

/** Chef Studio is a web page: open it in Safari or Chrome. In the iOS and Android apps the Studio tab opens that page. See Studio.web.tsx. */
export default function Studio(_props: { recipeId?: string; sceneId?: string }) {
  return <Redirect href="/" />;
}
