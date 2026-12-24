import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:kavix_learning/core/auth/auth_provider.dart';
import 'package:kavix_learning/core/config/app_config.dart';
import 'package:kavix_learning/shared/widgets/common.dart';

class SettingsScreen extends ConsumerWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authProvider).user;
    return Scaffold(
      appBar: AppBar(title: const Text('Settings')),
      body: ListView(
        children: [
          ListTile(
            leading: const CircleAvatar(child: Icon(Icons.person)),
            title: Text(user?.email ?? user?.name ?? 'Signed in'),
            subtitle: const Text('Signed in with Auth0'),
          ),
          const Divider(),
          const ListTile(
            leading: Icon(Icons.dns_outlined),
            title: Text('API server'),
            subtitle: Text(AppConfig.apiBaseUrl),
            trailing: ServerStatusChip(),
          ),
          const Divider(),
          ListTile(
            leading: const Icon(Icons.privacy_tip_outlined),
            title: const Text('Privacy policy'),
            trailing: const Icon(Icons.open_in_new),
            onTap: () => launchUrl(
              Uri.parse(AppConfig.privacyPolicyUrl),
              mode: LaunchMode.externalApplication,
            ),
          ),
          ListTile(
            leading: const Icon(Icons.delete_outline),
            title: const Text('Delete my account'),
            subtitle: const Text('Email a deletion request; data is removed within 30 days'),
            onTap: () => launchUrl(
              Uri(
                scheme: 'mailto',
                path: AppConfig.supportEmail,
                queryParameters: {'subject': 'Kavix Learning account deletion'},
              ),
            ),
          ),
          const Divider(),
          Padding(
            padding: const EdgeInsets.all(16),
            child: OutlinedButton.icon(
              icon: const Icon(Icons.logout),
              label: const Text('Sign out'),
              onPressed: () => ref.read(authProvider.notifier).signOut(),
            ),
          ),
        ],
      ),
    );
  }
}
