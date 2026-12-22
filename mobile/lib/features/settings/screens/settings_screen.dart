import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:youtube_daily_digest/core/auth/auth_provider.dart';
import 'package:youtube_daily_digest/core/config/app_config.dart';
import 'package:youtube_daily_digest/shared/widgets/common.dart';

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
