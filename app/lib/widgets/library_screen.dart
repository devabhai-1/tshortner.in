import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:photo_manager/photo_manager.dart';

import '../deep_link_service.dart';
import '../library_service.dart';
import '../model.dart';
import '../player_controller.dart';
import '../theme.dart';
import '../widgets/file_details_screen.dart';
import '../widgets/image_viewer_screen.dart';
import '../widgets/legal_screen.dart';
import '../widgets/media_row.dart';
import '../widgets/player_screen.dart';
import '../widgets/text_viewer_screen.dart';

/// The library / home screen: Videos, Photos, Files (all formats loader), URL.
class LibraryScreen extends StatefulWidget {
  const LibraryScreen({super.key});

  @override
  State<LibraryScreen> createState() => _LibraryScreenState();
}

class _LibraryScreenState extends State<LibraryScreen>
    with WidgetsBindingObserver {
  final LibraryService _library = LibraryService();

  int _tab = 0; // 0 Videos, 1 Photos, 2 Files, 3 URL
  String? _openFolder; // when set, shows that folder's items

  // Files tab state
  final List<MediaItem> _pickedFiles = [];
  String _fileFilterCategory = 'All'; // All, Text, Videos, Photos, Audio, Other
  final TextEditingController _fileSearchController = TextEditingController();
  String _fileSearchQuery = '';

  // TShortner link search
  final TextEditingController _tsSearchController = TextEditingController();
  bool _tsSearching = false;

  // URL tab state
  final List<MediaItem> _urlItems = [];

  bool _loading = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _reloadLibrary();
  }

  @override
  void dispose() {
    _fileSearchController.dispose();
    _tsSearchController.dispose();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  /// Paste a TShortner link / code in the search box -> open it in the
  /// in-app player (R2 mirror). Accepts any form:
  ///   tshortner://video/<code>
  ///   https://tshortner.in/video/<code>   (also /s/<code>)
  ///   https://teraboxlinke.com/x/<code>   https://open.tshortner.in/s/<code>
  ///   ...or the bare code.
  Future<void> _searchTShortner(String raw) async {
    final text = raw.trim();
    if (text.isEmpty || _tsSearching) return;
    setState(() => _tsSearching = true);
    final url = await DeepLinkService.searchPlayable(text);
    if (!mounted) return;
    setState(() => _tsSearching = false);
    if (url == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Video nahi mili. TShortner link/code sahi hai?'),
          backgroundColor: const Color(0xFF551111),
        ),
      );
      return;
    }
    final id = DeepLinkService.videoIdFrom(text) ?? text;
    await AppState.instance.controller.open(
      items: [QueueItem(url, 'T-Player · $id')],
      startIndex: 0,
    );
    await AppState.instance.controller.play();
    if (!mounted) return;
    _tsSearchController.clear();
    Navigator.of(context).push(
      MaterialPageRoute<void>(builder: (_) => const PlayerScreen()),
    );
  }

  Widget _buildTShortnerSearch() {
    return Container(
      color: AppTheme.bg,
      padding: const EdgeInsets.fromLTRB(12, 4, 12, 10),
      child: Row(
        children: [
          Expanded(
            child: TextField(
              controller: _tsSearchController,
              autofocus: false,
              style: const TextStyle(color: AppTheme.textPrimary, fontSize: 13),
              keyboardType: TextInputType.url,
              textInputAction: TextInputAction.go,
              onSubmitted: _searchTShortner,
              decoration: InputDecoration(
                hintText: 'TShortner link / code paste karo',
                hintStyle: const TextStyle(color: AppTheme.textSecondary, fontSize: 13),
                prefixIcon: const Icon(Icons.search,
                    size: 18, color: AppTheme.textSecondary),
                suffixIcon: _tsSearching
                    ? const SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(
                            strokeWidth: 2, color: AppTheme.accent))
                    : null,
                contentPadding:
                    const EdgeInsets.symmetric(vertical: 10),
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(10),
                  borderSide: const BorderSide(color: Colors.white12),
                ),
                enabledBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(10),
                  borderSide: const BorderSide(color: Colors.white12),
                ),
                focusedBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(10),
                  borderSide: const BorderSide(color: AppTheme.accent, width: 2),
                ),
                isDense: true,
              ),
            ),
          ),
          const SizedBox(width: 8),
          _tsSearching
              ? const SizedBox(
                  width: 40,
                  height: 40,
                  child: Center(
                      child: CircularProgressIndicator(
                          strokeWidth: 2, color: AppTheme.accent)))
              : IconButton.filled(
                  style: IconButton.styleFrom(
                    backgroundColor: AppTheme.accent,
                    foregroundColor: Colors.black,
                  ),
                  icon: const Icon(Icons.play_arrow, size: 24),
                  onPressed: () => _searchTShortner(_tsSearchController.text),
                ),
        ],
      ),
    );
  }

  Future<void> _reloadLibrary() async {
    setState(() => _loading = true);
    await _library.load();
    if (!mounted) return;
    setState(() {
      _loading = false;
      if (_openFolder != null && _openFolder != '__ALL__') {
        final hasVideos = _library.videosByFolder.containsKey(_openFolder);
        final hasPhotos = _library.photosByFolder.containsKey(_openFolder);
        if (!hasVideos && !hasPhotos) {
          _openFolder = null;
        }
      }
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    super.didChangeAppLifecycleState(state);
    if (state == AppLifecycleState.resumed) {
      _reloadLibrary();
    }
  }

  // ----------------------------------------------------------- tabs

  void _switchTab(int tab) {
    setState(() {
      _tab = tab;
      _openFolder = null;
    });
  }

  // ----------------------------------------------------------- file picking

  Future<void> _pickAnyFiles() async {
    await _pickFilesWithOption();
  }

  Future<void> _pickTextOrDocs() async {
    await _pickFilesWithOption(
      type: FileType.custom,
      allowedExtensions: [
        'txt', 'json', 'log', 'csv', 'md', 'xml', 'html', 'dart',
        'py', 'js', 'css', 'yaml', 'yml', 'ini', 'pdf'
      ],
    );
  }

  Future<void> _pickAudioFiles() async {
    await _pickFilesWithOption(type: FileType.audio);
  }

  Future<void> _pickFilesWithOption({
    FileType type = FileType.any,
    List<String>? allowedExtensions,
  }) async {
    try {
      final picked = await FilePicker.pickFiles(
        type: type,
        allowedExtensions: allowedExtensions,
      );
      if (picked.isEmpty) return;

      int addedCount = 0;
      for (final f in picked) {
        final key = f.path ?? f.uri.toString();
        if (_pickedFiles.any((e) => e.uri == key)) continue;

        final kind = detectRowKind(f.name);

        _pickedFiles.add(MediaItem(
          uri: key,
          title: f.name,
          size: f.lengthSync() ?? -1,
          sub: f.path ?? 'picked file',
          kind: kind,
        ));
        addedCount++;
      }

      if (!mounted) return;
      setState(() {
        _tab = 2; // switch to Files tab
      });

      if (addedCount > 0) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('$addedCount file(s) loaded successfully'),
            duration: const Duration(seconds: 2),
            backgroundColor: AppTheme.accent,
          ),
        );
      }
    } catch (e) {
      debugPrint('Pick file error: $e');
    }
  }

  // ----------------------------------------------------------- URL loading

  Future<void> _addUrl() async {
    final controller = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: AppTheme.bg2,
        title: const Text('Load / Stream URL', style: TextStyle(color: AppTheme.textPrimary)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Enter a video stream, image URL, or text/log file URL:',
              style: TextStyle(color: AppTheme.textSecondary, fontSize: 13),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: controller,
              autofocus: true,
              style: const TextStyle(color: AppTheme.textPrimary),
              keyboardType: TextInputType.url,
              decoration: const InputDecoration(
                hintText: 'https://example.com/video.mp4',
                hintStyle: TextStyle(color: AppTheme.textSecondary),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel', style: TextStyle(color: AppTheme.textSecondary)),
          ),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Open / Load', style: TextStyle(color: AppTheme.accent)),
          ),
        ],
      ),
    );
    if (ok != true) return;
    var url = controller.text.trim();
    if (url.isEmpty) return;
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      url = 'https://$url';
    }

    final kind = detectRowKind(url);

    var existing = _urlItems.where((e) => e.uri == url).firstOrNull;
    if (existing == null) {
      existing = MediaItem(
        uri: url,
        title: MediaItem.shortenUrl(url),
        sub: kind == RowKind.text ? 'Remote Text' : (kind == RowKind.image ? 'Remote Image' : 'Stream'),
        kind: kind == RowKind.text ? RowKind.text : (kind == RowKind.image ? RowKind.image : RowKind.url),
      );
      setState(() {
        _urlItems.add(existing!);
        _tab = 3;
      });
    }

    _openMediaItem(existing);
  }

  // ----------------------------------------------------------- start player / viewer

  void _openMediaItem(MediaItem item) {
    switch (item.kind) {
      case RowKind.image:
        Navigator.of(context).push(
          MaterialPageRoute<void>(
            builder: (_) => ImageViewerScreen(
              item: item,
              pathResolver: _library.pathFor,
            ),
          ),
        );
        break;

      case RowKind.text:
        Navigator.of(context).push(
          MaterialPageRoute<void>(
            builder: (_) => TextViewerScreen(item: item),
          ),
        );
        break;

      case RowKind.video:
      case RowKind.audio:
      case RowKind.url:
        _startPlayer(item);
        break;

      case RowKind.folder:
        final key = item.uri.startsWith('folder:')
            ? item.uri.substring('folder:'.length)
            : item.title;
        setState(() => _openFolder = key);
        break;

      case RowKind.folderBack:
        setState(() => _openFolder = null);
        break;

      case RowKind.document:
      case RowKind.archive:
      case RowKind.picked:
        // Check if detected extension matches specific viewer
        final extKind = detectRowKind(item.uri);
        if (extKind == RowKind.image) {
          Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) => ImageViewerScreen(item: item),
            ),
          );
        } else if (extKind == RowKind.text) {
          Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) => TextViewerScreen(item: item),
            ),
          );
        } else if (extKind == RowKind.video || extKind == RowKind.audio) {
          _startPlayer(item);
        } else {
          // Open universal file details / hex inspector
          Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) => FileDetailsScreen(item: item),
            ),
          );
        }
        break;
    }
  }

  Future<void> _startPlayer(MediaItem tapped) async {
    final uris = <String>[];
    final titles = <String>[];
    var startIdx = 0;

    switch (tapped.kind) {
      case RowKind.video:
      case RowKind.audio: {
        final items = _openFolder != null
            ? (_openFolder == '__ALL__'
                ? _library.deviceVideos
                : (_library.videosByFolder[_openFolder] ?? _library.deviceVideos))
            : _library.deviceVideos;
        final list = items.where((e) => e.kind == RowKind.video || e.kind == RowKind.audio).toList();
        final idx = list.indexWhere((e) => e.uri == tapped.uri);
        if (idx >= 0) {
          final rotated = [
            ...list.getRange(idx, list.length),
            ...list.getRange(0, idx),
          ];
          uris.addAll(rotated.map((r) => r.uri));
          titles.addAll(rotated.map((r) => r.title));
        } else {
          uris.add(tapped.uri);
          titles.add(tapped.title);
        }
        startIdx = 0;
        break;
      }
      case RowKind.picked: {
        uris.addAll(_pickedFiles.map((r) => r.uri));
        titles.addAll(_pickedFiles.map((r) => r.title));
        final p = uris.indexOf(tapped.uri);
        if (p > 0) {
          uris.removeAt(p);
          titles.removeAt(p);
          uris.insert(0, tapped.uri);
          titles.insert(0, tapped.title);
        }
        startIdx = 0;
        break;
      }
      case RowKind.url: {
        uris.add(tapped.uri);
        titles.add(tapped.title);
        startIdx = 0;
        break;
      }
      default:
        uris.add(tapped.uri);
        titles.add(tapped.title);
        startIdx = 0;
    }

    if (uris.isEmpty) return;

    final resolved = <QueueItem>[];
    for (var i = 0; i < uris.length; i++) {
      resolved.add(await _resolveRow(uris[i], titles[i]));
    }

    final c = AppState.instance.controller;
    await c.open(items: resolved, startIndex: startIdx);
    await c.play();

    if (!mounted) return;
    Navigator.of(context).push(
      MaterialPageRoute<void>(builder: (_) => const PlayerScreen()),
    );
  }

  Future<QueueItem> _resolveRow(String uri, String title) async {
    if (uri.startsWith('pm:assetId:')) {
      try {
        final asset = await AssetEntity.fromId(uri.substring('pm:assetId:'.length));
        if (asset != null) {
          final path = await _library.pathFor(asset);
          return QueueItem(path, title, asset: asset);
        }
      } catch (_) {}
      return QueueItem(uri, title);
    }
    return QueueItem(uri, title, localPath: uri);
  }

  // ----------------------------------------------------------- build

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.bg,
      appBar: _buildNavBar(),
      body: Column(
        children: [
          if (!_library.hasPermission && !_loading) _buildPermissionBanner(),
          if (_tab == 2) _buildFilesHeader(),
          if (_tab == 0) _buildTShortnerSearch(),
          Expanded(child: _buildBody()),
          _buildFooter(),
        ],
      ),
    );
  }

  Widget _buildPermissionBanner() {
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: const Color(0xFF2E2208),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: const Color(0xFF8A6510)),
      ),
      child: Row(
        children: [
          const Icon(Icons.warning_amber_rounded, color: Color(0xFFFFB800), size: 24),
          const SizedBox(width: 10),
          const Expanded(
            child: Text(
              'Storage / Media permission is needed to display your videos and photos.',
              style: TextStyle(color: Color(0xFFFFE082), fontSize: 13),
            ),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFFFFB800),
              foregroundColor: Colors.black,
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              minimumSize: Size.zero,
              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
            ),
            onPressed: () async {
              final granted = await _library.requestPermission();
              if (!granted) {
                await _library.openSettings();
              }
              await _reloadLibrary();
            },
            child: const Text('Allow Access', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12)),
          ),
        ],
      ),
    );
  }

  PreferredSizeWidget _buildNavBar() {
    return AppBar(
      backgroundColor: AppTheme.bg2,
      elevation: 0,
      leading: const Padding(
        padding: EdgeInsets.only(left: 12),
        child: SizedBox(
          width: 28,
          height: 28,
          child: _Logo(),
        ),
      ),
      title: Text(
        switch (_tab) {
          0 => 'Videos',
          1 => 'Photos',
          2 => 'File Loader',
          _ => 'Stream URL',
        },
        style: const TextStyle(
          color: AppTheme.textPrimary,
          fontSize: 18,
          fontWeight: FontWeight.bold,
        ),
      ),
      actions: [
        IconButton(
          icon: const Icon(Icons.refresh, size: 22, color: AppTheme.textSecondary),
          tooltip: 'Refresh',
          onPressed: _reloadLibrary,
        ),
        IconButton(
          icon: const Icon(Icons.settings, size: 22, color: AppTheme.textSecondary),
          tooltip: 'Settings',
          onPressed: () => Navigator.of(context).push(
            MaterialPageRoute<void>(builder: (_) => const LegalScreen()),
          ),
        ),
        Padding(
          padding: const EdgeInsets.only(right: 8),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              _NavBtn(label: '+ File', onTap: _pickAnyFiles),
              const SizedBox(width: 6),
              _NavBtn(label: '+ URL', onTap: _addUrl),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildFilesHeader() {
    return Container(
      color: AppTheme.bg2,
      padding: const EdgeInsets.fromLTRB(12, 6, 12, 10),
      child: Column(
        children: [
          // Quick Load Action Buttons
          Row(
            children: [
              Expanded(
                child: _QuickLoadBtn(
                  icon: Icons.folder_open,
                  label: 'Pick Any File',
                  color: AppTheme.accent,
                  onTap: _pickAnyFiles,
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _QuickLoadBtn(
                  icon: Icons.description,
                  label: 'Text / Logs',
                  color: Colors.lightBlueAccent,
                  onTap: _pickTextOrDocs,
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _QuickLoadBtn(
                  icon: Icons.music_note,
                  label: 'Audio Files',
                  color: Colors.amberAccent,
                  onTap: _pickAudioFiles,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),

          // Search Field
          Container(
            height: 38,
            decoration: BoxDecoration(
              color: AppTheme.bg,
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: Colors.white12),
            ),
            child: TextField(
              controller: _fileSearchController,
              style: const TextStyle(color: Colors.white, fontSize: 13),
              decoration: InputDecoration(
                hintText: 'Search loaded files...',
                hintStyle: const TextStyle(color: AppTheme.textSecondary, fontSize: 13),
                prefixIcon: const Icon(Icons.search, size: 18, color: AppTheme.textSecondary),
                suffixIcon: _fileSearchQuery.isNotEmpty
                    ? IconButton(
                        icon: const Icon(Icons.clear, size: 16, color: Colors.white70),
                        onPressed: () {
                          _fileSearchController.clear();
                          setState(() => _fileSearchQuery = '');
                        },
                      )
                    : null,
                contentPadding: const EdgeInsets.symmetric(vertical: 8),
                border: InputBorder.none,
              ),
              onChanged: (val) {
                setState(() => _fileSearchQuery = val.trim().toLowerCase());
              },
            ),
          ),
          const SizedBox(height: 8),

          // Category Filter Chips
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                _buildFilterChip('All', _pickedFiles.length),
                _buildFilterChip('Text', _countByKind(RowKind.text)),
                _buildFilterChip('Videos', _countByKind(RowKind.video)),
                _buildFilterChip('Photos', _countByKind(RowKind.image)),
                _buildFilterChip('Audio', _countByKind(RowKind.audio)),
                _buildFilterChip('Other', _countOther()),
              ],
            ),
          ),
        ],
      ),
    );
  }

  int _countByKind(RowKind kind) => _pickedFiles.where((e) => e.kind == kind).length;
  int _countOther() => _pickedFiles
      .where((e) => e.kind != RowKind.text && e.kind != RowKind.video && e.kind != RowKind.image && e.kind != RowKind.audio)
      .length;

  Widget _buildFilterChip(String label, int count) {
    final active = _fileFilterCategory == label;
    return Padding(
      padding: const EdgeInsets.only(right: 6),
      child: ChoiceChip(
        label: Text('$label ($count)'),
        selected: active,
        selectedColor: AppTheme.accent,
        backgroundColor: AppTheme.bg,
        labelStyle: TextStyle(
          color: active ? Colors.black : Colors.white70,
          fontSize: 12,
          fontWeight: active ? FontWeight.bold : FontWeight.normal,
        ),
        onSelected: (_) {
          setState(() => _fileFilterCategory = label);
        },
      ),
    );
  }

  Widget _buildBody() {
    if (_loading &&
        _library.deviceVideos.isEmpty &&
        _library.devicePhotos.isEmpty &&
        _pickedFiles.isEmpty &&
        _urlItems.isEmpty) {
      return const Center(child: CircularProgressIndicator(color: AppTheme.accent));
    }

    final List<MediaItem> list = _visibleRows();
    final bool empty = list.isEmpty;

    return Column(
      children: [
        if (_openFolder != null)
          _FolderHeader(
            openFolder: _openFolder == '__ALL__'
                ? (_tab == 0 ? 'All Videos' : 'All Photos')
                : _library.folderOf(_openFolder!),
          ),
        Expanded(
          child: empty
              ? _EmptyView(
                  text: _emptyText(),
                  onAction: _tab == 2 ? _pickAnyFiles : (_tab == 3 ? _addUrl : _reloadLibrary),
                  actionLabel: _tab == 2
                      ? 'Browse Files'
                      : (_tab == 3 ? 'Add Stream URL' : 'Scan Media'),
                )
              : ListView.builder(
                  itemCount: list.length,
                  itemBuilder: (_, i) {
                    final r = list[i];
                    final helper = (_openFolder != null &&
                            (r.kind == RowKind.video || r.kind == RowKind.image))
                        ? _library.folderOf(r.sub ?? '')
                        : (r.sub ?? '');
                    return MediaRow(
                      row: r,
                      helperLine: helper,
                      onTap: () => _openMediaItem(r),
                    );
                  },
                ),
        ),
      ],
    );
  }

  List<MediaItem> _visibleRows() {
    if (_tab == 0) {
      // Videos tab
      if (_openFolder == null) {
        final list = <MediaItem>[];
        if (_library.deviceVideos.isNotEmpty) {
          list.add(MediaItem(
            uri: 'folder:__ALL__',
            title: 'All Videos',
            sub: '${_library.deviceVideos.length} videos',
            kind: RowKind.folder,
          ));
        }
        list.addAll(_library.videoFolderKeys.map((k) => MediaItem(
              uri: 'folder:$k',
              title: k,
              sub: '${_library.videosByFolder[k]?.length ?? 0} videos',
              kind: RowKind.folder,
            )));
        return list;
      }
      final rows = <MediaItem>[
        const MediaItem(uri: 'back', title: 'All Folders', kind: RowKind.folderBack),
      ];
      if (_openFolder == '__ALL__') {
        rows.addAll(_library.deviceVideos);
      } else {
        rows.addAll(_library.videosByFolder[_openFolder] ?? const []);
      }
      return rows;
    } else if (_tab == 1) {
      // Photos tab
      if (_openFolder == null) {
        final list = <MediaItem>[];
        if (_library.devicePhotos.isNotEmpty) {
          list.add(MediaItem(
            uri: 'folder:__ALL__',
            title: 'All Photos',
            sub: '${_library.devicePhotos.length} photos',
            kind: RowKind.folder,
          ));
        }
        list.addAll(_library.photoFolderKeys.map((k) => MediaItem(
              uri: 'folder:$k',
              title: k,
              sub: '${_library.photosByFolder[k]?.length ?? 0} photos',
              kind: RowKind.folder,
            )));
        return list;
      }
      final rows = <MediaItem>[
        const MediaItem(uri: 'back', title: 'All Folders', kind: RowKind.folderBack),
      ];
      if (_openFolder == '__ALL__') {
        rows.addAll(_library.devicePhotos);
      } else {
        rows.addAll(_library.photosByFolder[_openFolder] ?? const []);
      }
      return rows;
    } else if (_tab == 2) {
      // Files tab with category filtering and search
      var items = _pickedFiles.toList();

      if (_fileFilterCategory == 'Text') {
        items = items.where((e) => e.kind == RowKind.text).toList();
      } else if (_fileFilterCategory == 'Videos') {
        items = items.where((e) => e.kind == RowKind.video).toList();
      } else if (_fileFilterCategory == 'Photos') {
        items = items.where((e) => e.kind == RowKind.image).toList();
      } else if (_fileFilterCategory == 'Audio') {
        items = items.where((e) => e.kind == RowKind.audio).toList();
      } else if (_fileFilterCategory == 'Other') {
        items = items
            .where((e) =>
                e.kind != RowKind.text &&
                e.kind != RowKind.video &&
                e.kind != RowKind.image &&
                e.kind != RowKind.audio)
            .toList();
      }

      if (_fileSearchQuery.isNotEmpty) {
        items = items
            .where((e) =>
                e.title.toLowerCase().contains(_fileSearchQuery) ||
                (e.sub != null && e.sub!.toLowerCase().contains(_fileSearchQuery)))
            .toList();
      }

      return items;
    } else {
      // URL tab
      return _urlItems;
    }
  }

  String _emptyText() {
    return switch (_tab) {
      0 => 'Koi video nahi mila\n\nStorage permission allow karein ya upar se file pick karein.',
      1 => 'Koi photo nahi mili\n\nStorage permission check karein ya refresh karein.',
      2 => 'Koi file load nahi hui\n\nUpar button se Video, Image, Text, ya koi bhi File load karein.',
      _ => 'Koi stream URL nahi hai\n\nUpar + URL button se link add karein.',
    };
  }

  Widget _buildFooter() {
    return Container(
      decoration: const BoxDecoration(
        color: AppTheme.bg2,
        border: Border(top: BorderSide(color: AppTheme.accentDark)),
      ),
      height: 64,
      child: Row(
        children: [
          _FooterTab(
            label: 'Videos',
            icon: Icons.videocam,
            active: _tab == 0,
            onTap: () => _switchTab(0),
          ),
          _FooterTab(
            label: 'Photos',
            icon: Icons.photo_library,
            active: _tab == 1,
            onTap: () => _switchTab(1),
          ),
          _FooterTab(
            label: 'Files & Loader',
            icon: Icons.folder_shared,
            active: _tab == 2,
            onTap: () => _switchTab(2),
          ),
          _FooterTab(
            label: 'URL',
            icon: Icons.link,
            active: _tab == 3,
            onTap: () => _switchTab(3),
          ),
        ],
      ),
    );
  }
}

// ------------------------------------------------------------------ sub-widgets

class _QuickLoadBtn extends StatelessWidget {
  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback onTap;

  const _QuickLoadBtn({
    required this.icon,
    required this.label,
    required this.color,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 8),
        decoration: BoxDecoration(
          color: color.withAlpha(25),
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: color.withAlpha(60)),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, size: 16, color: color),
            const SizedBox(width: 6),
            Flexible(
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  color: color,
                  fontWeight: FontWeight.bold,
                  fontSize: 12,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Logo extends StatelessWidget {
  const _Logo();
  @override
  Widget build(BuildContext context) {
    return CustomPaint(size: const Size(28, 28), painter: _LogoPainter());
  }
}

class _LogoPainter extends CustomPainter {
  _LogoPainter();
  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()..color = AppTheme.accent;
    final path = Path()
      ..moveTo(0.0, 0.0)
      ..lineTo(size.width, size.height / 2)
      ..lineTo(0.0, size.height)
      ..close();
    canvas.drawPath(path, paint);
  }

  @override
  bool shouldRepaint(covariant CustomPainter old) => false;
}

class _NavBtn extends StatelessWidget {
  final String label;
  final VoidCallback onTap;
  const _NavBtn({required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(6),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
          color: AppTheme.accent.withAlpha(35),
          borderRadius: BorderRadius.circular(6),
          border: Border.all(color: AppTheme.accent.withAlpha(80)),
        ),
        child: Text(
          label,
          style: const TextStyle(
            color: AppTheme.accent,
            fontWeight: FontWeight.bold,
            fontSize: 12,
          ),
        ),
      ),
    );
  }
}

class _FolderHeader extends StatelessWidget {
  final String openFolder;
  const _FolderHeader({required this.openFolder});

  @override
  Widget build(BuildContext context) {
    return Container(
      color: AppTheme.bg2,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      width: double.infinity,
      child: Text(
        openFolder,
        style: const TextStyle(
          color: AppTheme.accent,
          fontSize: 13,
          fontWeight: FontWeight.bold,
        ),
      ),
    );
  }
}

class _EmptyView extends StatelessWidget {
  final String text;
  final VoidCallback onAction;
  final String actionLabel;

  const _EmptyView({
    required this.text,
    required this.onAction,
    required this.actionLabel,
  });

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.folder_open, size: 56, color: AppTheme.textSecondary),
            const SizedBox(height: 16),
            Text(
              text,
              textAlign: TextAlign.center,
              style: const TextStyle(color: AppTheme.textSecondary, fontSize: 14),
            ),
            const SizedBox(height: 20),
            ElevatedButton.icon(
              onPressed: onAction,
              style: ElevatedButton.styleFrom(backgroundColor: AppTheme.accent),
              icon: const Icon(Icons.add, color: Colors.black),
              label: Text(actionLabel, style: const TextStyle(color: Colors.black, fontWeight: FontWeight.bold)),
            ),
          ],
        ),
      ),
    );
  }
}

class _FooterTab extends StatelessWidget {
  final String label;
  final IconData icon;
  final bool active;
  final VoidCallback onTap;

  const _FooterTab({
    required this.label,
    required this.icon,
    required this.active,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final color = active ? AppTheme.accent : AppTheme.textSecondary;
    return Expanded(
      child: InkWell(
        onTap: onTap,
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, size: 22, color: color),
            const SizedBox(height: 4),
            Text(
              label,
              style: TextStyle(
                color: color,
                fontSize: 11,
                fontWeight: active ? FontWeight.bold : FontWeight.normal,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
