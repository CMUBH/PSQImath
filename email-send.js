"use strict";

const MAIL_ENDPOINT = "https://script.google.com/macros/s/AKfycbxYFdElYRxWVAHV_IAmBgfhWpfSJ7TqT-aCAEO2L7YRwMpHy7s1IY9Eev6NGyXo3LX7/exec"; // 填入 Google Apps Script 網頁應用程式網址（結尾為 /exec）。

const mailPsqiHeaders = [
  "Date", "ID", "研究組別", "Time", "1", "2a", "2b", "3", "4",
  ..."abcdefghij".split("").map(letter => `5${letter}`), "6", "7", "鎮定安眠藥", "抗精神藥物", "抗憂鬱藥物", "用藥備註", "8", "9",
  "Sleep quality", "Sleep latency", "Sleep duration", "Sleep efficiency",
  "Sleep disturbance", "Use of sleep medication", "Daytime dysfunction", "睡眠效率", "PSQI Score"
];
const mailHamdHeaders = [
  "Date", "ID", "Time", "1. Depressed mood", "2. Feeling of Guilt", "3. Suicide",
  "4. Insomnia-Early", "5. Insomnia-Middle", "6. Insomnia-Late", "7. Work and Activities",
  "8. Retardation", "9. Agitation", "10. Anxiety-Psychic", "11. Anxiety-somatic",
  "12. Somatic Symptoms-Gastrointestinal", "13. Somatic symptoms-General", "14. Genital Symptoms",
  "15. Hypochondriasis", "16. Loss of weight", "17. Insight", "18. Diurnal variation",
  "19. Depersonalization and derealization", "20. Paranoid symptoms",
  "21. Obsessional and compulsive symptoms", "Total"
];
const mailPsqiKey = "psqi-calculator-records-v1";
const mailIntakeKey = "intake-records-v1";
const mailHamdKey = "hamd-calculator-records-v1";
const mailCbiKey = "cbi-records-v1";
const mailCollator = new Intl.Collator("zh-Hant", {numeric: true, sensitivity: "base"});
const mailButton = document.querySelector("#mail-send-btn");
const mailCurrentButton = document.querySelector("#mail-send-current-btn");
const mailStatus = document.querySelector("#mail-send-status");
const mailDialog = document.querySelector("#mail-send-dialog");
const mailRecipient = document.querySelector("#mail-recipient");

let mailBusy = false;
let mailSendScope = "all";

