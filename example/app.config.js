// Token comes from the environment (EXPO_PUBLIC_MAPSTRIX_ACCESS_TOKEN in .env, git-ignored).
module.exports = {
  name: 'Mapstrix Nav Example',
  slug: 'mapstrix-navigation-example',
  version: '0.1.0',
  orientation: 'default',
  userInterfaceStyle: 'automatic',
  android: { package: 'com.mapstrix.navigation.example', edgeToEdgeEnabled: true },
  ios: { bundleIdentifier: 'com.mapstrix.navigation.example', supportsTablet: true },
  plugins: ['@mapstrix/react-native-navigation'],
};
