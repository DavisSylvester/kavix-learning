import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:youtube_daily_digest/router.dart';
import 'package:youtube_daily_digest/shared/theme.dart';

void main() {
  runApp(const ProviderScope(child: YouTubeDailyDigestApp()));
}

class YouTubeDailyDigestApp extends ConsumerWidget {
  const YouTubeDailyDigestApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return MaterialApp.router(
      title: 'YouTube Daily Digest',
      theme: buildAppTheme(),
      routerConfig: ref.watch(routerProvider),
      debugShowCheckedModeBanner: false,
    );
  }
}
