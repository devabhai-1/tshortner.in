import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:share_plus/share_plus.dart';

import '../model.dart';
import '../theme.dart';

/// Fullscreen rich text & code viewer supporting .txt, .log, .json, .csv, .md, .xml, code files.
class TextViewerScreen extends StatefulWidget {
  final MediaItem item;

  const TextViewerScreen({super.key, required this.item});

  @override
  State<TextViewerScreen> createState() => _TextViewerScreenState();
}

class _TextViewerScreenState extends State<TextViewerScreen> {
  String _content = '';
  List<String> _lines = [];
  bool _loading = true;
  String? _error;

  // View settings
  double _fontSize = 13.0;
  bool _wrapLines = true;
  bool _showLineNumbers = true;

  // Search
  bool _searchActive = false;
  final TextEditingController _searchController = TextEditingController();
  final ScrollController _scrollController = ScrollController();
  List<int> _matchedLineIndices = [];
  int _currentMatchIdx = -1;

  // Stats
  int _totalWords = 0;
  int _totalChars = 0;

  @override
  void initState() {
    super.initState();
    _loadText();
  }

  @override
  void dispose() {
    _searchController.dispose();
    _scrollController.dispose();
    super.dispose();
  }

  Future<void> _loadText() async {
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      String raw = '';
      if (widget.item.uri.startsWith('http://') || widget.item.uri.startsWith('https://')) {
        final res = await http.get(Uri.parse(widget.item.uri));
        if (res.statusCode == 200) {
          raw = utf8.decode(res.bodyBytes, allowMalformed: true);
        } else {
          throw Exception('HTTP error ${res.statusCode}');
        }
      } else {
        final file = File(widget.item.uri);
        if (!await file.exists()) {
          throw Exception('File does not exist: ${widget.item.uri}');
        }
        final bytes = await file.readAsBytes();
        raw = utf8.decode(bytes, allowMalformed: true);
      }

      // Calculate statistics
      final lines = raw.split('\n');
      final words = raw.trim().isEmpty ? 0 : raw.split(RegExp(r'\s+')).length;
      final chars = raw.length;

      if (!mounted) return;
      setState(() {
        _content = raw;
        _lines = lines;
        _totalWords = words;
        _totalChars = chars;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = 'Failed to load text: $e';
        _loading = false;
      });
    }
  }

  void _onSearchChanged(String query) {
    if (query.trim().isEmpty) {
      setState(() {
        _matchedLineIndices = [];
        _currentMatchIdx = -1;
      });
      return;
    }

    final lower = query.toLowerCase();
    final matches = <int>[];
    for (var i = 0; i < _lines.length; i++) {
      if (_lines[i].toLowerCase().contains(lower)) {
        matches.add(i);
      }
    }

    setState(() {
      _matchedLineIndices = matches;
      _currentMatchIdx = matches.isNotEmpty ? 0 : -1;
    });

    if (matches.isNotEmpty) {
      _scrollToLine(matches.first);
    }
  }

  void _nextMatch() {
    if (_matchedLineIndices.isEmpty) return;
    setState(() {
      _currentMatchIdx = (_currentMatchIdx + 1) % _matchedLineIndices.length;
    });
    _scrollToLine(_matchedLineIndices[_currentMatchIdx]);
  }

  void _prevMatch() {
    if (_matchedLineIndices.isEmpty) return;
    setState(() {
      _currentMatchIdx = (_currentMatchIdx - 1 + _matchedLineIndices.length) %
          _matchedLineIndices.length;
    });
    _scrollToLine(_matchedLineIndices[_currentMatchIdx]);
  }

  void _scrollToLine(int lineIdx) {
    if (!_scrollController.hasClients) return;
    final approximateLineHeight = _fontSize * 1.5;
    final targetOffset = lineIdx * approximateLineHeight;
    _scrollController.animateTo(
      targetOffset.clamp(0.0, _scrollController.position.maxScrollExtent),
      duration: const Duration(milliseconds: 300),
      curve: Curves.easeInOut,
    );
  }

  void _copyAll() {
    if (_content.isEmpty) return;
    Clipboard.setData(ClipboardData(text: _content));
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('All text copied to clipboard'),
        duration: Duration(seconds: 2),
        backgroundColor: AppTheme.accent,
      ),
    );
  }

  void _share() {
    if (widget.item.uri.isNotEmpty && File(widget.item.uri).existsSync()) {
      SharePlus.instance.share(
        ShareParams(
          files: [XFile(widget.item.uri)],
          text: widget.item.title,
        ),
      );
    } else if (_content.isNotEmpty) {
      SharePlus.instance.share(
        ShareParams(
          text: _content,
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final ext = fileExtensionOf(widget.item.title).replaceAll('.', '').toUpperCase();

    return Scaffold(
      backgroundColor: const Color(0xFF14171A),
      appBar: AppBar(
        backgroundColor: const Color(0xFF1C2025),
        elevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back, color: Colors.white),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                if (ext.isNotEmpty)
                  Container(
                    margin: const EdgeInsets.only(right: 6),
                    padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 2),
                    decoration: BoxDecoration(
                      color: AppTheme.accent.withAlpha(50),
                      borderRadius: BorderRadius.circular(4),
                    ),
                    child: Text(
                      ext,
                      style: const TextStyle(
                        color: AppTheme.accent,
                        fontSize: 10,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                Expanded(
                  child: Text(
                    widget.item.title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w600,
                      color: Colors.white,
                    ),
                  ),
                ),
              ],
            ),
            if (!_loading && _error == null)
              Text(
                '${_lines.length} lines • $_totalWords words • ${humanSize(_totalChars)}',
                style: const TextStyle(fontSize: 11, color: AppTheme.textSecondary),
              ),
          ],
        ),
        actions: [
          IconButton(
            icon: Icon(
              _searchActive ? Icons.search_off : Icons.search,
              color: _searchActive ? AppTheme.accent : Colors.white70,
            ),
            tooltip: 'Search text',
            onPressed: () {
              setState(() {
                _searchActive = !_searchActive;
                if (!_searchActive) {
                  _searchController.clear();
                  _matchedLineIndices = [];
                  _currentMatchIdx = -1;
                }
              });
            },
          ),
          PopupMenuButton<String>(
            icon: const Icon(Icons.more_vert, color: Colors.white70),
            color: const Color(0xFF222831),
            onSelected: (val) {
              switch (val) {
                case 'copy':
                  _copyAll();
                  break;
                case 'share':
                  _share();
                  break;
                case 'wrap':
                  setState(() => _wrapLines = !_wrapLines);
                  break;
                case 'numbers':
                  setState(() => _showLineNumbers = !_showLineNumbers);
                  break;
                case 'font_plus':
                  setState(() => _fontSize = (_fontSize + 1.5).clamp(9.0, 28.0));
                  break;
                case 'font_minus':
                  setState(() => _fontSize = (_fontSize - 1.5).clamp(9.0, 28.0));
                  break;
              }
            },
            itemBuilder: (_) => [
              const PopupMenuItem(
                value: 'copy',
                child: Row(
                  children: [
                    Icon(Icons.copy, size: 18, color: Colors.white70),
                    SizedBox(width: 8),
                    Text('Copy All Text', style: TextStyle(color: Colors.white)),
                  ],
                ),
              ),
              const PopupMenuItem(
                value: 'share',
                child: Row(
                  children: [
                    Icon(Icons.share, size: 18, color: Colors.white70),
                    SizedBox(width: 8),
                    Text('Share', style: TextStyle(color: Colors.white)),
                  ],
                ),
              ),
              const PopupMenuDivider(),
              PopupMenuItem(
                value: 'wrap',
                child: Row(
                  children: [
                    Icon(_wrapLines ? Icons.check_box : Icons.check_box_outline_blank,
                        size: 18, color: AppTheme.accent),
                    const SizedBox(width: 8),
                    const Text('Word Wrap', style: TextStyle(color: Colors.white)),
                  ],
                ),
              ),
              PopupMenuItem(
                value: 'numbers',
                child: Row(
                  children: [
                    Icon(_showLineNumbers ? Icons.check_box : Icons.check_box_outline_blank,
                        size: 18, color: AppTheme.accent),
                    const SizedBox(width: 8),
                    const Text('Line Numbers', style: TextStyle(color: Colors.white)),
                  ],
                ),
              ),
              const PopupMenuDivider(),
              const PopupMenuItem(
                value: 'font_plus',
                child: Row(
                  children: [
                    Icon(Icons.text_increase, size: 18, color: Colors.white70),
                    SizedBox(width: 8),
                    Text('Increase Font (A+)', style: TextStyle(color: Colors.white)),
                  ],
                ),
              ),
              const PopupMenuItem(
                value: 'font_minus',
                child: Row(
                  children: [
                    Icon(Icons.text_decrease, size: 18, color: Colors.white70),
                    SizedBox(width: 8),
                    Text('Decrease Font (A-)', style: TextStyle(color: Colors.white)),
                  ],
                ),
              ),
            ],
          ),
        ],
      ),
      body: Column(
        children: [
          // Search Bar
          if (_searchActive) _buildSearchBar(),

          // Main text area
          Expanded(child: _buildBody()),
        ],
      ),
    );
  }

  Widget _buildSearchBar() {
    return Container(
      color: const Color(0xFF222831),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      child: Row(
        children: [
          Expanded(
            child: TextField(
              controller: _searchController,
              autofocus: true,
              style: const TextStyle(color: Colors.white, fontSize: 14),
              decoration: const InputDecoration(
                hintText: 'Search in file...',
                hintStyle: TextStyle(color: Colors.white38),
                isDense: true,
                border: InputBorder.none,
                prefixIcon: Icon(Icons.search, size: 20, color: AppTheme.accent),
              ),
              onChanged: _onSearchChanged,
            ),
          ),
          if (_matchedLineIndices.isNotEmpty) ...[
            Text(
              '${_currentMatchIdx + 1}/${_matchedLineIndices.length}',
              style: const TextStyle(color: AppTheme.accent, fontSize: 12, fontWeight: FontWeight.bold),
            ),
            IconButton(
              icon: const Icon(Icons.keyboard_arrow_up, color: Colors.white70, size: 20),
              onPressed: _prevMatch,
            ),
            IconButton(
              icon: const Icon(Icons.keyboard_arrow_down, color: Colors.white70, size: 20),
              onPressed: _nextMatch,
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildBody() {
    if (_loading) {
      return const Center(
        child: CircularProgressIndicator(color: AppTheme.accent),
      );
    }
    if (_error != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24.0),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.error_outline, size: 48, color: Colors.redAccent),
              const SizedBox(height: 12),
              Text(
                _error!,
                textAlign: TextAlign.center,
                style: const TextStyle(color: Colors.white70, fontSize: 14),
              ),
              const SizedBox(height: 16),
              ElevatedButton.icon(
                onPressed: _loadText,
                icon: const Icon(Icons.refresh),
                label: const Text('Retry'),
                style: ElevatedButton.styleFrom(backgroundColor: AppTheme.accent),
              ),
            ],
          ),
        ),
      );
    }

    final query = _searchController.text.trim().toLowerCase();

    // Horizontal scroll container if wrap is disabled
    Widget list = ListView.builder(
      controller: _scrollController,
      padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 12),
      itemCount: _lines.length,
      itemBuilder: (ctx, i) {
        final line = _lines[i];
        final isMatch = _matchedLineIndices.contains(i);
        final isCurrent = isMatch &&
            _currentMatchIdx >= 0 &&
            _matchedLineIndices[_currentMatchIdx] == i;

        return Container(
          color: isCurrent
              ? Colors.amber.withAlpha(60)
              : (isMatch ? Colors.amber.withAlpha(30) : Colors.transparent),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (_showLineNumbers)
                SizedBox(
                  width: 44,
                  child: Text(
                    '${i + 1}',
                    textAlign: TextAlign.right,
                    style: TextStyle(
                      fontFamily: 'monospace',
                      fontSize: _fontSize * 0.9,
                      color: isCurrent ? AppTheme.accent : Colors.white38,
                    ),
                  ),
                ),
              if (_showLineNumbers) const SizedBox(width: 12),
              Expanded(
                child: _buildLineText(line, query, isCurrent),
              ),
            ],
          ),
        );
      },
    );

    if (!_wrapLines) {
      list = SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: SizedBox(
          width: 1200,
          child: list,
        ),
      );
    }

    return SelectionArea(
      child: list,
    );
  }

  Widget _buildLineText(String line, String query, bool isCurrent) {
    if (query.isEmpty || !line.toLowerCase().contains(query)) {
      return Text(
        line.isEmpty ? ' ' : line,
        style: TextStyle(
          fontFamily: 'monospace',
          fontSize: _fontSize,
          height: 1.45,
          color: const Color(0xFFE2E8F0),
        ),
      );
    }

    // Split and highlight matches
    final spans = <TextSpan>[];
    final lower = line.toLowerCase();
    int start = 0;

    while (start < line.length) {
      final index = lower.indexOf(query, start);
      if (index == -1) {
        spans.add(TextSpan(text: line.substring(start)));
        break;
      }
      if (index > start) {
        spans.add(TextSpan(text: line.substring(start, index)));
      }
      spans.add(
        TextSpan(
          text: line.substring(index, index + query.length),
          style: TextStyle(
            backgroundColor: isCurrent ? Colors.amber : Colors.yellow.withAlpha(140),
            color: Colors.black,
            fontWeight: FontWeight.bold,
          ),
        ),
      );
      start = index + query.length;
    }

    return RichText(
      text: TextSpan(
        style: TextStyle(
          fontFamily: 'monospace',
          fontSize: _fontSize,
          height: 1.45,
          color: const Color(0xFFE2E8F0),
        ),
        children: spans,
      ),
    );
  }
}

