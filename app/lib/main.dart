import 'dart:async';

import 'package:flutter/material.dart';

import 'deep_link_service.dart';
import 'player_controller.dart';
import 'theme.dart';
import 'widgets/library_screen.dart';
import 'widgets/player_screen.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Kick off the media engine (kept for the app's whole life so audio keeps
  // playing when the user leaves the player screen).
  AppState.instance.init();
  runApp(const TPlayerApp());
}

/// Root: shows the library, but if the app was opened (or re-opened) by a
/// TShortner deep link, immediately play that video in-app — no third-party
/// page. The deep link resolves to the R2 video mirror saved by the bot.
class TPlayerApp extends StatefulWidget {
  const TPlayerApp({super.key});

  @override
  State<TPlayerApp> createState() => _TPlayerAppState();
}

class _TPlayerAppState extends State<TPlayerApp> {
  // Reach the root Navigator reliably (works even before the first frame).
  final GlobalKey<NavigatorState> _navKey = GlobalKey<NavigatorState>();
  StreamSubscription<String>? _linkSub;

  @override
  void initState() {
    super.initState();
    // Links received while the app is already running (hot links).
    _linkSub = DeepLinkService.linkStream().listen(_handleLink);
    // Links that opened the app (cold start).
    DeepLinkService.initialLink().then(_handleLink);
  }

  @override
  void dispose() {
    _linkSub?.cancel();
    super.dispose();
  }

  Future<void> _handleLink(String? link) async {
    final (id, url) = await DeepLinkService.resolve(link);
    if (id == null || url == null) return;
    // Play in the shared engine, then jump straight to the player screen.
    final c = AppState.instance.controller;
    await c.open(items: [QueueItem(url, 'T-Player · $id')], startIndex: 0);
    await c.play();
    _navKey.currentState?.push(
      MaterialPageRoute<void>(builder: (_) => const PlayerScreen()),
    );
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'T-Player',
      navigatorKey: _navKey,
      debugShowCheckedModeBanner: false,
      theme: AppTheme.material(),
      home: const LibraryScreen(),
    );
  }
}
