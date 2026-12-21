import 'package:auth0_flutter/auth0_flutter.dart';
import 'package:youtube_daily_digest/core/config/app_config.dart';

/// The signed-in user as far as the UI cares.
class AuthUser {
  final String? email;
  final String? name;
  final String sub;

  const AuthUser({required this.sub, this.email, this.name});
}

/// Thin seam over Auth0 so the HTTP layer and screens can be tested with a fake.
abstract class AuthService {
  /// Returns the stored user if valid (or refreshable) credentials exist.
  Future<AuthUser?> restore();

  /// Runs the Universal Login (Authorization Code + PKCE) flow.
  Future<AuthUser> login();

  /// A current access token; refreshes it if it is about to expire.
  Future<String?> accessToken();

  /// Forces a refresh-token exchange and returns the new access token, or
  /// null when the session can no longer be renewed.
  Future<String?> forceRefresh();

  /// Clears local credentials and the Auth0 session.
  Future<void> logout();
}

class Auth0AuthService implements AuthService {
  final Auth0 _auth0;

  Auth0AuthService({Auth0? auth0})
      : _auth0 = auth0 ?? Auth0(AppConfig.auth0Domain, AppConfig.auth0ClientId);

  AuthUser _toUser(UserProfile profile) => AuthUser(
        sub: profile.sub,
        email: profile.email,
        name: profile.name,
      );

  @override
  Future<AuthUser?> restore() async {
    try {
      final has = await _auth0.credentialsManager.hasValidCredentials();
      if (!has) return null;
      final creds = await _auth0.credentialsManager.credentials();
      return _toUser(creds.user);
    } on Object {
      return null;
    }
  }

  @override
  Future<AuthUser> login() async {
    final creds = await _auth0
        .webAuthentication(scheme: AppConfig.auth0Scheme)
        .login(
          audience: AppConfig.auth0Audience,
          scopes: AppConfig.auth0Scopes,
        );
    return _toUser(creds.user);
  }

  @override
  Future<String?> accessToken() async {
    try {
      final creds = await _auth0.credentialsManager.credentials();
      return creds.accessToken;
    } on Object {
      return null;
    }
  }

  @override
  Future<String?> forceRefresh() async {
    try {
      final creds = await _auth0.credentialsManager.renewCredentials();
      return creds.accessToken;
    } on Object {
      return null;
    }
  }

  @override
  Future<void> logout() async {
    try {
      await _auth0.webAuthentication(scheme: AppConfig.auth0Scheme).logout();
    } on Object {
      // Browser session may already be gone; still clear local credentials.
    }
    await _auth0.credentialsManager.clearCredentials();
  }
}