function mailSafePart(value) {
  return String(value ?? "").trim().replace(/[<>:"/\\|?*]/g, "_").slice(0, 50);
}
function mailLocalDate() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
}
function mailCompareRows(first, second) {
  const a = String(first[1] ?? "").trim(), b = String(second[1] ?? "").trim();
  if (!a || !b) return a ? -1 : b ? 1 : 0;
  const aVisit = [1, 2, 3, 4, 5].includes(Number(first[2])) ? Number(first[2]) : 6;
  const bVisit = [1, 2, 3, 4, 5].includes(Number(second[2])) ? Number(second[2]) : 6;
  return mailCollator.compare(a, b) || aVisit - bVisit;
}
function mailReadIntake() {
  try {
    const items = JSON.parse(localStorage.getItem(mailIntakeKey) || "[]");
    return Array.isArray(items) ? items.filter(item => item && typeof item === "object" &&
      item.fields && typeof item.fields === "object" &&
      /^\d{4}-\d{2}-\d{2}$/.test(item.date) && typeof item.patientId === "string") : [];
  } catch { return []; }
}
function mailReadPsqi() {
  try {
    const items = JSON.parse(localStorage.getItem(mailPsqiKey) || "[]");
    if (!Array.isArray(items)) return [];
    return items.flatMap(item => {
      if (!Array.isArray(item?.row) || !Number.isInteger(item.total) || item.total < 0 || item.total > 21 ||
          !/^\d{4}\/\d{2}\/\d{2}$/.test(item.row[0])) return [];
      const row = [...item.row];
      if (row.length === 30 && row[29] === item.total) {
        const bed = /^(\d{2}):(\d{2})$/.exec(row[3]);
        const wake = /^(\d{2}):(\d{2})$/.exec(row[6]);
        if (!bed || !wake || !Number.isFinite(Number(row[7])) || Number(row[7]) <= 0) return [];
        const inBed = ((Number(wake[1]) * 60 + Number(wake[2])) -
          (Number(bed[1]) * 60 + Number(bed[2])) + 1440) % 1440 || 1440;
        row.splice(29, 0, Number(row[7]) * 60 / inBed);
      }
      if (row.length === 32 && row[31] === item.total) row.splice(22, 1);
      if (row.length !== 31 || row[30] !== item.total) return [];
      const oldSuffix = /^(.*)\s+-([123])$/.exec(String(row[1] ?? ""));
      if (oldSuffix && Number(row[2]) === Number(oldSuffix[2])) row[1] = oldSuffix[1];
      return [{...item, row}];
    }).sort((a, b) => mailCompareRows(a.row, b.row));
  } catch { return []; }
}
function mailReadHamd() {
  try {
    const items = JSON.parse(localStorage.getItem(mailHamdKey) || "[]");
    return Array.isArray(items) ? items.filter(item =>
      item && Array.isArray(item.row) && item.row.length === mailHamdHeaders.length &&
      /^\d{4}\/\d{2}\/\d{2}$/.test(item.row[0]) &&
      Number.isInteger(item.total) && item.row[24] === item.total
    ).sort((a, b) => mailCompareRows(a.row, b.row)) : [];
  } catch { return []; }
}
function mailReadCbi() {
  try {
    const items = JSON.parse(localStorage.getItem(mailCbiKey) || "[]");
    return Array.isArray(items) ? items.filter(item => item && /^\d{4}-\d{2}-\d{2}$/.test(item.date) &&
      Array.isArray(item.answers) && item.answers.length === 24 &&
      item.answers.every(value => Number.isInteger(value) && value >= 0 && value <= 4)) : [];
  } catch { return []; }
}
function mailLoadScript(source) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = source;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`無法載入 ${source}，請重新整理頁面。`));
    document.head.append(script);
  });
}
async function mailEnsurePdfTools(intake, psqi, hamd, cbi) {
  if (intake.length && typeof IntakeForm === "undefined") {
    await mailLoadScript("intake-form-template.js");
    await mailLoadScript("intake-form.js");
  }
  if (psqi.length && typeof PsqiForm === "undefined") {
    await mailLoadScript("psqi-form-template.js");
    await mailLoadScript("psqi-form.js");
  }
  if (hamd.length && typeof HamdForm === "undefined") {
    await mailLoadScript("hamd-form-template.js");
    await mailLoadScript("hamd-form.js");
  }
  if (cbi.length && typeof CBIForm === "undefined") await mailLoadScript("cbi-form.js");
}
function mailPsqiWorkbookRow(item) {
  const row = [...item.row];
  [row[18], row[19], row[20], row[21]] = [row[21], row[18], row[19], row[20]];
  row.splice(20, 0, ...[0, 1, 2].map(index => item.medications?.[index] || null));
  row.splice(23, 0, item.medicationNote || null);
  row.splice(2, 0, item.studyGroup || null);
  return row;
}
function mailPsqiFormData(item) {
  const row = item.row;
  const data = new Map([
    ["date", String(row[0]).replaceAll("/", "-")],
    ["patientId", row[1] ?? ""], ["visitNumber", row[2] ?? ""], ["studyGroup", item.studyGroup || ""],
    ["bedHour", String(row[3]).split(":")[0]], ["bedMinute", String(row[3]).split(":")[1]],
    ["latency", row[4]],
    ["wakeHour", String(row[6]).split(":")[0]], ["wakeMinute", String(row[6]).split(":")[1]],
    ["duration", row[7]]
  ]);
  const answer = (name, value) => {
    if (value === null || value === undefined || value === "") return;
    const match = /^([0-3])(?:\(([\s\S]*)\))?$/.exec(String(value));
    if (!match) return;
    data.set(name, match[1]);
    if (match[2]) data.set(`${name}Note`, match[2]);
  };
  for (let index = 0; index < 10; index++) answer(`q5${index}`, row[8 + index]);
  for (let number = 6; number <= 9; number++) answer(`q${number}`, row[12 + number]);
  for (let index = 0; index < 3; index++) data.set(`q6Med${index}`, item.medications?.[index] || "");
  data.set("medicationNote", item.medicationNote || "");
  return data;
}
async function mailMakeFiles(intake, psqi, hamd, cbi) {
  await mailEnsurePdfTools(intake, psqi, hamd, cbi);
  const files = [];
  const sheets = [];
  if (psqi.length) sheets.push({name: "PSQI", rows: [mailPsqiHeaders, ...psqi.map(mailPsqiWorkbookRow)], percentColumn: 34});
  if (hamd.length) sheets.push({name: "HAMD", rows: [[...mailHamdHeaders.slice(0, 2), "研究組別", ...mailHamdHeaders.slice(2)],
    ...hamd.map(item => [...item.row.slice(0, 2), item.studyGroup || null, ...item.row.slice(2)])]});
  if (sheets.length) files.push({
    name: `${sheets.length === 1 ? sheets[0].name : "PSQI_HAMD"}_全部紀錄_${mailLocalDate()}.xlsx`,
    blob: PsqiWorkbook.makeXlsx(sheets)
  });
  for (const [index, item] of intake.entries()) {
    const bytes = await IntakeForm.makePdf(item);
    files.push({name: `個人資料表_${index + 1}_${item.date}_${mailSafePart(item.patientId || item.fields.name || "未填編號")}.pdf`,
      blob: new Blob([bytes], {type: "application/pdf"})});
  }
  for (const [index, item] of psqi.entries()) {
    const row = item.row;
    const bytes = await PsqiForm.makePdf(mailPsqiFormData(item));
    const visit = /^[1-5]$/.test(String(row[2] ?? "")) ? `_Time${row[2]}` : "";
    files.push({name: `PSQI_表單_${index + 1}_${String(row[0]).replaceAll("/", "-")}_${mailSafePart(row[1] || "未填編號")}${visit}.pdf`,
      blob: new Blob([bytes], {type: "application/pdf"})});
  }
  for (const [index, item] of hamd.entries()) {
    const row = item.row;
    const bytes = await HamdForm.makePdf(item);
    const visit = /^[1-5]$/.test(String(row[2] ?? "")) ? `_Time${row[2]}` : "";
    files.push({name: `HAMD_表單_${index + 1}_${String(row[0]).replaceAll("/", "-")}_${mailSafePart(row[1] || "未填編號")}${visit}.pdf`,
      blob: new Blob([bytes], {type: "application/pdf"})});
  }
  for (const [index, item] of cbi.entries()) {
    const bytes = await CBIForm.makePdf(item);
    const visit = /^[1-5]$/.test(String(item.visitNumber ?? "")) ? `_Time${item.visitNumber}` : "";
    files.push({name: `CBI量表_${index + 1}_${item.date}_${mailSafePart(item.patientId || "未填編號")}${visit}.pdf`,
      blob: new Blob([bytes], {type: "application/pdf"})});
  }
  return files;
}

