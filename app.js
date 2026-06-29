"use strict";

// ===== DOM 参照 =====
const startBtn = document.getElementById("startBtn");
const stopBtn = document.getElementById("stopBtn");
const clearBtn = document.getElementById("clearBtn");
const exportBtn = document.getElementById("exportBtn");
const statusEl = document.getElementById("status");
const countEl = document.getElementById("count");
const tbody = document.getElementById("resultBody");

// ===== 状態 =====
let watchId = null; // null = 停止中
let recordCount = 0; // IndexedDB に蓄積された全件数
let db = null; // IndexedDB 接続（null = 未接続 / 保存不可）

// 画面に同時表示する最大行数（IndexedDB には全件を蓄積する）
const MAX_ROWS = 50;

// 列ラベル（表ヘッダと同文言。カード型表示で項目名として使用）
const COL_LABELS = {
  index: "#",
  time: "取得時刻",
  latitude: "緯度 (度)",
  longitude: "経度 (度)",
  accuracy: "位置精度 (m)",
  altitude: "高度 (m)",
  altitudeAccuracy: "高度精度 (m)",
  heading: "進行方位 (度)",
  speed: "速度 (m/s)",
};

// watchPosition のオプション
const GEO_OPTIONS = {
  enableHighAccuracy: true, // 高精度測位を要求（GPS 等）
  maximumAge: 0, // キャッシュを使わず常に新しい値を取得
  timeout: 10000, // 10 秒でタイムアウト
};

// ===== IndexedDB ラッパー =====
// 依存ゼロを保つため生の IndexedDB API を Promise でラップする。
const DB_NAME = "geolocation-log";
const DB_VERSION = 1;
const STORE = "logs";

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains(STORE)) {
        d.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// add の戻り（採番された id）を resolve
function addRecord(record) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const req = tx.objectStore(STORE).add(record);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// 全件を id 昇順（＝古い順）で取得
function getAllRecords() {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function countRecords() {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).count();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function clearRecords() {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const req = tx.objectStore(STORE).clear();
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

// ===== ステータス表示 =====
function setStatus(message, kind /* "idle" | "watching" | "error" */) {
  statusEl.textContent = message;
  statusEl.className = "status status--" + kind;
}

function updateCount() {
  countEl.textContent = "取得件数: " + recordCount;
}

// ===== 値の整形 =====
// null / undefined / NaN は「取得不可」として null を返す（呼び出し側で "–" 表示）
function fmt(value, digits) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return null; // → 呼び出し側で na セル扱い
  }
  return typeof value === "number" ? value.toFixed(digits) : String(value);
}

function fmtTime(timestamp) {
  const d = new Date(timestamp);
  const pad = (n) => String(n).padStart(2, "0");
  const ms = String(d.getMilliseconds()).padStart(3, "0");
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${ms}`
  );
}

// セルを生成。値が null の場合は "–"（取得不可）として表示。
// label はカード型表示（モバイル）で項目名として data-label に入れる。
function addCell(row, label, formattedValue) {
  const td = document.createElement("td");
  td.dataset.label = label;
  if (formattedValue === null) {
    td.textContent = "–";
    td.classList.add("na");
  } else {
    td.textContent = formattedValue;
  }
  row.appendChild(td);
}

// position から保存用の生値レコード（id なし）を組み立てる
function toRecord(position) {
  const c = position.coords;
  return {
    timestamp: position.timestamp,
    latitude: c.latitude,
    longitude: c.longitude,
    accuracy: c.accuracy,
    altitude: c.altitude,
    altitudeAccuracy: c.altitudeAccuracy,
    heading: c.heading,
    speed: c.speed,
  };
}

// レコードを画面の先頭行として描画し、超過した最古行を削除する
function renderRow(id, record) {
  const row = document.createElement("tr");

  addCell(row, COL_LABELS.index, String(id));
  addCell(row, COL_LABELS.time, fmtTime(record.timestamp));
  addCell(row, COL_LABELS.latitude, fmt(record.latitude, 6));
  addCell(row, COL_LABELS.longitude, fmt(record.longitude, 6));
  addCell(row, COL_LABELS.accuracy, fmt(record.accuracy, 1));
  addCell(row, COL_LABELS.altitude, fmt(record.altitude, 1));
  addCell(row, COL_LABELS.altitudeAccuracy, fmt(record.altitudeAccuracy, 1));
  addCell(row, COL_LABELS.heading, fmt(record.heading, 1));
  addCell(row, COL_LABELS.speed, fmt(record.speed, 2));

  // 最新が一番上に来るよう先頭に挿入
  tbody.insertBefore(row, tbody.firstChild);

  // 画面表示は最大 MAX_ROWS 件。超過分（最古＝末尾）を削除
  while (tbody.children.length > MAX_ROWS) {
    tbody.lastElementChild.remove();
  }
}

// ===== コールバック =====
async function onSuccess(position) {
  const record = toRecord(position);

  let id;
  if (db) {
    try {
      id = await addRecord(record); // 採番された id を取得
    } catch (e) {
      setStatus("位置情報の保存に失敗しました: " + e.message, "error");
      return;
    }
  } else {
    // DB 未接続時はフォールバックで連番を振る（保存はされない）
    id = recordCount + 1;
  }

  recordCount += 1;
  updateCount();
  setStatus("監視中… 位置が更新されるたびに行を追記します。", "watching");

  renderRow(id, record);
}

function onError(err) {
  const messages = {
    1: "位置情報の利用が拒否されました（PERMISSION_DENIED）。ブラウザの許可設定を確認してください。",
    2: "位置を取得できませんでした（POSITION_UNAVAILABLE）。",
    3: "位置の取得がタイムアウトしました（TIMEOUT）。",
  };
  const message = messages[err.code] || `エラーが発生しました: ${err.message}`;
  setStatus(message, "error");
}

// ===== 監視の開始 / 停止 =====
function startWatch() {
  if (watchId !== null) return;
  watchId = navigator.geolocation.watchPosition(onSuccess, onError, GEO_OPTIONS);
  startBtn.disabled = true;
  stopBtn.disabled = false;
  setStatus("監視を開始しました。位置情報の取得を待っています…", "watching");
}

function stopWatch() {
  if (watchId === null) return;
  navigator.geolocation.clearWatch(watchId);
  watchId = null;
  startBtn.disabled = false;
  stopBtn.disabled = true;
  setStatus("監視を停止しました。", "idle");
}

async function clearRows() {
  if (db) {
    try {
      await clearRecords(); // IndexedDB も含め全削除
    } catch (e) {
      setStatus("記録の削除に失敗しました: " + e.message, "error");
      return;
    }
  }
  tbody.replaceChildren();
  recordCount = 0;
  updateCount();
}

// ===== CSV エクスポート =====
// CSV の 1 値をエスケープ（カンマ / ダブルクォート / 改行を含む場合は "" で囲む）
function csvCell(value) {
  if (value === null || value === undefined) return "";
  const s = String(value);
  if (/[",\r\n]/.test(s)) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

function csvTimestamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return (
    `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_` +
    `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
  );
}

