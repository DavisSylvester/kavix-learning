/// Build-time configuration. Override with `--dart-define=NAME=value`.
///
/// Only public values live here (the Auth0 Native app uses PKCE and has no
/// client secret).
class AppConfig {
  AppConfig._();

  /// API origin without the `/v1` suffix. Android emulator -> host machine.
  static const String apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://10.0.2.2:3101',
  );

  static const String auth0Domain = String.fromEnvironment(
    'AUTH0_DOMAIN',
    defaultValue: 'auth-mgmt-it.us.auth0.com',
  );

  static const String auth0ClientId = String.fromEnvironment(
    'AUTH0_CLIENT_ID',
    defaultValue: 'gZ9YYmEUV7r0dIVc4NWJyFcytGky2s5O',
  );

  static const String auth0Audience = String.fromEnvironment(
    'AUTH0_AUDIENCE',
    defaultValue: 'https://api.youtube-digest.local',
  );

  /// Custom URL scheme; must match `auth0Scheme` in android/app/build.gradle.kts.
  static const String auth0Scheme = 'kavixlearning';

  static const Set<String> auth0Scopes = {
    'openid',
    'profile',
    'email',
    'offline_access',
  };

  /// Public privacy policy (also the account deletion instructions).
  static const String privacyPolicyUrl = 'https://kavixlearning.dsylvester.ai/privacy';

  /// Where account deletion requests go; the policy page explains the process.
  static const String supportEmail = 'dsylvesteriii@gmail.com';

  /// Base URL for authenticated `/v1` calls.
  static String get v1Url => '${apiBaseUrl.replaceAll(RegExp(r'/+$'), '')}/v1';

  /// Base URL for unauthenticated root routes such as `/ready`.
  static String get rootUrl => apiBaseUrl.replaceAll(RegExp(r'/+$'), '');
}
