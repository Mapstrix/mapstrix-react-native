// Token comes from the environment (EXPO_PUBLIC_MAPSTRIX_ACCESS_TOKEN in .env, git-ignored).
module.exports = {
  name: 'Mapstrix Nav Example',
  slug: 'mapstrix-navigation-example',
  version: '0.1.0',
  orientation: 'default',
  userInterfaceStyle: 'automatic',
  android: { package: 'com.mapstrix.navigation.example', edgeToEdgeEnabled: true },
  ios: { bundleIdentifier: 'com.mapstrix.navigation.example', supportsTablet: true },
  // MAPSTRIX_CARPLAY=1 adds CarPlay. On a real iPhone that needs Apple's permission for your App ID.
  plugins: ['@mapstrix/react-native-navigation/scene-lifecycle', ['@mapstrix/react-native-navigation', { carPlay: process.env.MAPSTRIX_CARPLAY === '1' }]],
};
