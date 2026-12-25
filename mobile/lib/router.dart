import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:kavix_learning/shared/widgets/glass.dart';
import 'package:kavix_learning/core/auth/auth_provider.dart';
import 'package:kavix_learning/features/auth/screens/sign_in_screen.dart';
import 'package:kavix_learning/features/digest/screens/digest_screen.dart';
import 'package:kavix_learning/features/manage/screens/manage_screen.dart';
import 'package:kavix_learning/features/player/providers/player_provider.dart';
import 'package:kavix_learning/features/player/widgets/player_overlay.dart';
import 'package:kavix_learning/features/queue/providers/queue_provider.dart';
import 'package:kavix_learning/features/queue/screens/queue_screen.dart';
import 'package:kavix_learning/features/runs/screens/runs_screen.dart';
import 'package:kavix_learning/features/runs/screens/stats_screen.dart';
import 'package:kavix_learning/features/settings/screens/more_screen.dart';
import 'package:kavix_learning/features/settings/screens/settings_screen.dart';
import 'package:kavix_learning/features/subscriptions/screens/subscriptions_screen.dart';
import 'package:kavix_learning/features/topics/providers/topics_provider.dart';
import 'package:kavix_learning/features/topics/screens/topics_screen.dart';
import 'package:kavix_learning/features/videos/providers/videos_provider.dart';
import 'package:kavix_learning/features/videos/screens/videos_screen.dart';

/// Where an unauthenticated / authenticated user should be sent, or null to
/// stay. Pure so it can be unit tested.
String? authRedirect(AuthStatus status, String location) {
  switch (status) {
    case AuthStatus.unknown:
      return location == '/splash' ? null : '/splash';
    case AuthStatus.signedOut:
      return location == '/sign-in' ? null : '/sign-in';
    case AuthStatus.signedIn:
      return (location == '/sign-in' || location == '/splash') ? '/topics' : null;
  }
}

final routerProvider = Provider<GoRouter>((ref) {
  final refresh = ValueNotifier<int>(0);
  ref.onDispose(refresh.dispose);

  ref.listen<AuthState>(authProvider, (prev, next) {
    if (prev?.status == AuthStatus.signedIn && next.status != AuthStatus.signedIn) {
      // Drop the previous user's data and stop playback.
      ref.read(playerProvider.notifier).close();
      ref.invalidate(topicsProvider);
      ref.invalidate(videosProvider);
      ref.invalidate(queueProvider);
    }
    refresh.value++;
  });

  return GoRouter(
    initialLocation: '/splash',
    refreshListenable: refresh,
    redirect: (context, state) =>
        authRedirect(ref.read(authProvider).status, state.matchedLocation),
    routes: [
      GoRoute(
        path: '/splash',
        builder: (_, _) => const Scaffold(body: Center(child: CircularProgressIndicator())),
      ),
      GoRoute(path: '/sign-in', builder: (_, _) => const SignInScreen()),
      StatefulShellRoute.indexedStack(
        builder: (context, state, shell) => AppShell(shell: shell),
        branches: [
          StatefulShellBranch(routes: [
            GoRoute(path: '/topics', builder: (_, _) => const TopicsScreen()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/videos', builder: (_, _) => const VideosScreen()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/queue', builder: (_, _) => const QueueScreen()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/digest', builder: (_, _) => const DigestScreen()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
              path: '/more',
              builder: (_, _) => const MoreScreen(),
              routes: [
                GoRoute(path: 'runs', builder: (_, _) => const RunsScreen(), routes: [
                  GoRoute(
                    path: ':id',
                    builder: (_, state) => RunDetailScreen(runId: state.pathParameters['id']!),
                  ),
                ]),
                GoRoute(path: 'stats', builder: (_, _) => const StatsScreen()),
                GoRoute(path: 'manage', builder: (_, _) => const ManageScreen()),
                GoRoute(path: 'subscriptions', builder: (_, _) => const SubscriptionsScreen()),
                GoRoute(path: 'settings', builder: (_, _) => const SettingsScreen()),
              ],
            ),
          ]),
        ],
      ),
    ],
  );
});

class AppShell extends ConsumerWidget {
  final StatefulNavigationShell shell;

  const AppShell({super.key, required this.shell});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final active = ref.watch(playerProvider.select((s) => s.active));
    final expanded = ref.watch(playerProvider.select((s) => s.expanded));

    return PopScope(
      canPop: !expanded,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && expanded) ref.read(playerProvider.notifier).collapse();
      },
      child: Stack(
        children: [
          Scaffold(
            body: shell,
            bottomNavigationBar: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                // Reserves the space the docked mini player is drawn into.
                if (active && !expanded) const SizedBox(height: kMiniPlayerHeight),
                GlassBar(
                  topRim: true,
                  child: NavigationBar(
                    height: kNavBarHeight,
                    selectedIndex: shell.currentIndex,
                    onDestinationSelected: (index) => shell.goBranch(
                      index,
                      initialLocation: index == shell.currentIndex,
                    ),
                    destinations: const [
                      NavigationDestination(
                        icon: Icon(Icons.search_outlined),
                        selectedIcon: Icon(Icons.search),
                        label: 'Topics',
                      ),
                      NavigationDestination(
                        icon: Icon(Icons.video_library_outlined),
                        selectedIcon: Icon(Icons.video_library),
                        label: 'Videos',
                      ),
                      NavigationDestination(
                        icon: Icon(Icons.queue_music_outlined),
                        selectedIcon: Icon(Icons.queue_music),
                        label: 'Queue',
                      ),
                      NavigationDestination(
                        icon: Icon(Icons.article_outlined),
                        selectedIcon: Icon(Icons.article),
                        label: 'Digest',
                      ),
                      NavigationDestination(
                        icon: Icon(Icons.more_horiz),
                        selectedIcon: Icon(Icons.more_horiz),
                        label: 'More',
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const PlayerOverlay(),
        ],
      ),
    );
  }
}
