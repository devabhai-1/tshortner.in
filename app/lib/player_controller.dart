import 'package:flutter/foundation.dart';
import 'package:media_kit/media_kit.dart';
import 'package:photo_manager/photo_manager.dart';
import 'package:wakelock_plus/wakelock_plus.dart';

/// One item in the queue.
class QueueItem {
  final String uri; // playable: file path, content uri, or http(s) url
  final String title;
  /// For device videos, the asset (used to copy the file out for download).
  final AssetEntity? asset;
  /// For picked files, the on-disk path.
  final String? localPath;
  const QueueItem(this.uri, this.title, {this.asset, this.localPath});
}

/// The playback engine, equivalent to the Java `PlaybackService` + `ExoPlayer`.
///
/// Lives for the whole app (held by [AppState]) so audio keeps playing when the
/// user leaves the player screen. Screens just `AnimatedBuilder` over this.
class PlayerController extends ChangeNotifier {
  PlayerController() {
    _player = Player();

    _player.stream.position.listen((_) => notifyListeners());
    _player.stream.duration.listen((_) => notifyListeners());
    _player.stream.playing.listen((_) => notifyListeners());
    _player.stream.buffering.listen((_) => notifyListeners());
    _player.stream.shuffle.listen((_) => notifyListeners());
    _player.stream.playlistMode.listen((_) => notifyListeners());
    _player.stream.playlist.listen((_) => notifyListeners());
    _player.stream.rate.listen((_) => notifyListeners());
    _player.stream.volume.listen((_) => notifyListeners());
    _player.stream.error.listen((e) {
      if (e.isNotEmpty) _lastError = e;
      notifyListeners();
    });
  }

  late final Player _player;

  /// The underlying media_kit player, exposed so screens can build a
  /// [VideoController] (video texture) on top of it.
  Player get player => _player;

  /// The live media_kit state (raw), for read-only inspection.
  PlayerState get state => _player.state;

  /// The queued items (title + playable uri) for the current session.
  List<QueueItem> queue = [];
  int startQueueIndex = 0;
  String? _lastError;

  static const List<double> speedPresets =
      [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  int _speedIndex = 2;
  bool muted = false;
  double _volumeBeforeMute = 100;

  // ---------- read state ----------
  bool get isPlaying => _player.state.playing;
  bool get isBuffering => _player.state.buffering;
  Duration get position => _player.state.position;
  Duration get duration => _player.state.duration;
  double get rate => _player.state.rate;
  bool get shuffle => _player.state.shuffle;
  PlaylistMode get playlistMode => _player.state.playlistMode;

  int get currentIndex {
    final len = _itemCount();
    if (len == 0) return -1;
    return _player.state.playlist.index.clamp(0, len - 1);
  }

  String get currentTitle {
    final i = currentIndex;
    return (i >= 0 && i < queue.length) ? queue[i].title : '';
  }

  String get lastError => _lastError ?? '';

  /// Dismiss the last surfaced error.
  void clearError() {
    _lastError = null;
    notifyListeners();
  }

  int get speedIndex => _speedIndex;
  String get speedLabel => _speedIndex == 2 ? '1x' : '${speedPresets[_speedIndex]}x';
  String get loopLabel => switch (_player.state.playlistMode) {
        PlaylistMode.single => 'LOOP 1',
        PlaylistMode.loop => 'LOOP ALL',
        _ => 'LOOP OFF',
      };

  int _itemCount() {
    final list = _player.state.playlist.medias;
    // Prefer the live playlist length; fall back to the queue.
    if (list.isNotEmpty) return list.length;
    return queue.length;
  }

  List<String> get queueTitles => queue.map((e) => e.title).toList();

  // ---------- playlist ----------
  /// Load (replace) the queue and start playing from [startIndex].
  Future<void> open({
    required List<QueueItem> items,
    required int startIndex,
  }) async {
    queue = items;
    startQueueIndex = startIndex;
    final medias = [
      for (final i in items) Media(i.uri),
    ];
    if (medias.isEmpty) return;
    try {
      await _player.open(Playlist(medias, index: startIndex.clamp(0, medias.length - 1)),
          play: true);
    } catch (e) {
      _lastError = '$e';
      notifyListeners();
      rethrow;
    }
    setWakelock(true);
    notifyListeners();
  }

  // ---------- transport ----------
  Future<void> play() => _player.play();
  Future<void> pause() => _player.pause();
  Future<void> playOrPause() => _player.playOrPause();
  Future<void> stop() async {
    await _player.stop();
    setWakelock(false);
    notifyListeners();
  }

  Future<void> next() => _player.next();
  Future<void> previous() => _player.previous();
  Future<void> jumpTo(int index) async {
    if (index < 0 || index >= _itemCount()) return;
    await _player.jump(index);
  }

  Future<void> seekTo(Duration d) => _player.seek(d);
  Future<void> seekBySeconds(int seconds) {
    final target = position + Duration(seconds: seconds);
    if (target.isNegative) return seekTo(Duration.zero);
    if (duration > Duration.zero && target > duration) {
      return seekTo(duration);
    }
    return seekTo(target);
  }

  // ---------- speed / loop / shuffle / volume ----------
  Future<void> cycleSpeed() {
    _speedIndex = (_speedIndex + 1) % speedPresets.length;
    return _player.setRate(speedPresets[_speedIndex]);
  }

  /// OFF -> ONE -> ALL -> OFF, matching the Java loop button.
  Future<void> cycleLoop() {
    switch (_player.state.playlistMode) {
      case PlaylistMode.none:
        return _player.setPlaylistMode(PlaylistMode.single);
      case PlaylistMode.single:
        return _player.setPlaylistMode(PlaylistMode.loop);
      case PlaylistMode.loop:
        return _player.setPlaylistMode(PlaylistMode.none);
    }
  }

  Future<void> toggleShuffle() => _player.setShuffle(!_player.state.shuffle);

  /// Absolute volume in the 0-100 range media_kit uses.
  Future<void> setVolume(double v) => _player.setVolume(v.clamp(0.0, 100.0));

  Future<void> toggleMute() {
    muted = !muted;
    if (muted) {
      _volumeBeforeMute = _player.state.volume;
      return _player.setVolume(0);
    }
    return _player.setVolume(_volumeBeforeMute);
  }

  // ---------- misc ----------
  /// Keep the CPU awake so background audio keeps playing.
  void setWakelock(bool on) {
    if (on) {
      WakelockPlus.enable();
    } else {
      WakelockPlus.disable();
    }
  }

  @override
  void dispose() {
    setWakelock(false);
    _player.dispose();
    super.dispose();
  }
}

/// Tiny app-wide state holder so the player outlives individual screens
/// (the Java app did the same with a shared foreground service).
class AppState {
  AppState._();
  static final AppState instance = AppState._();

  late final PlayerController player;

  void init() {
    MediaKit.ensureInitialized();
    player = PlayerController();
  }

  PlayerController get controller => player;
}
