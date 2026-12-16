# JOD mobile (Flutter · iOS + Android)

Guest parking discovery: map with live counts, search (TH/EN/alias), site detail, choose entrance → Apple Maps / Google Maps,
saved places on device. TH/EN.

```bash
flutter pub get
flutter test
# Local API (services/api) must be running; Android emulator reaches the host via 10.0.2.2 automatically.
flutter run
# Point at another API / tile provider:
flutter run --dart-define=JOD_API_BASE=https://staging.example/v1 \
            --dart-define=JOD_TILE_URL='https://…/{z}/{x}/{y}.png' --dart-define=JOD_TILE_ATTRIBUTION='© OpenStreetMap · © Provider'
```

Rules this app keeps (see `docs/handoff`):
- Location is requested only when the user taps "near me"; search works without it (DISC-02).
- Availability is never shown as a guess: unknown is "?" + text; readings expire on the device at `freshUntil` (LIVE-04).
- Status is never colour-only; every badge has a spoken label.
- "Space is not guaranteed on arrival" appears on detail and list.
- Navigation goes to the chosen entrance's coordinates (SITE-01).
- Map attribution is always visible and links to the credits screen.

**Development tiles:** the default tile URL is `tile.openstreetmap.org`, which is allowed only for light development use
under the OSM tile policy. Production needs the chosen provider (open decision — `docs/DECISIONS.md`).

Uses `package:material_ui` (Material is unbundled from the framework as of Flutter 3.47).
