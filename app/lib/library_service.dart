import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:photo_manager/photo_manager.dart';

import 'model.dart';

/// Loads and groups the device's video, photo, audio and file library.
class LibraryService {
  static const String _tag = 'LibraryService';

  /// All video rows currently on the device.
  List<MediaItem> deviceVideos = [];

  /// All photo/image rows currently on the device.
  List<MediaItem> devicePhotos = [];

  /// All audio rows currently on the device.
  List<MediaItem> deviceAudios = [];

  /// The distinct folder keys that contain videos.
  List<String> videoFolderKeys = [];

  /// The distinct folder keys that contain photos.
  List<String> photoFolderKeys = [];

  /// All distinct folder keys.
  List<String> folderKeys = [];

  /// Map of folder key -> video rows in that folder.
  Map<String, List<MediaItem>> videosByFolder = {};

  /// Map of folder key -> photo rows in that folder.
  Map<String, List<MediaItem>> photosByFolder = {};

  /// Map of folder key -> all media items in that folder.
  Map<String, List<MediaItem>> itemsByFolder = {};

  /// Permission status flag.
  bool hasPermission = false;

  /// Resolve the playable / viewable file for a device media asset.
  final Map<String, String> _pathCache = {};

  Future<String> pathFor(AssetEntity asset) async {
    final cached = _pathCache[asset.id];
    if (cached != null && File(cached).existsSync()) {
      return cached;
    }
    final file = await asset.file;
    if (file == null) {
      throw StateError('Could not read file for asset ${asset.id}');
    }
    _pathCache[asset.id] = file.path;
    return file.path;
  }

  /// Open app settings page if user denied permission.
  Future<void> openSettings() async {
    await PhotoManager.openSetting();
  }

  /// Explicitly request media permission.
  Future<bool> requestPermission() async {
    hasPermission = await _mediaPermissionGranted();
    return hasPermission;
  }

  /// Load (or reload) the device media library.
  Future<bool> load() async {
    deviceVideos = [];
    devicePhotos = [];
    deviceAudios = [];
    videoFolderKeys = [];
    photoFolderKeys = [];
    folderKeys = [];
    videosByFolder = {};
    photosByFolder = {};
    itemsByFolder = {};

    hasPermission = await _mediaPermissionGranted();

    final Set<String> seenIds = {};
    final Set<String> seenLowerNames = {};

    // 1. Query Android MediaStore via photo_manager
    try {
      final paths = await PhotoManager.getAssetPathList(
        type: RequestType.all,
        hasAll: true,
      );

      for (final path in paths) {
        final int count = await path.assetCountAsync;
        if (count == 0) continue;

        // Load all assets in this path
        final assets = await path.getAssetListRange(start: 0, end: count);

        for (final asset in assets) {
          if (seenIds.contains(asset.id)) continue;
          seenIds.add(asset.id);

          final String? rawTitle = asset.title;
          int size = -1;
          try {
            size = await asset.fileSize;
          } catch (_) {}

          final String folderKey = _folderFromAsset(asset, path.name);

          if (asset.type == AssetType.video) {
            final String name = (rawTitle != null && rawTitle.isNotEmpty)
                ? rawTitle
                : 'Video ${asset.id}';
            final row = MediaItem(
              uri: 'pm:assetId:${asset.id}',
              title: name,
              size: size,
              asset: asset,
              sub: folderKey,
              kind: RowKind.video,
            );
            deviceVideos.add(row);
            videosByFolder.putIfAbsent(folderKey, () => []).add(row);
            itemsByFolder.putIfAbsent(folderKey, () => []).add(row);
            if (!videoFolderKeys.contains(folderKey)) {
              videoFolderKeys.add(folderKey);
            }
            seenLowerNames.add(name.toLowerCase());
          } else if (asset.type == AssetType.image) {
            final String name = (rawTitle != null && rawTitle.isNotEmpty)
                ? rawTitle
                : 'Photo ${asset.id}';
            final row = MediaItem(
              uri: 'pm:assetId:${asset.id}',
              title: name,
              size: size,
              asset: asset,
              sub: folderKey,
              kind: RowKind.image,
            );
            devicePhotos.add(row);
            photosByFolder.putIfAbsent(folderKey, () => []).add(row);
            itemsByFolder.putIfAbsent(folderKey, () => []).add(row);
            if (!photoFolderKeys.contains(folderKey)) {
              photoFolderKeys.add(folderKey);
            }
            seenLowerNames.add(name.toLowerCase());
          } else if (asset.type == AssetType.audio) {
            final String name = (rawTitle != null && rawTitle.isNotEmpty)
                ? rawTitle
                : 'Audio ${asset.id}';
            final row = MediaItem(
              uri: 'pm:assetId:${asset.id}',
              title: name,
              size: size,
              asset: asset,
              sub: folderKey,
              kind: RowKind.audio,
            );
            deviceAudios.add(row);
            itemsByFolder.putIfAbsent(folderKey, () => []).add(row);
            seenLowerNames.add(name.toLowerCase());
          }
        }
      }
    } catch (e) {
      debugPrint('$_tag PhotoManager load error: $e');
    }

    // 2. Direct Storage File Scanner (Guarantees Download/, Movies/, DCIM/ files appear)
    await _scanStorageFileSystem(seenLowerNames);

    // Sync master folderKeys
    for (final k in videosByFolder.keys) {
      if (!folderKeys.contains(k)) folderKeys.add(k);
    }
    for (final k in photosByFolder.keys) {
      if (!folderKeys.contains(k)) folderKeys.add(k);
    }

    return deviceVideos.isNotEmpty || devicePhotos.isNotEmpty || hasPermission;
  }

