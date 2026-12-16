import 'dart:io' show Platform;

import 'package:url_launcher/url_launcher.dart';

import '../api/models.dart';

/// External navigation to the exact chosen entrance coordinates (SITE-01).
/// Only these allowlisted hosts are ever opened.
Uri appleMapsUri(GeoPoint p) => Uri.https('maps.apple.com', '/', {'daddr': '${p.lat},${p.lng}', 'dirflg': 'd'});

Uri googleMapsUri(GeoPoint p) =>
    Uri.https('www.google.com', '/maps/dir/', {'api': '1', 'destination': '${p.lat},${p.lng}', 'travelmode': 'driving'});

Future<bool> openNavigation(GeoPoint p, {bool preferApple = true}) {
  final uri = (Platform.isIOS && preferApple) ? appleMapsUri(p) : googleMapsUri(p);
  return launchUrl(uri, mode: LaunchMode.externalApplication);
}
