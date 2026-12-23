import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:kavix_learning/router.dart';
import 'package:kavix_learning/shared/theme.dart';

void main() {
  runApp(const ProviderScope(child: KavixLearningApp()));
}

class KavixLearningApp extends ConsumerWidget {
  const KavixLearningApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return MaterialApp.router(
      title: 'Kavix Learning',
      theme: buildAppTheme(),
      routerConfig: ref.watch(routerProvider),
      debugShowCheckedModeBanner: false,
    );
  }
}
