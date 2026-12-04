import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:media_kit_video/media_kit_video.dart';
import 'package:share_plus/share_plus.dart';

import '../player_controller.dart';
import '../theme.dart';
import '../utils/download_service.dart';

/// Clean, standard video player (YouTube/Netflix style).
/// Drives the shared [PlayerController] engine.
class PlayerScreen extends StatefulWidget {
  const PlayerScreen({super.key});

  @override
  State<PlayerScreen> createState() => _PlayerScreenState();
}

class _PlayerScreenState extends State<PlayerScreen> {
  PlayerController get _c => AppState.instance.controller;
  late final VideoController _video;

  bool _audioMode = false;
  bool _downloading = false;
  bool _controlsVisible = true;
  bool _playlistOpen = false;
  bool _landscape = false;

  // gesture bookkeeping
  double _dragStartX = 0;
  double _dragStartY = 0;
  double _dragStartVolume = 100;
  bool _dragging = false;

  // volume flash (right-half vertical drag)
  bool _volumeFlash = false;
  double _volumeValue = 100;
  Timer? _volumeFlashTimer;

  Timer? _hideTimer;
  String? _seekFlash;
  Timer? _flashTimer;

  @override
  void initState() {
    super.initState();
    _video = VideoController(_c.player);
    _scheduleHide();
  }

  @override
  void dispose() {
    _hideTimer?.cancel();
    _flashTimer?.cancel();
    _volumeFlashTimer?.cancel();
    super.dispose();
  }

  // ------------------------------------------------------------- controls
  void _showControls() {
    setState(() => _controlsVisible = true);
    _scheduleHide();
  }

  void _scheduleHide() {
    _hideTimer?.cancel();
    _hideTimer = Timer(const Duration(seconds: 4), () {
      if (!mounted) return;
      if (_c.isPlaying && !_playlistOpen && !_c.lastError.isNotEmpty) {
        setState(() => _controlsVisible = false);
      }
    });
  }

  void _tapVideo() {
    if (_c.lastError.isNotEmpty) _c.clearError();
    _c.playOrPause();
    if (_controlsVisible) {
      setState(() => _controlsVisible = false);
    } else {
      _showControls();
    }
  }

  void _flashSeek(String label) {
    if (_seekFlash != null) _flashTimer?.cancel();
    setState(() => _seekFlash = label);
    _flashTimer = Timer(const Duration(milliseconds: 900), () {
      if (!mounted) return;
      setState(() => _seekFlash = null);
    });
  }

  void _flashVolume() {
    _volumeFlashTimer?.cancel();
    setState(() {
      _volumeFlash = true;
      _volumeValue = _c.state.volume;
    });
    _volumeFlashTimer = Timer(const Duration(milliseconds: 1200), () {
      if (!mounted) return;
      setState(() => _volumeFlash = false);
    });
  }

  // ------------------------------------------------------------- gestures
  void _onVerticalDragStart(DragStartDetails d) {
    _dragging = true;
    _dragStartX = d.globalPosition.dx;
    _dragStartY = d.globalPosition.dy;
    _dragStartVolume = _c.state.volume;
  }

  void _onVerticalDragUpdate(DragUpdateDetails d) {
    if (!_dragging) return;
    final dy = d.globalPosition.dy - _dragStartY;
    final width = MediaQuery.of(context).size.width;
    final height = MediaQuery.of(context).size.height;
    if (_dragStartX >= width / 2) {
      // right half -> media volume (0-100)
      final nv = (_dragStartVolume - dy / height * 100).clamp(0.0, 100.0);
      _c.setVolume(nv);
      _flashVolume();
    }
  }

  void _onVerticalDragEnd(DragEndDetails d) {
    _dragging = false;
  }

  // ------------------------------------------------------------- fullscreen
  Future<void> _toggleFullscreen() async {
    setState(() {});
    if (_landscape) {
      await SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
      setState(() => _landscape = false);
      SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
    } else {
      await SystemChrome.setPreferredOrientations(
          [DeviceOrientation.landscapeLeft, DeviceOrientation.landscapeRight]);
      setState(() => _landscape = true);
      SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
    }
    _showControls();
  }

  // ------------------------------------------------------------- download
  Future<void> _download() async {
    if (_downloading) return;
    final i = _c.currentIndex;
    if (i < 0 || i >= _c.queue.length) {
      _toast('Download ke liye media nahi mila');
      return;
    }
    final item = _c.queue[i];
    setState(() => _downloading = true);
    _toast('Download shuru...');
    final saved = await DownloadService.download(
      source: item.uri,
      displayName: item.title,
      asset: item.asset,
    );
    if (!mounted) return;
    setState(() => _downloading = false);
    if (saved == null) {
      _toast('Download fail ho gaya');
      return;
    }
    _toast('Download ho gaya');
    try {
      await SharePlus.instance.share(
        ShareParams(files: [XFile(saved)], text: 'T-Player download'),
      );
    } catch (_) {
      _toast('Download hua: $saved');
    }
  }

