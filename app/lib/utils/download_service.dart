import 'dart:io';

import 'package:http/http.dart' as http;
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:photo_manager/photo_manager.dart';

/// Saves the current media to the device's Movies / Downloads folder.
///
/// Mirrors the Java `MediaDownloader` — handles three source kinds:
///  * http(s) URL — streamed to disk.
///  * a device video (photo_manager asset) — copied out of the cache.
///  * a picked local file path — copied.
class DownloadService {
  /// Returns the absolute path of the saved file, or null on failure.
  /// [source] is either an http(s) url or a local file path.
  /// [asset] is provided for device videos so we can resolve the real bytes.
  static Future<String?> download({
    required String source,
    String displayName = 'media',
    AssetEntity? asset,
  }) async {
    try {
      final dir = await _targetDir();
      final ext = _guessExt(source, displayName);
      final base = _clean(displayName.isEmpty ? 'media' : displayName);
      final name = '$base.$ext';

      // De-dupe: if the exact file exists, add a counter.
      var outFile = File(p.join(dir, name));
      var n = 1;
      while (outFile.existsSync()) {
        outFile = File(p.join(dir, '${base}_${n++}.$ext'));
      }

      if (source.startsWith('http://') || source.startsWith('https://')) {
        await _downloadHttp(source, outFile);
      } else if (asset != null) {
        // Device video: read from the asset's cached file.
        final src = await asset.file;
        if (src == null) return null;
        await src.copy(outFile.path);
      } else {
        // Local file path.
        await File(source).copy(outFile.path);
      }
      return outFile.path;
    } catch (_) {
      return null;
    }
  }

  /// Android 13+ media goes to the shared Movies dir; fallback to the app dir.
  static Future<String> _targetDir() async {
    final base = await getApplicationDocumentsDirectory();
    final dir = Directory(p.join(base.path, 'TPlayerDownloads'));
    if (!dir.existsSync()) dir.createSync(recursive: true);
    return dir.path;
  }

  static Future<void> _downloadHttp(String url, File out) async {
    final client = http.Client();
    final req = http.Request('GET', Uri.parse(url));
    final res = await client.send(req);
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw Exception('HTTP ${res.statusCode}');
    }
    // Stream directly to disk so large files don't sit in memory.
    await res.stream.pipe(out.openWrite());
    client.close();
  }

  static String _clean(String s) {
    var v = s.replaceAll(RegExp(r'[\\/:*?"<>|]'), '_').trim();
    if (v.isEmpty) return 'media';
    if (v.length > 60) v = v.substring(0, 60);
    return v;
  }

  static String _guessExt(String source, String displayName) {
    final name = displayName.isNotEmpty ? displayName : source;
    final dot = name.lastIndexOf('.');
    if (dot >= 0 && dot < name.length - 1) {
      final e = name.substring(dot + 1).toLowerCase();
      if (e.length <= 5 && RegExp(r'[a-z0-9]+').hasMatch(e)) return e;
    }
    if (source.startsWith('http')) {
      final low = source.toLowerCase();
      for (final e in ['mp4', 'mkv', 'webm', 'm4v', 'mov', 'mp3', 'm4a', 'aac',
          'flac', 'wav', '3gp', 'ts']) {
        if (low.endsWith('.$e')) return e;
      }
      if (low.contains('.m3u8')) return 'm3u8';
    }
    return 'mp4';
  }
}
