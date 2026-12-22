import 'package:flutter/material.dart';
import 'package:youtube_daily_digest/features/videos/widgets/filter_sheet.dart';

const List<int> kMaxAgePresets = [7, 30, 90, 365];

/// "Published within N days" selector: presets, custom, or none.
class MaxAgePicker extends StatelessWidget {
  final int? value;
  final ValueChanged<int?> onChanged;

  const MaxAgePicker({super.key, required this.value, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    final isCustom = value != null && !kMaxAgePresets.contains(value);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text('Published within', style: TextStyle(fontWeight: FontWeight.w600)),
        const SizedBox(height: 6),
        Wrap(
          spacing: 6,
          runSpacing: 0,
          children: [
            ChoiceChip(
              label: const Text('None'),
              selected: value == null,
              onSelected: (_) => onChanged(null),
            ),
            for (final d in kMaxAgePresets)
              ChoiceChip(
                label: Text('$d d'),
                selected: value == d,
                onSelected: (_) => onChanged(d),
              ),
            ChoiceChip(
              label: Text(isCustom ? '$value d' : 'Custom'),
              selected: isCustom,
              onSelected: (_) async {
                final v = await askCustomDays(context);
                if (v != null) onChanged(v);
              },
            ),
          ],
        ),
      ],
    );
  }
}