  void _toast(String msg) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg),
        duration: const Duration(seconds: 2),
        backgroundColor: AppTheme.bg2,
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  // ------------------------------------------------------------- build
  @override
  Widget build(BuildContext context) {
    final c = _c;
    final duration = c.duration;
    final position = c.position;
    final durMs = duration.inMilliseconds.toDouble().clamp(1, double.maxFinite);
    final posMs = position.inMilliseconds.clamp(0, duration.inMilliseconds).toDouble();

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light.copyWith(
        statusBarColor: Colors.transparent,
        systemNavigationBarColor: Colors.black,
      ),
      child: Scaffold(
        backgroundColor: Colors.black,
        body: Stack(
          children: [
            // ------------------------------------------------ video / music
            GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: _tapVideo,
              onVerticalDragStart: _onVerticalDragStart,
              onVerticalDragUpdate: _onVerticalDragUpdate,
              onVerticalDragEnd: _onVerticalDragEnd,
              child: _audioMode
                  ? const ColoredBox(
                      color: Colors.black,
                      child: Center(
                          child: Icon(Icons.queue_music,
                              size: 96, color: AppTheme.textSecondary)))
                  : Center(child: Video(controller: _video, controls: null)),
            ),

            // buffering spinner (center)
            AnimatedBuilder(
              animation: c,
              builder: (_, __) => c.isBuffering && !_audioMode
                  ? Center(
                      child:
                          CircularProgressIndicator(color: AppTheme.accent))
                  : const SizedBox.shrink(),
            ),

            // center play/pause flash when paused
            AnimatedBuilder(
              animation: c,
              builder: (_, __) {
                if (c.isPlaying || _audioMode) return const SizedBox.shrink();
                return Center(
                  child: Container(
                    width: 84,
                    height: 84,
                    decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: const Color(0x66000000),
                        border: Border.all(
                            color: const Color(0x33FFFFFF), width: 1)),
                    child:
                        const Icon(Icons.play_arrow, size: 56, color: Colors.white),
                  ),
                );
              },
            ),

            // seek flash (±10s)
            if (_seekFlash != null)
              Center(
                child: Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
                  decoration: BoxDecoration(
                    color: const Color(0xB3000000),
                    borderRadius: BorderRadius.circular(28),
                  ),
                  child: Text(_seekFlash!,
                      style:
                          const TextStyle(color: Colors.white, fontSize: 20)),
                ),
              ),

            // volume flash (right-half drag)
            if (_volumeFlash)
              Align(
                alignment: Alignment.centerRight,
                child: Padding(
                  padding: const EdgeInsets.only(right: 24),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(
                          _volumeValue < 1
                              ? Icons.volume_off
                              : (_volumeValue < 50
                                  ? Icons.volume_down
                                  : Icons.volume_up),
                          color: Colors.white,
                          size: 28),
                      const SizedBox(height: 6),
                      Text('${_volumeValue.round()}%',
                          style: const TextStyle(
                              color: Colors.white,
                              fontSize: 12,
                              fontWeight: FontWeight.bold)),
                    ],
                  ),
                ),
              ),

            // ------------------------------------------------ top gradient
            AnimatedBuilder(
              animation: c,
              builder: (_, __) => AnimatedOpacity(
                duration: const Duration(milliseconds: 220),
                opacity: _controlsVisible ? 1 : 0,
                child: Container(
                  width: double.infinity,
                  decoration: const BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.center,
                      colors: [Color(0xB3000000), Color(0x00000000)],
                      stops: [0.0, 0.4],
                    ),
                  ),
                  padding: const EdgeInsets.fromLTRB(8, 12, 16, 8),
                  child: SafeArea(
                    bottom: false,
                    child: Row(
                      children: [
                        _roundBtn(context, Icons.arrow_back, () {
                          Navigator.of(context).pop();
                        }),
                        Expanded(
                          child: Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 10),
                            child: AnimatedBuilder(
                              animation: c,
                              builder: (_, __) => Column(
                                mainAxisSize: MainAxisSize.min,
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    c.currentTitle.isEmpty
                                        ? 'T-Player'
                                        : c.currentTitle,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                        color: Colors.white,
                                        fontSize: 15,
                                        fontWeight: FontWeight.w600),
                                  ),
                                  if (c.queue.length > 1)
                                    Text(
                                      '${c.currentIndex + 1} / ${c.queue.length}',
                                      style: TextStyle(
                                          color: AppTheme.textSecondary,
                                          fontSize: 11),
                                    ),
                                ],
                              ),
                            ),
                          ),
                        ),
                        if (c.lastError.isNotEmpty)
                          _roundBtn(context, Icons.error_outline,
                              () => c.clearError()),
                        _roundBtn(context, Icons.more_vert, _showControls),
                        _roundBtn(context,
                            _landscape ? Icons.fullscreen_exit : Icons.fullscreen,
                            _toggleFullscreen),
                      ],
                    ),
                  ),
                ),
              ),
            ),

            // ------------------------------------------------ error banner
            AnimatedBuilder(
              animation: c,
              builder: (_, __) => c.lastError.isNotEmpty
                  ? Positioned(
                      top: 96,
                      left: 16,
                      right: 16,
                      child: _ErrorBanner(
                          message: c.lastError, onDismiss: c.clearError))
                  : const SizedBox.shrink(),
            ),

            // ------------------------------------------------ bottom controls
            AnimatedBuilder(
              animation: c,
              builder: (_, __) => AnimatedOpacity(
                duration: const Duration(milliseconds: 220),
                opacity: _controlsVisible ? 1 : 0,
                child: Align(
                  alignment: Alignment.bottomCenter,
                  child: Container(
                    width: double.infinity,
                    decoration: const BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.bottomCenter,
                        end: Alignment.center,
                        colors: [Color(0xCC000000), Color(0x00000000)],
                        stops: [0.0, 0.5],
                      ),
                    ),
                    child: SafeArea(
                      top: false,
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(16, 24, 16, 10),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          // ------------------------------------------------ seek bar
                          Row(
                            children: [
                              Text(_fmt(position),
                                  style: const TextStyle(
                                      color: Colors.white, fontSize: 11)),
                              Expanded(
                                child: Slider(
                                  value: (posMs / durMs * 1000).clamp(0, 1000),
                                  max: 1000,
                                  activeColor: AppTheme.accent,
                                  inactiveColor: const Color(0x55FFFFFF),
                                  onChanged: (v) => c.seekTo(
                                      Duration(
                                          milliseconds: (v / 1000 * durMs).round())),
                                ),
                              ),
                              Text('-' + _fmt(Duration(milliseconds: (durMs - posMs).round())),
                                  style: const TextStyle(
                                      color: AppTheme.textSecondary, fontSize: 11)),
                            ],
                          ),
                          // ------------------------------------------------ transport row
                          Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              _centerBtn(
                                  context, Icons.skip_previous,
                                  c.queue.length > 1
                                      ? c.previous
                                      : () => c.seekTo(Duration.zero)),
                              _centerBtn(context, Icons.replay_10, () {
                                c.seekBySeconds(-10);
                                _flashSeek('-10s');
                              }),
                              _bigPlayBtn(context, c),
                              _centerBtn(context, Icons.forward_10, () {
                                c.seekBySeconds(10);
                                _flashSeek('+10s');
                              }),
                              _centerBtn(context, Icons.skip_next, c.next),
                            ],
                          ),
                          // ------------------------------------------------ secondary row
                          Row(
                            children: [
                              _pillBtn(
                                  context, Icons.playlist_play,
                                  active: _playlistOpen,
                                  onTap: () =>
                                      setState(() => _playlistOpen = true)),
                              const SizedBox(width: 4),
                              _Pill(
                                  label: c.speedLabel,
                                  active: c.speedIndex != 2,
                                  onTap: c.cycleSpeed),
                              _Pill(
                                  label: c.loopLabel,
                                  active: c.loopLabel != 'LOOP OFF',
                                  onTap: c.cycleLoop),
                              _pillBtn(context, Icons.shuffle,
                                  active: c.shuffle, onTap: c.toggleShuffle),
                              const Spacer(),
                              _pillBtn(
                                  context,
                                  _audioMode
                                      ? Icons.graphic_eq
                                      : Icons.music_note,
                                  active: _audioMode,
                                  onTap: () =>
                                      setState(() => _audioMode = !_audioMode)),
                              const SizedBox(width: 4),
                              _pillBtn(
                                  context,
                                  _downloading
                                      ? Icons.hourglass_top
                                      : Icons.get_app,
                                  onTap: _download),
                              const SizedBox(width: 4),
                              _pillBtn(
                                  context,
                                  c.muted ? Icons.volume_off : Icons.volume_up,
                                  active: c.muted,
                                  onTap: c.toggleMute),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
            ),

            // ------------------------------------------------ playlist drawer
            if (_playlistOpen)
              _PlaylistPanel(
                  c: c,
                  onClose: () => setState(() => _playlistOpen = false)),
          ],
        ),
      ),
    );
  }

  // ------------------------------------------------------------- helpers
  Widget _roundBtn(BuildContext context, IconData icon, VoidCallback onTap,
      {IconData? activeIcon, bool active = false}) {
    return IconButton(
      onPressed: onTap,
      icon: Icon(activeIcon ?? icon,
          color: active ? AppTheme.accent : Colors.white, size: 24),
      visualDensity: VisualDensity.compact,
    );
  }

  Widget _centerBtn(BuildContext context, IconData icon, VoidCallback onTap) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 10),
      child: IconButton(
        onPressed: onTap,
        icon: Icon(icon, color: Colors.white, size: 34),
      ),
    );
  }

  Widget _pillBtn(BuildContext context, IconData icon,
      {VoidCallback? onTap, bool active = false}) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 4),
      child: IconButton(
        onPressed: onTap,
        icon:
            Icon(icon, color: active ? AppTheme.accent : Colors.white, size: 26),
        visualDensity: VisualDensity.compact,
      ),
    );
  }

  Widget _bigPlayBtn(BuildContext context, PlayerController c) {
    return AnimatedBuilder(
      animation: c,
      builder: (_, __) => Container(
        width: 68,
        height: 68,
        margin: const EdgeInsets.symmetric(horizontal: 12),
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: AppTheme.accent,
        ),
        child: IconButton(
          onPressed: c.playOrPause,
          icon: Icon(
              c.isPlaying ? Icons.pause_rounded : Icons.play_arrow_rounded,
              color: Colors.black,
              size: 44),
        ),
      ),
    );
  }

  static String _fmt(Duration d) {
    if (d.isNegative) d = Duration.zero;
    final h = d.inHours;
    final m = d.inMinutes.remainder(60).toString().padLeft(2, '0');
    final s = d.inSeconds.remainder(60).toString().padLeft(2, '0');
    if (h > 0) return '$h:$m:$s';
    return '${d.inMinutes}:$s';
  }
}

