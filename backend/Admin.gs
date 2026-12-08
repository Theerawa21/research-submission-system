/** Menu-visible installation commands. Web app callers must pass the owner check. */
function installSystem() {
  ownerOnly_();
  setupNewSystem_();
}

function promoteAdministrator() {
  ownerOnly_();
  promoteConfiguredAdmin_();
}

function ownerOnly_() {
  var active = Session.getActiveUser().getEmail();
  var effective = Session.getEffectiveUser().getEmail();
  if (!active || active !== effective) throw new Error('คำสั่งนี้ใช้ได้เฉพาะเจ้าของโครงการใน Apps Script editor');
}

