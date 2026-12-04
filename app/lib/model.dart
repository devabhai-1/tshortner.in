import 'package:photo_manager/photo_manager.dart';

/// Row kinds for the library screen and file viewer system.
enum RowKind {
  folder,
  video,
  image,
  audio,
  text,
  document,
  archive,
  picked,
  url,
  folderBack,
}

/// One row in the Videos / Photos / Files / URL lists.
class MediaItem {
  /// Playable locator. For device assets: `pm:assetId:ID`;
  /// for picked files a file path; for URLs the URL itself.
  final String uri;

  /// Display title.
  final String title;

  /// Size in bytes, or -1 when unknown.
  final int size;

  /// For device assets, the photo-manager asset entity.
  final AssetEntity? asset;

  /// Helper line shown under the title (folder name / path / count).
  final String? sub;

  final RowKind kind;

  const MediaItem({
    required this.uri,
    required this.title,
    required this.kind,
    this.size = -1,
    this.asset,
    this.sub,
  });

  /// Shorten a URL the way the player did.
  static String shortenUrl(String u) {
    try {
      final p = Uri.tryParse(u);
      if (p == null || !p.hasAuthority) return u;
      final segs = p.pathSegments;
      if (segs.isNotEmpty) {
        return '${p.host}/${segs.last}';
      }
      return p.host;
    } catch (_) {
      return u;
    }
  }
}

/// Human-friendly size formatting.
String humanSize(int bytes) {
  if (bytes <= 0) return '';
  if (bytes < 1024) return '$bytes B';
  double kb = bytes / 1024.0;
  if (kb < 1024) return '${kb.round()} KB';
  double mb = kb / 1024.0;
  if (mb < 1024) return '${mb.toStringAsFixed(1)} MB';
  return '${(mb / 1024.0).toStringAsFixed(1)} GB';
}

/// Extracts lowercase file extension with dot (e.g. ".mp4", ".txt").
String fileExtensionOf(String pathOrName) {
  final clean = pathOrName.split('?').first.split('#').first;
  final idx = clean.lastIndexOf('.');
  if (idx < 0) return '';
  return clean.substring(idx).toLowerCase();
}

/// Checks if extension matches any in list.
bool _hasExt(String pathOrName, List<String> extensions) {
  final ext = fileExtensionOf(pathOrName);
  return extensions.contains(ext);
}

/// Video formats supported by player engine.
bool isVideoExt(String path) {
  return _hasExt(path, [
    '.mp4', '.mkv', '.webm', '.avi', '.mov', '.flv',
    '.wmv', '.3gp', '.ts', '.m4v', '.mpg', '.mpeg',
    '.vob', '.ogv', '.rmvb', '.divx', '.asf'
  ]);
}

/// Audio formats supported by audio player engine.
bool isAudioExt(String path) {
  return _hasExt(path, [
    '.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac',
    '.opus', '.wma', '.amr', '.mid', '.midi', '.aiff',
    '.ac3', '.ra'
  ]);
}

/// Image formats supported by image viewer.
bool isImageExt(String path) {
  return _hasExt(path, [
    '.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp',
    '.svg', '.ico', '.heic', '.heif', '.tiff', '.tif'
  ]);
}

/// Text & code formats readable in TextViewerScreen.
bool isTextExt(String path) {
  return _hasExt(path, [
    '.txt', '.log', '.json', '.xml', '.html', '.htm',
    '.css', '.js', '.ts', '.jsx', '.tsx', '.dart',
    '.py', '.java', '.c', '.cpp', '.h', '.hpp',
    '.cs', '.php', '.rb', '.go', '.rs', '.sql',
    '.sh', '.bat', '.cmd', '.ps1', '.md', '.markdown',
    '.csv', '.tsv', '.yaml', '.yml', '.ini', '.conf',
    '.cfg', '.env', '.properties', '.gradle', '.kts',
    '.toml', '.diff', '.patch'
  ]);
}

/// Document formats.
bool isDocumentExt(String path) {
  return _hasExt(path, [
    '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt',
    '.pptx', '.odt', '.ods', '.odp', '.rtf'
  ]);
}

/// Archive & compressed file formats.
bool isArchiveExt(String path) {
  return _hasExt(path, [
    '.zip', '.rar', '.7z', '.tar', '.gz', '.bz2',
    '.xz', '.apk', '.iso', '.dmg'
  ]);
}

/// Detects the most appropriate [RowKind] for a given file name or path.
RowKind detectRowKind(String path) {
  if (isVideoExt(path)) return RowKind.video;
  if (isAudioExt(path)) return RowKind.audio;
  if (isImageExt(path)) return RowKind.image;
  if (isTextExt(path)) return RowKind.text;
  if (isDocumentExt(path)) return RowKind.document;
  if (isArchiveExt(path)) return RowKind.archive;
  return RowKind.picked;
}
