// Google Apps Script：貼到 script.google.com 的新專案（Code.gs），部署為網頁應用程式。
// 信件會從部署者的 Gmail 寄出，不需要自己的網域。
const MAX_ATTACHMENTS = 60;
const MAX_TOTAL_BYTES = 20 * 1024 * 1024; // Gmail 附件總量上限約 25 MB
const SENDER_NAME = "穿戴式科技與高齡醫學實驗室";
const MAIL_SIGNATURE = "穿戴式科技與高齡醫學實驗室"; // 可在此加入電話、地址等資訊，使用 \n 換行。

function doPost(e) {
  try {
    const contents = e && e.postData && e.postData.contents;
    if (typeof contents !== "string" || !contents.trim()) {
      return reply({ok: false, error: "沒有收到寄送資料；請從量表網站按「寄送至信箱」，不要在 Apps Script 編輯器直接執行 doPost。"});
    }
    const payload = JSON.parse(contents);
    const recipient = String(payload.to || "").trim();
    if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(recipient) || recipient.length > 254) {
      return reply({ok: false, error: "收件 Email 格式不正確。"});
    }
    const files = payload.attachments;
    if (!Array.isArray(files) || files.length < 1 || files.length > MAX_ATTACHMENTS) {
      return reply({ok: false, error: "附件數量不正確，請分批寄送。"});
    }
    let total = 0;
    const blobs = files.map(file => {
      const name = String(file && file.filename || "");
      if (name.length > 180 || !/\.(pdf|xlsx)$/i.test(name) || typeof file.content !== "string") {
        throw new Error("附件資料無效。");
      }
      const bytes = Utilities.base64Decode(file.content);
      total += bytes.length;
      const type = /\.pdf$/i.test(name) ? "application/pdf"
        : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
      return Utilities.newBlob(bytes, type, name);
    });
    if (total > MAX_TOTAL_BYTES) return reply({ok: false, error: "附件過大，請分批寄送。"});
    if (MailApp.getRemainingDailyQuota() < 1) {
      return reply({ok: false, error: "今日寄信額度已用完，請明天再試。"});
    }
    const today = Utilities.formatDate(new Date(), "Asia/Taipei", "yyyy-MM-dd");
    const message = `附上量表紀錄，共 ${blobs.length} 個檔案。請妥善保存。`;
    const signatureHtml = MAIL_SIGNATURE.split("\n").map(line =>
      line.replace(/[&<>"']/g, character => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[character])
    ).join("<br>");
    MailApp.sendEmail({
      to: recipient,
      subject: `量表紀錄 ${today}`,
      body: `${message}\n\n--\n${MAIL_SIGNATURE}`,
      htmlBody: `<p>${message}</p><p style="margin-top:24px;color:#365b67">—<br>${signatureHtml}</p>`,
      name: SENDER_NAME,
      attachments: blobs
    });
    return reply({ok: true});
  } catch (error) {
    const errorId = Utilities.getUuid().slice(0, 8);
    const detail = String(error && (error.stack || error.message) || error);
    console.error(`寄信錯誤 ${errorId}: ${detail}`);
    if (error && error.message === "附件資料無效。") {
      return reply({ok: false, error: error.message});
    }
    if (/size|large|exceed/i.test(detail)) {
      return reply({ok: false, error: `附件或信件大小超過限制（錯誤代碼 ${errorId}）。`});
    }
    if (/quota|limit|too many/i.test(detail)) {
      return reply({ok: false, error: `寄信額度或頻率已達上限（錯誤代碼 ${errorId}）。`});
    }
    if (/authoriz|permission|access denied/i.test(detail)) {
      return reply({ok: false, error: `Apps Script 尚未取得寄信權限（錯誤代碼 ${errorId}）。`});
    }
    return reply({ok: false, error: `寄送失敗（錯誤代碼 ${errorId}）。請到 Apps Script「執行項目」查看詳細錯誤。`});
  }
}

// 在 Apps Script 編輯器可手動執行這個函式檢查寄信授權；不會寄出信件。
function testMailSetup() {
  const remaining = MailApp.getRemainingDailyQuota();
  console.log(`寄信服務可用，今日剩餘收件人額度：${remaining}`);
  return remaining;
}

function reply(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}