// ================================================================ error

class _ErrorBanner extends StatelessWidget {
  final String message;
  final VoidCallback onDismiss;
  const _ErrorBanner({required this.message, required this.onDismiss});

  @override
  Widget build(BuildContext context) {
    return Material(
      color: const Color(0xCC1A1A1A),
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: const Color(0x66FF8A80)),
        ),
        child: Row(
          children: [
            const Icon(Icons.error_outline, color: Color(0xFFFF8A80), size: 20),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                'Video nahi khul paaya. $message',
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(color: Color(0xFFFFB3A8), fontSize: 13),
              ),
            ),
            IconButton(
                onPressed: onDismiss,
                icon: const Icon(Icons.close, size: 18, color: Colors.white)),
          ],
        ),
      ),
    );
  }
}

// ================================================================ speed/loop pills

class _Pill extends StatelessWidget {
  final String label;
  final bool active;
  final VoidCallback onTap;
  const _Pill({required this.label, this.active = false, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
          color: active ? AppTheme.accent : Colors.transparent,
          border: active
              ? null
              : Border.all(color: const Color(0x66FFFFFF), width: 1),
          borderRadius: BorderRadius.circular(14),
        ),
        child: Text(
          label,
          style: TextStyle(
            color: active ? Colors.black : Colors.white,
            fontSize: 11,
            fontWeight: FontWeight.w700,
          ),
        ),
      ),
    );
  }
}

