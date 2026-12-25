import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:kavix_learning/core/auth/auth_provider.dart';
import 'package:kavix_learning/core/config/app_config.dart';
import 'package:kavix_learning/shared/theme.dart';

class SignInScreen extends ConsumerStatefulWidget {
  const SignInScreen({super.key});

  @override
  ConsumerState<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends ConsumerState<SignInScreen> {
  bool _busy = false;

  Future<void> _signIn() async {
    setState(() => _busy = true);
    await ref.read(authProvider.notifier).signIn();
    if (mounted) setState(() => _busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final error = ref.watch(authProvider).error;
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(32),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.play_circle_fill, size: 72, color: kBrandViolet),
                const SizedBox(height: 16),
                Text('Kavix Learning', style: Theme.of(context).textTheme.headlineSmall),
                const SizedBox(height: 8),
                const Text(
                  'Kavix Learning is invite-only. Sign in with the account you were invited with.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: kMutedGray),
                ),
                const SizedBox(height: 32),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton.icon(
                    onPressed: _busy ? null : _signIn,
                    icon: _busy
                        ? const SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.login),
                    label: const Text('Sign in'),
                  ),
                ),
                if (error != null) ...[
                  const SizedBox(height: 16),
                  Text(error, textAlign: TextAlign.center, style: const TextStyle(color: kDangerRed)),
                ],
                const SizedBox(height: 24),
                TextButton(
                  onPressed: () => launchUrl(
                    Uri.parse(AppConfig.privacyPolicyUrl),
                    mode: LaunchMode.externalApplication,
                  ),
                  child: const Text('Privacy policy'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
