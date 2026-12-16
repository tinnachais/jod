import 'package:material_ui/material_ui.dart';

import 'api/models.dart';
import 'state/app_state.dart';

/// TH/EN copy. Kept in one place so it can move to ARB files when copy is finalised.
class S {
  S(this.en);
  final bool en;

  static S of(BuildContext context) => S(AppScope.of(context).isEnglish);

  String t(String th, String english) => en ? english : th;

  String get appName => 'จอด';
  String get searchHint => t('ค้นหาที่จอดรถ', 'Search parking');
  String get explore => t('สำรวจ', 'Explore');
  String get saved => t('บันทึกไว้', 'Saved');
  String get activity => t('กิจกรรม', 'Activity');
  String get profile => t('โปรไฟล์', 'Profile');
  String get nearMe => t('ใกล้ฉัน', 'Near me');
  String get availableNow => t('ว่างตอนนี้', 'Available now');
  String get openNow => t('เปิดอยู่', 'Open now');
  String get ev => 'EV';
  String get accessible => t('ผู้พิการ', 'Accessible');
  String get map => t('แผนที่', 'Map');
  String get list => t('รายการ', 'List');
  String get navigate => t('นำทาง', 'Navigate');
  String get chooseEntrance => t('เลือกทางเข้า', 'Choose entrance');
  String get chooseEntranceAndGo => t('เลือกทางเข้าและนำทาง', 'Choose entrance & navigate');
  String get rates => t('ค่าบริการ', 'Rates');
  String get hours => t('เวลาเปิด', 'Hours');
  String get byZone => t('แยกตามโซน', 'By zone');
  String get entrances => t('ทางเข้า', 'Entrances');
  String get noGuarantee => t('ไม่รับประกันว่าจะมีที่ว่างเมื่อไปถึง', 'Space is not guaranteed on arrival');
  String get retry => t('ลองอีกครั้ง', 'Retry');
  String get loadFailed => t('โหลดข้อมูลไม่สำเร็จ', 'Could not load data');
  String get nothingSaved => t('ยังไม่มีที่จอดที่บันทึกไว้', 'No saved places yet');
  String get savedOnDevice => t(
    'บันทึกไว้ในเครื่องนี้ เข้าสู่ระบบเพื่อซิงก์ทุกเครื่อง (เร็ว ๆ นี้)',
    'Saved on this device. Sign-in to sync is coming soon.',
  );
  String get language => t('ภาษา', 'Language');
  String get mapData => t('ข้อมูลแผนที่', 'Map data');
  String get guest => t('ผู้ใช้ทั่วไป', 'Guest');
  String get guestSub => t('ค้นหาได้เลยโดยไม่ต้องสมัคร', 'Search without an account');
  String get noResults => t('ไม่พบที่จอดในบริเวณนี้', 'No parking found here');
  String get myReports => t('รายงานของฉัน', 'My reports');
  String get activityEmpty => t('ยังไม่มีกิจกรรม', 'No activity yet');
  String get locationDenied =>
      t('ไม่ได้เปิดตำแหน่ง ค้นหาด้วยชื่อสถานที่ได้เลย', 'Location is off — search by place name instead');
  String get openInAppleMaps => t('นำทางด้วย Apple Maps', 'Navigate with Apple Maps');
  String get openInGoogleMaps => t('นำทางด้วย Google Maps', 'Navigate with Google Maps');
  String get cancel => t('ยกเลิก', 'Cancel');
  String get open24h => t('เปิด 24 ชม.', 'Open 24 h');
  String get closed => t('ปิดอยู่', 'Closed');
  String get open => t('เปิดอยู่', 'Open');
  String get hoursUnknown => t('ไม่ทราบเวลาเปิด', 'Hours unknown');

  String availabilityHeadline(Availability a) => switch (a.state) {
    AvailabilityState.available || AvailabilityState.limited => t('ว่าง ${a.count} คัน', '${a.count} spaces free'),
    AvailabilityState.full => t('เต็ม', 'Full'),
    AvailabilityState.unknown =>
      a.reason == 'STALE'
          ? t('ข้อมูลเก่า ไม่ทราบที่ว่างตอนนี้', 'Data out of date — availability unknown')
          : t('ไม่ทราบข้อมูลที่ว่าง', 'Availability unknown'),
  };

  String sourceLabel(Availability a) => switch (a.source) {
    AvailabilitySource.live => t('จากระบบลานจอด', 'from the car park system'),
    AvailabilitySource.operatorReported => t('ผู้ดูแลลานจอดแจ้ง', 'reported by operator'),
    AvailabilitySource.none => t('ไม่มีแหล่งข้อมูล', 'no data source'),
  };

  String updatedAgo(DateTime? at, DateTime now) {
    if (at == null) return '';
    final d = now.difference(at);
    if (d.inSeconds < 60) return t('อัปเดต ${d.inSeconds.clamp(0, 59)} วิที่แล้ว', 'updated ${d.inSeconds.clamp(0, 59)} s ago');
    if (d.inMinutes < 60) return t('อัปเดต ${d.inMinutes} นาทีที่แล้ว', 'updated ${d.inMinutes} min ago');
    return t('อัปเดต ${d.inHours} ชม.ที่แล้ว', 'updated ${d.inHours} h ago');
  }

  /// Straight-line distance, labelled as such until a routing provider is chosen.
  String distance(int? m) {
    if (m == null) return '';
    final v = m < 1000 ? t('$m ม.', '$m m') : t('${(m / 1000).toStringAsFixed(1)} กม.', '${(m / 1000).toStringAsFixed(1)} km');
    return v;
  }

  String weekday(int d) =>
      en ? const ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d] : const ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'][d];
}