// ================================================================ playlist

class _PlaylistPanel extends StatelessWidget {
  final PlayerController c;
  final VoidCallback onClose;
  const _PlaylistPanel({required this.c, required this.onClose});

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: Alignment.centerRight,
      child: Material(
        color: const Color(0xF2141414),
        child: Container(
          width: 300,
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text('Playlist',
                        style: const TextStyle(
                            color: AppTheme.accent,
                            fontSize: 17,
                            fontWeight: FontWeight.bold)),
                  ),
                  IconButton(
                      onPressed: onClose,
                      icon: const Icon(Icons.close, color: Colors.white)),
                ],
              ),
              Expanded(
                child: c.queue.isEmpty
                    ? const Center(
                        child: Text('Koi video nahi',
                            style: TextStyle(color: AppTheme.textSecondary)))
                    : ListView.builder(
                        itemCount: c.queue.length,
                        itemBuilder: (_, i) {
                          final selected = i == c.currentIndex;
                          return ListTile(
                            onTap: () {
                              c.jumpTo(i);
                              onClose();
                            },
                            title: Text(
                              c.queue[i].title.isEmpty
                                  ? 'Video ${i + 1}'
                                  : c.queue[i].title,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                color: selected ? AppTheme.accent : AppTheme.textPrimary,
                                fontSize: 14,
                              ),
                            ),
                            leading: Icon(
                              selected ? Icons.play_circle : Icons.play_circle_outline,
                              color: selected ? AppTheme.accent : AppTheme.textSecondary,
                              size: 24,
                            ),
                          );
                        },
                      ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
