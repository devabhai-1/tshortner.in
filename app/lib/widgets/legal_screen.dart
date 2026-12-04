import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:webview_flutter/webview_flutter.dart';

import '../theme.dart';

/// In-app legal pages (Settings / Privacy / Terms), rendered in a WebView from
/// the bundled assets — the Flutter equivalent of the Java LegalActivity.
///
/// The HTML is read straight out of the asset bundle and fed to
/// [WebViewController.loadHtmlString], which sidesteps the platform-specific
/// `asset://` URL-scheme quirks of webview_flutter.
class LegalScreen extends StatefulWidget {
  /// "settings" (default), "privacy", or "terms".
  final String page;
  const LegalScreen({super.key, this.page = 'settings'});

  @override
  State<LegalScreen> createState() => _LegalScreenState();
}

class _LegalScreenState extends State<LegalScreen> {
  late final WebViewController _controller;
  String _page = 'settings';
  bool _ready = false;

  @override
  void initState() {
    super.initState();
    _page = widget.page;
    _controller = WebViewController()
      ..setBackgroundColor(const Color(0xFF000000))
      ..setNavigationDelegate(NavigationDelegate(
        // The asset HTML has internal links (privacy.html etc.); those are
        // re-resolved in Dart here. Anything else is blocked (no external nav).
        onNavigationRequest: (req) {
          final m = RegExp(r'(settings|privacy|terms)\.html').firstMatch(req.url);
          if (m != null) {
            _go(m.group(1)!);
          }
          return NavigationDecision.prevent;
        },
      ));
    _load();
  }

  Future<void> _load() async {
    try {
      final html = await rootBundle.loadString('assets/legal/$_page.html');
      await _controller.loadHtmlString(html);
      if (mounted) setState(() => _ready = true);
    } catch (_) {
      if (mounted) setState(() => _ready = false);
    }
  }

  void _go(String page) {
    setState(() => _page = page);
    _load();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.bg,
      appBar: AppBar(
        backgroundColor: AppTheme.bg2,
        elevation: 0,
        title: Text(_title(),
            style: const TextStyle(
                color: AppTheme.textPrimary, fontWeight: FontWeight.bold)),
        leading: BackButton(color: AppTheme.textPrimary),
        actions: [
          if (_page == 'privacy')
            IconButton(
                onPressed: () => _go('terms'),
                icon: const Icon(Icons.description,
                    color: AppTheme.textPrimary)),
          const SizedBox(width: 4),
        ],
      ),
      body: _ready
          ? WebViewWidget(controller: _controller)
          : const Center(
              child: CircularProgressIndicator(color: AppTheme.accent)),
    );
  }

  String _title() {
    return switch (_page) {
      'privacy' => 'Privacy Policy',
      'terms' => 'Terms of Use',
      _ => 'Settings',
    };
  }
}
