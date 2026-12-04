import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:photo_manager/photo_manager.dart';
import 'package:share_plus/share_plus.dart';

import '../model.dart';
import '../theme.dart';

/// Fullscreen photo viewer with pinch-to-zoom, pan, rotation, share and file info.
class ImageViewerScreen extends StatefulWidget {
  final MediaItem item;
  final Future<String> Function(AssetEntity asset)? pathResolver;

  const ImageViewerScreen({
    super.key,
    required this.item,
    this.pathResolver,
  });

  @override
  State<ImageViewerScreen> createState() => _ImageViewerScreenState();
}

class _ImageViewerScreenState extends State<ImageViewerScreen> {
  final TransformationController _transformController = TransformationController();
  File? _imageFile;
  bool _isNetwork = false;
  bool _loading = true;
  String? _error;
  bool _showUi = true;
  int _quarterTurns = 0;

  @override
  void initState() {
    super.initState();
    _loadFile();
  }

  @override
  void dispose() {
    _transformController.dispose();
    super.dispose();
  }

  Future<void> _loadFile() async {
    try {
      if (widget.item.uri.startsWith('http://') || widget.item.uri.startsWith('https://')) {
        if (mounted) {
          setState(() {
            _isNetwork = true;
            _loading = false;
          });
        }
        return;
      }

      if (widget.item.asset != null) {
        if (widget.pathResolver != null) {
          final p = await widget.pathResolver!(widget.item.asset!);
          if (mounted) setState(() { _imageFile = File(p); _loading = false; });
          return;
        }
        final f = await widget.item.asset!.file;
        if (f != null && mounted) {
          setState(() { _imageFile = f; _loading = false; });
          return;
        }
      } else if (widget.item.uri.isNotEmpty) {
        final f = File(widget.item.uri);
        if (f.existsSync() && mounted) {
          setState(() { _imageFile = f; _loading = false; });
          return;
        }
      }
      if (mounted) {
        setState(() {
          _error = 'Could not load image file.';
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = 'Error loading image: $e';
          _loading = false;
        });
      }
    }
  }

  void _share() {
    if (_imageFile != null) {
      SharePlus.instance.share(
        ShareParams(
          files: [XFile(_imageFile!.path)],
          text: widget.item.title,
        ),
      );
    } else if (_isNetwork) {
      SharePlus.instance.share(
        ShareParams(
          text: '${widget.item.title}: ${widget.item.uri}',
        ),
      );
    }
  }

  void _rotate() {
    setState(() {
      _quarterTurns = (_quarterTurns + 1) % 4;
    });
  }

  void _showInfo() {
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: const Color(0xFF1E232B),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
      ),
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Image Details',
              style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 16),
            _infoRow('Name', widget.item.title),
            if (widget.item.size > 0) _infoRow('Size', humanSize(widget.item.size)),
            _infoRow('Path', _imageFile?.path ?? widget.item.uri),
            const SizedBox(height: 12),
            ElevatedButton.icon(
              style: ElevatedButton.styleFrom(
                backgroundColor: AppTheme.accent,
                minimumSize: const Size.fromHeight(40),
              ),
              icon: const Icon(Icons.copy, size: 16),
              label: const Text('Copy Path'),
              onPressed: () {
                Clipboard.setData(ClipboardData(text: _imageFile?.path ?? widget.item.uri));
                Navigator.pop(ctx);
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(content: Text('Path copied to clipboard')),
                );
              },
            ),
          ],
        ),
      ),
    );
  }

  Widget _infoRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 60,
            child: Text(label, style: const TextStyle(color: AppTheme.textSecondary, fontSize: 13)),
          ),
          Expanded(
            child: Text(value, style: const TextStyle(color: Colors.white, fontSize: 13)),
          ),
        ],
      ),
    );
  }

  void _toggleZoom() {
    if (_transformController.value.isIdentity()) {
      _transformController.value = Matrix4.diagonal3Values(2.5, 2.5, 1.0);
    } else {
      _transformController.value = Matrix4.identity();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      body: Stack(
        children: [
          // Center zoomable image
          GestureDetector(
            onTap: () => setState(() => _showUi = !_showUi),
            onDoubleTap: _toggleZoom,
            child: Center(
              child: _loading
                  ? const CircularProgressIndicator(color: AppTheme.accent)
                  : _error != null
                      ? Padding(
                          padding: const EdgeInsets.all(24),
                          child: Text(_error!,
                              style: const TextStyle(color: Colors.white70),
                              textAlign: TextAlign.center),
                        )
                      : InteractiveViewer(
                          transformationController: _transformController,
                          minScale: 0.8,
                          maxScale: 6.0,
                          child: RotatedBox(
                            quarterTurns: _quarterTurns,
                            child: _isNetwork
                                ? Image.network(
                                    widget.item.uri,
                                    fit: BoxFit.contain,
                                    loadingBuilder: (_, child, progress) {
                                      if (progress == null) return child;
                                      return Center(
                                        child: CircularProgressIndicator(
                                          value: progress.expectedTotalBytes != null
                                              ? progress.cumulativeBytesLoaded /
                                                  progress.expectedTotalBytes!
                                              : null,
                                          color: AppTheme.accent,
                                        ),
                                      );
                                    },
                                    errorBuilder: (ctx, err, stack) => const Icon(
                                      Icons.broken_image,
                                      color: Colors.white38,
                                      size: 64,
                                    ),
                                  )
                                : Image.file(
                                    _imageFile!,
                                    fit: BoxFit.contain,
                                    errorBuilder: (ctx, err, stack) => const Icon(
                                      Icons.broken_image,
                                      color: Colors.white38,
                                      size: 64,
                                    ),
                                  ),
                          ),
                        ),
            ),
          ),

          // Top action bar
          AnimatedPositioned(
            duration: const Duration(milliseconds: 200),
            top: _showUi ? 0 : -100,
            left: 0,
            right: 0,
            child: Container(
              padding: EdgeInsets.only(
                top: MediaQuery.of(context).padding.top + 4,
                bottom: 12,
                left: 8,
                right: 8,
              ),
              decoration: const BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [
                    Color(0xD9000000),
                    Colors.transparent,
                  ],
                ),
              ),
              child: Row(
                children: [
                  IconButton(
                    icon: const Icon(Icons.arrow_back, color: Colors.white),
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                  const SizedBox(width: 4),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          widget.item.title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 16,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        if (widget.item.size > 0)
                          Text(
                            humanSize(widget.item.size),
                            style: const TextStyle(
                              color: Colors.white70,
                              fontSize: 12,
                            ),
                          ),
                      ],
                    ),
                  ),
                  IconButton(
                    icon: const Icon(Icons.rotate_right, color: Colors.white),
                    onPressed: _rotate,
                    tooltip: 'Rotate 90°',
                  ),
                  IconButton(
                    icon: const Icon(Icons.info_outline, color: Colors.white),
                    onPressed: _showInfo,
                    tooltip: 'Details',
                  ),
                  IconButton(
                    icon: const Icon(Icons.share, color: Colors.white),
                    onPressed: _share,
                    tooltip: 'Share',
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
