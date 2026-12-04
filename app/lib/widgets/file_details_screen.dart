import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:share_plus/share_plus.dart';

import '../model.dart';
import '../theme.dart';
import 'text_viewer_screen.dart';

/// Screen for viewing file details and hex preview for general documents/files.
class FileDetailsScreen extends StatefulWidget {
  final MediaItem item;

  const FileDetailsScreen({super.key, required this.item});

  @override
  State<FileDetailsScreen> createState() => _FileDetailsScreenState();
}

class _FileDetailsScreenState extends State<FileDetailsScreen> {
  File? _file;
  int _fileSize = -1;
  DateTime? _lastModified;
  Uint8List? _firstBytes;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _loadFileDetails();
  }

  Future<void> _loadFileDetails() async {
    try {
      final f = File(widget.item.uri);
      if (await f.exists()) {
        final stat = await f.stat();
        Uint8List? bytes;
        try {
          final raf = await f.open(mode: FileMode.read);
          bytes = await raf.read(1024); // read first 1KB for preview
          await raf.close();
        } catch (_) {}

        if (mounted) {
          setState(() {
            _file = f;
            _fileSize = stat.size;
            _lastModified = stat.modified;
            _firstBytes = bytes;
            _loading = false;
          });
          return;
        }
      }
    } catch (_) {}

    if (mounted) {
      setState(() => _loading = false);
    }
  }

  void _copyPath() {
    Clipboard.setData(ClipboardData(text: widget.item.uri));
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('File path copied to clipboard'),
        duration: Duration(seconds: 2),
        backgroundColor: AppTheme.accent,
      ),
    );
  }

  void _share() {
    if (_file != null && _file!.existsSync()) {
      SharePlus.instance.share(
        ShareParams(
          files: [XFile(_file!.path)],
          text: widget.item.title,
        ),
      );
    }
  }

  String _formatHexDump(Uint8List bytes) {
    final buffer = StringBuffer();
    for (int i = 0; i < bytes.length; i += 16) {
      // Offset
      buffer.write(i.toRadixString(16).padLeft(6, '0'));
      buffer.write(': ');

      // Hex bytes
      final chunkEnd = (i + 16 < bytes.length) ? i + 16 : bytes.length;
      final chunk = bytes.sublist(i, chunkEnd);

      for (int j = 0; j < 16; j++) {
        if (j < chunk.length) {
          buffer.write(chunk[j].toRadixString(16).padLeft(2, '0'));
          buffer.write(' ');
        } else {
          buffer.write('   ');
        }
        if (j == 7) buffer.write(' ');
      }

      buffer.write(' |');
      // Printable ASCII
      for (final b in chunk) {
        if (b >= 32 && b <= 126) {
          buffer.write(String.fromCharCode(b));
        } else {
          buffer.write('.');
        }
      }
      buffer.write('|\n');
    }
    return buffer.toString();
  }

  @override
  Widget build(BuildContext context) {
    final ext = fileExtensionOf(widget.item.title).replaceAll('.', '').toUpperCase();

    return Scaffold(
      backgroundColor: AppTheme.bg,
      appBar: AppBar(
        backgroundColor: AppTheme.bg2,
        title: Text(widget.item.title, style: const TextStyle(fontSize: 16)),
        leading: IconButton(
          icon: const Icon(Icons.arrow_back, color: Colors.white),
          onPressed: () => Navigator.of(context).pop(),
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.share, color: Colors.white70),
            onPressed: _share,
          ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator(color: AppTheme.accent))
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                // Top Card
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: AppTheme.cardBg,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: Colors.white10),
                  ),
                  child: Row(
                    children: [
                      Container(
                        width: 56,
                        height: 56,
                        decoration: BoxDecoration(
                          color: AppTheme.accent.withAlpha(40),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Center(
                          child: Text(
                            ext.isEmpty ? 'FILE' : ext,
                            style: const TextStyle(
                              color: AppTheme.accent,
                              fontWeight: FontWeight.bold,
                              fontSize: 14,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              widget.item.title,
                              style: const TextStyle(
                                color: Colors.white,
                                fontWeight: FontWeight.bold,
                                fontSize: 16,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              _fileSize >= 0 ? '${humanSize(_fileSize)} ($_fileSize bytes)' : 'Unknown size',
                              style: const TextStyle(color: AppTheme.textSecondary, fontSize: 13),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 16),

                // Quick Action Buttons
                Row(
                  children: [
                    Expanded(
                      child: ElevatedButton.icon(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: const Color(0xFF232936),
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(vertical: 12),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                        ),
                        icon: const Icon(Icons.description, size: 18, color: Colors.lightBlueAccent),
                        label: const Text('Open as Text'),
                        onPressed: () {
                          Navigator.of(context).push(
                            MaterialPageRoute<void>(
                              builder: (_) => TextViewerScreen(item: widget.item),
                            ),
                          );
                        },
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: ElevatedButton.icon(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: const Color(0xFF232936),
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(vertical: 12),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                        ),
                        icon: const Icon(Icons.copy, size: 18, color: AppTheme.accent),
                        label: const Text('Copy Path'),
                        onPressed: _copyPath,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 20),

                // File details list
                Container(
                  decoration: BoxDecoration(
                    color: AppTheme.cardBg,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: Colors.white10),
                  ),
                  child: Column(
                    children: [
                      _detailTile(Icons.folder_open, 'Full Path', widget.item.uri),
                      const Divider(height: 1, color: Colors.white10),
                      if (_lastModified != null)
                        _detailTile(
                          Icons.access_time,
                          'Last Modified',
                          _lastModified.toString().split('.').first,
                        ),
                    ],
                  ),
                ),

                // Hex Dump Preview (if binary/text bytes available)
                if (_firstBytes != null && _firstBytes!.isNotEmpty) ...[
                  const SizedBox(height: 20),
                  const Text(
                    'RAW / HEX PREVIEW (FIRST 1 KB):',
                    style: TextStyle(
                      color: AppTheme.textSecondary,
                      fontSize: 12,
                      fontWeight: FontWeight.bold,
                      letterSpacing: 1,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: const Color(0xFF101216),
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(color: Colors.white12),
                    ),
                    child: SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      child: SelectableText(
                        _formatHexDump(_firstBytes!),
                        style: const TextStyle(
                          fontFamily: 'monospace',
                          fontSize: 11,
                          color: Color(0xFF7DD3FC),
                          height: 1.35,
                        ),
                      ),
                    ),
                  ),
                ],
              ],
            ),
    );
  }

  Widget _detailTile(IconData icon, String label, String value) {
    return Padding(
      padding: const EdgeInsets.all(12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 20, color: AppTheme.textSecondary),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(label, style: const TextStyle(color: AppTheme.textSecondary, fontSize: 11)),
                const SizedBox(height: 2),
                SelectableText(
                  value,
                  style: const TextStyle(color: Colors.white, fontSize: 13, height: 1.2),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
