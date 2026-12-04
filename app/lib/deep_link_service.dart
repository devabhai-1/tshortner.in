import 'dart:convert';

import 'package:app_links/app_links.dart';
import 'package:http/http.dart' as http;

/// Deep-link + R2 resolution for T-Player.
///
/// Accepts TShortner deep links:
///   tshortner://video/<id>
///   tshortner://s/<id>
///   https://tshortner.in/s/<id>
///   https://tshortner.in/video/<id>
///
/// Resolves the id to a playable URL (prefer the R2 mirror the bot saved
/// under `allLinks/<id>/r2`), so a link click opens T-Player and plays the
/// video in-app — no third-party page.
class DeepLinkService {
  DeepLinkService._();
  static final AppLinks _links = AppLinks();

  static const _fbBase =
      'https://tshortner-in-default-rtdb.asia-southeast1.firebasedatabase.app';

  /// Link that opened the app (null if launched normally).
  static Future<String?> initialLink() async {
    final l = await _links.getInitialLink();
    return l?.toString();
  }

  /// Stream of links while the app is already running.
  static Stream<String> linkStream() =>
      _links.uriLinkStream.map((u) => u.toString()).asBroadcastStream();

  /// Extract the video id from a deep link.
  static String? videoIdFrom(String? link) {
    if (link == null || link.isEmpty) return null;
    Uri u;
    try {
      u = Uri.parse(link);
    } catch (_) {
      return null;
    }
    final segs = u.pathSegments.where((s) => s.isNotEmpty).toList();
    // The id is the last meaningful segment (not "s" / "video").
    for (int i = segs.length - 1; i >= 0; i--) {
      final s = segs[i];
      if (s != 's' && s != 'video') return s;
    }
    // Custom scheme may put the id in the host: tshortner://<id>
    final host = u.host;
    if (host.isNotEmpty && !host.contains('.') && host.length > 3) {
      return host;
    }
    return null;
  }

  /// Resolve a video id to a playable URL.
  /// Primary: R2 mirror saved by the bot at `allLinks/<id>/r2/url`.
  /// Fallback: the original open.tshortner link (so the app never goes blank).
  static Future<String?> resolvePlayableUrl(String id, {String? fallbackUrl}) async {
    try {
      final r = await http
          .get(Uri.parse('$_fbBase/allLinks/$id/r2.json'))
          .timeout(const Duration(seconds: 8));
      if (r.statusCode == 200) {
        final j = jsonDecode(r.body);
        final url = j is Map ? j['url'] : null;
        if (url is String && url.isNotEmpty) return url;
      }
    } catch (_) {}
    if (fallbackUrl != null && fallbackUrl.isNotEmpty) return fallbackUrl;
    // Fall back to the original Terabox short link (in-app it will be handled
    // by the player's error banner / re-open).
    return 'https://open.tshortner.in/s/$id';
  }

  /// Convenience: link -> (id, playableUrl).
  static Future<(String?, String?)> resolve(String? link) async {
    final id = videoIdFrom(link);
    if (id == null) return (null, null);
    final url = await resolvePlayableUrl(id, fallbackUrl: null);
    return (id, url);
  }
}
