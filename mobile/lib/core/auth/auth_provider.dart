import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:kavix_learning/core/push/push_service.dart';
import 'package:kavix_learning/core/auth/auth_service.dart';

final authServiceProvider = Provider<AuthService>((ref) => Auth0AuthService());

enum AuthStatus { unknown, signedIn, signedOut }

class AuthState {
  final AuthStatus status;
  final AuthUser? user;
  final String? error;

  const AuthState({required this.status, this.user, this.error});

  bool get isSignedIn => status == AuthStatus.signedIn;
}

class AuthNotifier extends Notifier<AuthState> {
  @override
  AuthState build() {
    _restore();
    return const AuthState(status: AuthStatus.unknown);
  }

  Future<void> _restore() async {
    final user = await ref.read(authServiceProvider).restore();
    state = user == null
        ? const AuthState(status: AuthStatus.signedOut)
        : AuthState(status: AuthStatus.signedIn, user: user);
  }

  Future<void> signIn() async {
    try {
      final user = await ref.read(authServiceProvider).login();
      state = AuthState(status: AuthStatus.signedIn, user: user);
    } on Object catch (e) {
      state = AuthState(status: AuthStatus.signedOut, error: e.toString());
    }
  }

  Future<void> signOut() async {
    // Unregister the phone first: it needs the session that logout is about to clear.
    await ref.read(pushServiceProvider).stop();
    await ref.read(authServiceProvider).logout();
    state = const AuthState(status: AuthStatus.signedOut);
  }

  /// Called by the HTTP layer when a refresh did not rescue a 401.
  void sessionExpired() {
    if (state.status == AuthStatus.signedOut) return;
    state = const AuthState(
      status: AuthStatus.signedOut,
      error: 'Your session expired. Please sign in again.',
    );
  }
}

final authProvider =
    NotifierProvider<AuthNotifier, AuthState>(AuthNotifier.new);
