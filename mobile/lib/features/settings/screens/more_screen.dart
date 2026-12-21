import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:youtube_daily_digest/shared/widgets/common.dart';

class MoreScreen extends StatelessWidget {
  const MoreScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final items = <(IconData, String, String)>[
      (Icons.history, 'Runs', '/more/runs'),
      (Icons.bar_chart, 'Stats', '/more/stats'),
      (Icons.block, 'Blocked videos & channels', '/more/manage'),
      (Icons.subscriptions_outlined, 'Subscriptions', '/more/subscriptions'),
      (Icons.settings_outlined, 'Settings & sign out', '/more/settings'),
    ];
    return Scaffold(
      appBar: AppBar(title: const Text('More'), actions: const [ServerStatusChip()]),
      body: ListView(
        children: [
          for (final (icon, label, path) in items)
            ListTile(
              leading: Icon(icon),
              title: Text(label),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => context.push(path),
            ),
        ],
      ),
    );
  }
}
