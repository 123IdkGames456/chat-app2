const SPREADSHEET_ID = "1wfmmVqHL5kkhq7AWUAaIBKvBBb0BHyOXR_DThDQIwMo";
const SHEET_NAME = "Messages";
const HEADERS = ["id", "username", "device_id", "pfp", "message", "image", "edited", "created_at"];
const HOST_LEASE_MS = 30000;

function setup() {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) sh = ss.insertSheet(SHEET_NAME);

  const values = sh.getDataRange().getValues();
  const oldHeaders = (values[0] || []).map(v => String(v).trim());
  const indexes = Object.fromEntries(oldHeaders.map((h, i) => [h, i]));
  const migrated = [];

  for (let r = 1; r < values.length; r++) {
    const old = values[r];
    const get = name => indexes[name] == null ? "" : old[indexes[name]];
    const image = get("image") || get("files") || "";
    migrated.push([
      get("id"), get("username"), get("device_id"), get("pfp"),
      get("message"), image, get("edited") || false, get("created_at")
    ]);
  }

  sh.clearContents();
  sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
  if (migrated.length) sh.getRange(2, 1, migrated.length, HEADERS.length).setValues(migrated);
  sh.setFrozenRows(1);
  sh.autoResizeColumns(1, HEADERS.length);
  return "Setup complete. Eight columns are ready.";
}

function doGet(e) {
  const action = String(e.parameter.action || "messages");
  let result;
  if (action === "messages") {
    result = { ok: true, messages: readMessages_() };
  } else if (action === "host") {
    const p = PropertiesService.getScriptProperties();
    const id = p.getProperty("BACKUP_HOST_ID") || "";
    const expires = Number(p.getProperty("BACKUP_HOST_EXPIRES") || 0);
    result = { ok: true, hostId: Date.now() < expires ? id : "", expires };
  } else {
    result = { ok: false, error: "Unknown action" };
  }
  return output_(result, e.parameter.callback);
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const body = JSON.parse((e.postData && e.postData.contents) || "{}");
    let result;
    switch (body.action) {
      case "claimHost": result = claimHost_(body.deviceId); break;
      case "heartbeat": result = heartbeat_(body.deviceId); break;
      case "releaseHost": result = releaseHost_(body.deviceId); break;
      case "save": result = saveMessage_(body.deviceId, body.message); break;
      case "edit": result = editMessage_(body.deviceId, body.id, body.text); break;
      case "delete": result = deleteMessage_(body.deviceId, body.id); break;
      default: result = { ok: false, error: "Unknown action" };
    }
    return output_(result);
  } catch (err) {
    return output_({ ok: false, error: String(err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

function claimHost_(deviceId) {
  if (!deviceId) return { ok: false, error: "Missing device ID" };
  const p = PropertiesService.getScriptProperties();
  const current = p.getProperty("BACKUP_HOST_ID") || "";
  const expires = Number(p.getProperty("BACKUP_HOST_EXPIRES") || 0);
  if (current && current !== deviceId && Date.now() < expires) {
    return { ok: true, isHost: false, hostId: current, expires };
  }
  const nextExpiry = Date.now() + HOST_LEASE_MS;
  p.setProperties({ BACKUP_HOST_ID: deviceId, BACKUP_HOST_EXPIRES: String(nextExpiry) });
  return { ok: true, isHost: true, hostId: deviceId, expires: nextExpiry };
}

function heartbeat_(deviceId) {
  const p = PropertiesService.getScriptProperties();
  if (!deviceId || p.getProperty("BACKUP_HOST_ID") !== deviceId) {
    return { ok: true, isHost: false };
  }
  const expires = Date.now() + HOST_LEASE_MS;
  p.setProperty("BACKUP_HOST_EXPIRES", String(expires));
  return { ok: true, isHost: true, expires };
}

function releaseHost_(deviceId) {
  const p = PropertiesService.getScriptProperties();
  if (deviceId && p.getProperty("BACKUP_HOST_ID") === deviceId) {
    p.deleteProperty("BACKUP_HOST_ID");
    p.deleteProperty("BACKUP_HOST_EXPIRES");
  }
  return { ok: true };
}

function saveMessage_(deviceId, message) {
  if (!isHost_(deviceId)) return { ok: false, error: "Not the backup host" };
  if (!message || !message.id) return { ok: false, error: "Missing message ID" };

  const row = [
    String(message.id),
    String(message.username || ""),
    String(message.device_id || ""),
    String(message.pfp || ""),
    String(message.message || ""),
    String(message.image || ""),
    Boolean(message.edited),
    String(message.created_at || new Date().toISOString())
  ];
  if (row.some((v, i) => typeof v === "string" && v.length > 45000 && [3, 5].includes(i))) {
    return { ok: false, error: "Image data exceeds the 45,000-character cell limit" };
  }

  const sh = sheet_();
  const last = sh.getLastRow();
  if (last >= 2) {
    const ids = sh.getRange(2, 1, last - 1, 1).getValues();
    const found = ids.findIndex(v => String(v[0]) === row[0]);
    if (found >= 0) {
      sh.getRange(found + 2, 1, 1, HEADERS.length).setValues([row]);
      return { ok: true, updated: true, id: row[0] };
    }
  }
  sh.appendRow(row);
  return { ok: true, updated: false, id: row[0] };
}

function editMessage_(deviceId, id, text) {
  if (!isHost_(deviceId)) return { ok: false, error: "Not the backup host" };
  const sh = sheet_();
  const row = findRow_(sh, id);
  if (!row) return { ok: false, error: "Message not found" };
  sh.getRange(row, 5).setValue(String(text || ""));
  sh.getRange(row, 7).setValue(true);
  return { ok: true };
}

function deleteMessage_(deviceId, id) {
  if (!isHost_(deviceId)) return { ok: false, error: "Not the backup host" };
  const sh = sheet_();
  const row = findRow_(sh, id);
  if (row) sh.deleteRow(row);
  return { ok: true, deleted: Boolean(row) };
}

function readMessages_() {
  const sh = sheet_();
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, HEADERS.length).getValues().map(r => ({
    id: String(r[0] || ""),
    username: String(r[1] || ""),
    device_id: String(r[2] || ""),
    pfp: String(r[3] || ""),
    message: String(r[4] || ""),
    image: String(r[5] || ""),
    edited: Boolean(r[6]),
    created_at: String(r[7] || "")
  })).filter(m => m.id);
}

function isHost_(deviceId) {
  const p = PropertiesService.getScriptProperties();
  return Boolean(deviceId) &&
    p.getProperty("BACKUP_HOST_ID") === deviceId &&
    Date.now() < Number(p.getProperty("BACKUP_HOST_EXPIRES") || 0);
}

function sheet_() {
  const sh = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(SHEET_NAME);
  if (!sh) throw new Error("Run setup() first");
  return sh;
}

function findRow_(sh, id) {
  if (!id || sh.getLastRow() < 2) return 0;
  const ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
  const index = ids.findIndex(r => String(r[0]) === String(id));
  return index < 0 ? 0 : index + 2;
}

function output_(data, callback) {
  const json = JSON.stringify(data);
  if (callback && /^[A-Za-z_$][\w.$]*$/.test(callback)) {
    return ContentService.createTextOutput(callback + "(" + json + ");")
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}
