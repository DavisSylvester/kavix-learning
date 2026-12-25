import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:kavix_learning/shared/widgets/glass.dart';
import 'package:kavix_learning/core/auth/auth_provider.dart';
import 'package:kavix_learning/core/push/push_service.dart';
import 'package:kavix_learning/router.dart';
import 'package:kavix_learning/shared/theme.dart';

void main() {
  runApp(const ProviderScope(child: KavixLearningApp()));
}

class KavixLearningApp extends ConsumerWidget {
  const KavixLearningApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // Push follows the session: register after sign-in. Sign-out unregisters inside
    // AuthNotifier.signOut (before credentials are cleared); an expired session stops locally.
    ref.listen<AuthState>(authProvider, (prev, next) {
      final push = ref.read(pushServiceProvider);
      if (next.isSignedIn && !(prev?.isSignedIn ?? false)) {
        push.start();
      } else if (!next.isSignedIn && (prev?.isSignedIn ?? false)) {
        push.stop();
      }
    });
    return MaterialApp.router(
      title: 'Kavix Learning',
      theme: buildAppTheme(),
      routerConfig: ref.watch(routerProvider),
      debugShowCheckedModeBanner: false,
      builder: (context, child) =>
          GlassBackdrop(child: child ?? const SizedBox.shrink()),
    );
  }
}