async function exportCsv() {
  if (!db) {
    setStatus("データベースに接続できていないためエクスポートできません。", "error");
    return;
  }

  let records;
  try {
    records = await getAllRecords(); // id 昇順＝古い順（時系列昇順）
  } catch (e) {
    setStatus("エクスポートに失敗しました: " + e.message, "error");
    return;
  }

  if (records.length === 0) {
    setStatus("エクスポートする記録がありません。", "idle");
    return;
  }

  const header = [
    "#",
    "取得時刻",
    "緯度",
    "経度",
    "位置精度(m)",
    "高度(m)",
    "高度精度(m)",
    "進行方位(度)",
    "速度(m/s)",
  ];

  const lines = [header.map(csvCell).join(",")];
  for (const r of records) {
    // 生の数値をそのまま出力（精度を落とさない）。null は空欄。
    lines.push(
      [
        r.id,
        fmtTime(r.timestamp),
        r.latitude,
        r.longitude,
        r.accuracy,
        r.altitude,
        r.altitudeAccuracy,
        r.heading,
        r.speed,
      ]
        .map(csvCell)
        .join(",")
    );
  }

  // Excel で日本語ヘッダが文字化けしないよう UTF-8 BOM を付与
  const bom = "﻿";
  const csv = bom + lines.join("\r\n") + "\r\n";
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `geolocation-log_${csvTimestamp()}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);

  setStatus(`${records.length} 件を CSV にエクスポートしました。`, "idle");
}

// ===== 初期化 =====
async function init() {
  if (!("geolocation" in navigator)) {
    setStatus("このブラウザは Geolocation API に対応していません。", "error");
    startBtn.disabled = true;
    stopBtn.disabled = true;
    return;
  }

  startBtn.addEventListener("click", startWatch);
  stopBtn.addEventListener("click", stopWatch);
  clearBtn.addEventListener("click", clearRows);
  exportBtn.addEventListener("click", exportCsv);

  // IndexedDB 接続。失敗してもアプリは動かす（保存とエクスポートは無効）。
  try {
    db = await openDB();
    recordCount = await countRecords(); // 過去ログの行復元はしない（件数のみ反映）
    updateCount();
  } catch (e) {
    db = null;
    exportBtn.disabled = true;
    setStatus(
      "ログの保存（IndexedDB）を初期化できませんでした。監視は可能ですが記録は保存されません: " +
        e.message,
      "error"
    );
  }
}

init();
