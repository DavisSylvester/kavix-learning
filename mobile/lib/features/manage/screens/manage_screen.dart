import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:youtube_daily_digest/core/api/api_service.dart';
import 'package:youtube_daily_digest/features/manage/providers/blocks_provider.dart';
import 'package:youtube_daily_digest/features/videos/providers/videos_provider.dart';
import 'package:youtube_daily_digest/shared/widgets/common.dart';

class ManageScreen extends ConsumerWidget {
  const ManageScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final blocks = ref.watch(blocksProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Blocked')),
      body: blocks.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ErrorView(
          error: e,
          onRetry: () => ref.invalidate(blocksProvider),
        ),
        data: (list) => RefreshIndicator(
          onRefresh: () async => ref.refresh(blocksProvider.future),
          child: list.isEmpty
              ? ListView(children: const [
                  SizedBox(height: 120),
                  EmptyView(icon: Icons.block, message: 'Nothing is blocked.'),
                ])
              : ListView.separated(
                  padding: const EdgeInsets.only(bottom: 140),
                  itemCount: list.length,
                  separatorBuilder: (_, _) => const Divider(height: 1),
                  itemBuilder: (_, i) {
                    final b = list[i];
                    return ListTile(
                      leading: Icon(b.isChannel ? Icons.person_off_outlined : Icons.videocam_off_outlined),
                      title: Text(b.title ?? b.id),
                      subtitle: Text('${b.isChannel ? 'Channel' : 'Video'} - ${b.id}'),
                      trailing: TextButton(
                        child: const Text('Unblock'),
                        onPressed: () async {
                          final ok = await runGuarded(
                            context,
                            () => ref.read(apiServiceProvider).removeBlock(b.type, b.id),
                            success: 'Unblocked',
                          );
                          if (ok) {
                            ref.invalidate(blocksProvider);
                            ref.invalidate(videosProvider);
                          }
                        },
                      ),
                    );
                  },
                ),
        ),
      ),
    );
  }
}
