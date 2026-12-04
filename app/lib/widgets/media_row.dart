import 'dart:io';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:photo_manager/photo_manager.dart';

import '../model.dart';
import '../theme.dart';

/// A single row in the Videos / Photos / Files / URL lists.
class MediaRow extends StatelessWidget {
  final MediaItem row;
  final VoidCallback onTap;
  final String helperLine;

  const MediaRow({
    super.key,
    required this.row,
    required this.onTap,
    required this.helperLine,
  });

  @override
  Widget build(BuildContext context) {
    final (icon, color) = _iconAndColor(row.kind);

    final String? sizeText = switch (row.kind) {
      RowKind.folder => row.sub,
      _ => row.size > 0 ? humanSize(row.size) : null,
    };

    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          child: Row(
            children: [
              // Thumbnail or icon box
              Container(
                width: 48,
                height: 48,
                decoration: AppTheme.iconBox(),
                clipBehavior: Clip.antiAlias,
                alignment: Alignment.center,
                child: _buildLeadingWidget(icon, color),
              ),
              const SizedBox(width: 12),
              // Text column
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      row.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: AppTheme.textPrimary,
                        fontSize: 15,
                        height: 1.2,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                    if (helperLine.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 2),
                        child: Text(
                          helperLine,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            color: AppTheme.textSecondary,
                            fontSize: 12,
                          ),
                        ),
                      ),
                  ],
                ),
              ),
              // Size / count chip
              if (sizeText != null && sizeText.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(left: 8),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                    decoration: AppTheme.chip(),
                    child: Text(
                      sizeText,
                      style: const TextStyle(color: AppTheme.textSecondary, fontSize: 11),
                    ),
                  ),
                ),
              const SizedBox(width: 6),
              const Icon(Icons.chevron_right, size: 20, color: AppTheme.textSecondary),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildLeadingWidget(IconData icon, Color color) {
    if (row.asset != null) {
      return _AssetThumbnail(
        asset: row.asset!,
        kind: row.kind,
        fallbackIcon: icon,
        fallbackColor: color,
      );
    }

    // Local image file preview
    if (row.kind == RowKind.image && row.uri.isNotEmpty && !row.uri.startsWith('http')) {
      final file = File(row.uri);
      if (file.existsSync()) {
        return Image.file(
          file,
          fit: BoxFit.cover,
          width: 48,
          height: 48,
          errorBuilder: (ctx, err, stack) => Icon(icon, size: 24, color: color),
        );
      }
    }

    return Icon(icon, size: 24, color: color);
  }

  (IconData, Color) _iconAndColor(RowKind kind) {
    switch (kind) {
      case RowKind.folder:
        return (Icons.folder, const Color(0xFFE6A800));
      case RowKind.folderBack:
        return (Icons.arrow_back, AppTheme.textSecondary);
      case RowKind.url:
        return (Icons.link, Colors.deepPurpleAccent);
      case RowKind.picked:
        return (Icons.insert_drive_file, AppTheme.textSecondary);
      case RowKind.video:
        return (Icons.play_circle_fill, AppTheme.accent);
      case RowKind.image:
        return (Icons.image, Colors.tealAccent);
      case RowKind.audio:
        return (Icons.audiotrack, Colors.amberAccent);
      case RowKind.text:
        return (Icons.description, Colors.lightBlueAccent);
      case RowKind.document:
        return (Icons.picture_as_pdf, Colors.redAccent);
      case RowKind.archive:
        return (Icons.inventory_2, Colors.orangeAccent);
    }
  }
}

class _AssetThumbnail extends StatelessWidget {
  final AssetEntity asset;
  final RowKind kind;
  final IconData fallbackIcon;
  final Color fallbackColor;

  const _AssetThumbnail({
    required this.asset,
    required this.kind,
    required this.fallbackIcon,
    required this.fallbackColor,
  });

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<Uint8List?>(
      future: asset.thumbnailDataWithSize(const ThumbnailSize(140, 140)),
      builder: (ctx, snapshot) {
        if (snapshot.connectionState == ConnectionState.done &&
            snapshot.hasData &&
            snapshot.data != null &&
            snapshot.data!.isNotEmpty) {
          return Stack(
            fit: StackFit.expand,
            children: [
              Image.memory(
                snapshot.data!,
                fit: BoxFit.cover,
                errorBuilder: (ctx, err, stack) => Icon(fallbackIcon, size: 24, color: fallbackColor),
              ),
              if (kind == RowKind.video)
                Container(
                  color: Colors.black38,
                  child: const Center(
                    child: Icon(Icons.play_arrow, size: 20, color: Colors.white),
                  ),
                ),
            ],
          );
        }
        return Icon(fallbackIcon, size: 24, color: fallbackColor);
      },
    );
  }
}