async function mailBlobToBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(binary);
}

async function mailSend(scope, recipient) {
  if (mailBusy) return;
  const intake = scope === "intake" || scope === "current" ? mailReadIntake() : [];
  const psqi = scope === "psqi" || scope === "current" ? mailReadPsqi() : [];
  const hamd = scope === "hamd" || scope === "current" ? mailReadHamd() : [];
  const cbi = scope === "cbi" ? mailReadCbi() : [];
  mailStatus.hidden = false;
  if (!intake.length && !psqi.length && !hamd.length && !cbi.length) {
    mailStatus.textContent = "目前沒有已儲存的量表紀錄可寄送。";
    return;
  }
  mailBusy = true;
  mailButton.disabled = true;
  if (mailCurrentButton) mailCurrentButton.disabled = true;
  mailStatus.textContent = "正在產生附件…";
  try {
    const files = await mailMakeFiles(intake, psqi, hamd, cbi);
    if (files.length > 60 || files.reduce((total, file) => total + file.blob.size, 0) > 18 * 1024 * 1024) {
      throw new Error("附件過多或過大，請分批寄送。");
    }
    const attachments = [];
    for (const [index, file] of files.entries()) {
      mailStatus.textContent = `正在準備附件 ${index + 1}/${files.length}…`;
      attachments.push({filename: file.name, content: await mailBlobToBase64(file.blob)});
    }
    mailStatus.textContent = `正在寄送 ${files.length} 個附件…`;
    let response;
    try {
      // text/plain keeps this a simple CORS request, which Apps Script accepts.
      response = await fetch(MAIL_ENDPOINT, {
        method: "POST", credentials: "omit", cache: "no-store", redirect: "follow",
        headers: {"Content-Type": "text/plain;charset=utf-8"},
        body: JSON.stringify({to: recipient, attachments})
      });
    } catch {
      throw new Error("無法連接寄信服務，請檢查網路或服務設定。");
    }
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok) throw new Error(result.error || `寄送失敗（HTTP ${response.status}）。`);
    mailStatus.textContent = `已寄送 ${files.length} 個附件至 ${recipient}。請至信箱確認。`;
  } catch (error) {
    mailStatus.textContent = error.message || "寄送失敗，請稍後重試。";
    console.error("Email send failed", error);
  } finally {
    mailBusy = false;
    mailButton.disabled = false;
    if (mailCurrentButton) mailCurrentButton.disabled = false;
  }
}

function mailStart(scope) {
  if (mailBusy) return;
  mailSendScope = scope;
  document.querySelector("#mail-send-error").textContent = "";
  mailRecipient.value = "";
  mailDialog.showModal();
  mailRecipient.focus();
}

if (!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(MAIL_ENDPOINT)) {
  mailButton.hidden = false;
  mailButton.disabled = true;
  if (mailCurrentButton) { mailCurrentButton.hidden = false; mailCurrentButton.disabled = true; }
  mailStatus.hidden = false;
  mailStatus.textContent = "寄信服務尚未啟用，請聯絡管理員。";
} else {
  mailButton.hidden = false;
  mailButton.disabled = false;
  if (mailCurrentButton) { mailCurrentButton.hidden = false; mailCurrentButton.disabled = false; }
}
const mailPageScope = ({"index.html": "intake", "psqi.html": "psqi", "hamd.html": "hamd", "cbi.html": "cbi"})[
  location.pathname.split("/").pop().toLowerCase() || "index.html"
] || "intake";
mailButton.addEventListener("click", () => mailStart(mailPageScope));
if (mailCurrentButton) mailCurrentButton.addEventListener("click", () => mailStart("current"));
document.querySelector("#mail-send-cancel").addEventListener("click", () => mailDialog.close());
document.querySelector("#mail-send-form").addEventListener("submit", async event => {
  event.preventDefault();
  const recipient = mailRecipient.value.trim();
  if (!mailRecipient.checkValidity()) { mailRecipient.reportValidity(); return; }
  mailDialog.close();
  mailRecipient.value = "";
  await mailSend(mailSendScope, recipient);
});