  /// Scans physical storage directories directly for media files.
  Future<void> _scanStorageFileSystem(Set<String> seenLowerNames) async {
    if (!Platform.isAndroid) return;

    final baseDirs = [
      '/storage/emulated/0/Download',
      '/storage/emulated/0/Movies',
      '/storage/emulated/0/DCIM/Camera',
      '/storage/emulated/0/DCIM',
      '/storage/emulated/0/Pictures',
      '/storage/emulated/0/Music',
      '/storage/emulated/0/Documents',
      '/storage/emulated/0',
    ];

    for (final pathStr in baseDirs) {
      final dir = Directory(pathStr);
      try {
        if (!dir.existsSync()) continue;

        final entries = dir.listSync(followLinks: false);
        final defaultFolder = folderOf(pathStr.split('/').lastWhere((s) => s.isNotEmpty, orElse: () => 'Storage'));

        for (final entity in entries) {
          if (entity is! File) continue;
          final filePath = entity.path;
          final fileName = entity.uri.pathSegments.lastWhere((s) => s.isNotEmpty, orElse: () => '');
          if (fileName.isEmpty || fileName.startsWith('.')) continue; // ignore hidden/trashed

          final lowerName = fileName.toLowerCase();
          if (seenLowerNames.contains(lowerName)) continue;

          int size = -1;
          try {
            size = entity.lengthSync();
          } catch (_) {}

          if (isVideoExt(filePath)) {
            final row = MediaItem(
              uri: filePath,
              title: fileName,
              size: size,
              sub: defaultFolder,
              kind: RowKind.video,
            );
            deviceVideos.add(row);
            videosByFolder.putIfAbsent(defaultFolder, () => []).add(row);
            itemsByFolder.putIfAbsent(defaultFolder, () => []).add(row);
            if (!videoFolderKeys.contains(defaultFolder)) {
              videoFolderKeys.add(defaultFolder);
            }
            seenLowerNames.add(lowerName);
          } else if (isImageExt(filePath)) {
            final row = MediaItem(
              uri: filePath,
              title: fileName,
              size: size,
              sub: defaultFolder,
              kind: RowKind.image,
            );
            devicePhotos.add(row);
            photosByFolder.putIfAbsent(defaultFolder, () => []).add(row);
            itemsByFolder.putIfAbsent(defaultFolder, () => []).add(row);
            if (!photoFolderKeys.contains(defaultFolder)) {
              photoFolderKeys.add(defaultFolder);
            }
            seenLowerNames.add(lowerName);
          } else if (isAudioExt(filePath)) {
            final row = MediaItem(
              uri: filePath,
              title: fileName,
              size: size,
              sub: defaultFolder,
              kind: RowKind.audio,
            );
            deviceAudios.add(row);
            itemsByFolder.putIfAbsent(defaultFolder, () => []).add(row);
            seenLowerNames.add(lowerName);
          }
        }
      } catch (e) {
        debugPrint('$_tag scan $pathStr error: $e');
      }
    }
  }

  /// Resolves the folder category from an AssetEntity or album name.
  String _folderFromAsset(AssetEntity asset, String albumName) {
    if (asset.relativePath != null && asset.relativePath!.trim().isNotEmpty) {
      final clean = asset.relativePath!.replaceAll('\\', '/');
      final segs = clean.split('/').where((s) => s.isNotEmpty).toList();
      if (segs.isNotEmpty) {
        return folderOf(segs.last);
      }
    }
    final cleanAlbum = albumName.trim();
    if (cleanAlbum.isNotEmpty &&
        cleanAlbum.toLowerCase() != 'recent' &&
        cleanAlbum.toLowerCase() != 'all' &&
        cleanAlbum.toLowerCase() != 'all videos' &&
        cleanAlbum.toLowerCase() != 'all photos') {
      return folderOf(cleanAlbum);
    }
    return 'Media';
  }

  /// Folder naming cleanup.
  String folderOf(String raw) {
    if (raw.isEmpty) return 'Media';
    final low = raw.toLowerCase().trim();
    if (low == 'videos' || low == 'video') return 'Videos';
    if (low == 'dcim' || low == 'camera') return 'Camera';
    if (low == 'pictures' || low == 'photos' || low == 'images') return 'Pictures';
    if (low == 'download' || low == 'downloads') return 'Download';
    if (low.contains('whatsapp')) return 'WhatsApp';
    if (low == 'movies' || low == 'movie') return 'Movies';
    if (low == 'music') return 'Music';
    if (low == 'documents' || low == 'document') return 'Documents';
    if (low == '0' || low == 'storage' || low == 'emulated') return 'Internal Storage';
    return raw;
  }

  /// Ask OS for media permissions (Images, Videos, and Audio).
  Future<bool> _mediaPermissionGranted() async {
    if (!Platform.isAndroid) return true;
    try {
      final state = await PhotoManager.requestPermissionExtend(
        requestOption: const PermissionRequestOption(
          androidPermission: AndroidPermission(
            type: RequestType.all,
            mediaLocation: false,
          ),
        ),
      );
      return state == PermissionState.authorized ||
          state == PermissionState.limited;
    } catch (e) {
      debugPrint('$_tag requestPermission failed: $e');
      return false;
    }
  }
}
