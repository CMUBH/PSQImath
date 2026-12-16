"use strict";

const cbiKey = "cbi-records-v1";
const cbiForm = document.querySelector("#cbi-form");
const cbiQuestions = CBIGroups.flatMap(group => group.questions);
const cbiFeedback = document.querySelector("#cbi-feedback");
let cbiEditing = null;
let cbiRecords = readRecords();

function readRecords() {
  try {
    const values = JSON.parse(localStorage.getItem(cbiKey) || "[]");
    return Array.isArray(values) ? values.filter(item => item && /^\d{4}-\d{2}-\d{2}$/.test(item.date) &&
      Array.isArray(item.answers) && item.answers.length === 24 && item.answers.every(value => Number.isInteger(value) && value >= 0 && value <= 4)) : [];
  } catch { return []; }
}
function persist() { localStorage.setItem(cbiKey, JSON.stringify(cbiRecords)); }
function safeText(value) { return String(value ?? "").replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char])); }
function localDate() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }
function filenamePart(value) { return String(value ?? "").replace(/[<>:"/\\|?*]/g, "_").slice(0, 50); }
function totalScore(answers) { return answers.reduce((sum, value) => sum + value, 0); }
function showScore(total) {
  document.querySelector("#cbi-total").textContent = total;
  document.querySelector("#cbi-result").hidden = false;
}

let number = 0;
document.querySelector("#cbi-questions").innerHTML = CBIGroups.map(group => `
  <section><h2 class="cbi-group">${safeText(group.name)}</h2>${group.questions.map(question => {
    const index = number++;
    return `<fieldset class="cbi-question"><legend>${index + 1}. ${safeText(question)}</legend><div class="cbi-choices">${CBIOptions.map((option, value) =>
      `<label class="cbi-choice"><input type="radio" name="q${index}" value="${value}" aria-label="${safeText(option)}"><span>${safeText(option)}</span></label>`).join("")}</div></fieldset>`;
  }).join("")}</section>`).join("");
cbiForm.elements.date.value = localDate();
function cbiSetVisit(value) {
  cbiForm.elements.visitNumber.value = value;
  for (const button of document.querySelectorAll("[data-cbi-visit]"))
    button.setAttribute("aria-pressed", String(button.dataset.cbiVisit === value));
}
for (const button of document.querySelectorAll("[data-cbi-visit]")) button.addEventListener("click", () => {
  cbiSetVisit(cbiForm.elements.visitNumber.value === button.dataset.cbiVisit ? "" : button.dataset.cbiVisit);
});

function progress() {
  const count = cbiQuestions.filter((_, index) => cbiForm.querySelector(`input[name="q${index}"]:checked`)).length;
  document.querySelector("#cbi-progress").textContent = `已填 ${count} / 24 題`;
}
function currentAnswers() {
  const answers = cbiQuestions.map((_, index) => {
    const selected = cbiForm.querySelector(`input[name="q${index}"]:checked`);
    return selected ? Number(selected.value) : null;
  });
  const missing = answers.indexOf(null);
  if (missing !== -1) {
    cbiFeedback.textContent = `請先填寫第 ${missing + 1} 題。`;
    cbiForm.elements[`q${missing}`][0].focus();
    return null;
  }
  return answers;
}
function renderRecords() {
  document.querySelector("#cbi-count").textContent = cbiRecords.length;
  document.querySelector("#cbi-record-list").innerHTML = cbiRecords.length ? `<ol class="record-items">${cbiRecords.map((item, index) =>
    `<li class="record-item"><div class="record-main"><div class="record-summary"><strong>第 ${index + 1} 筆</strong><span>${safeText(item.date)}</span><button class="record-patient" type="button" data-restore="${index}">患者編號 ${safeText(item.patientId || "未填")}</button>${item.visitNumber ? `<span>Time ${safeText(item.visitNumber)}</span>` : ""}<span>總分 ${totalScore(item.answers)} / 96</span></div><div class="record-controls"><button class="record-pdf" type="button" data-pdf="${index}">輸出 PDF</button><button class="record-delete" type="button" data-delete="${index}">刪除</button></div></div></li>`).join("")}</ol>` : "<p>目前沒有已儲存紀錄。</p>";
}
function restore(item, index) {
  cbiForm.reset();
  cbiForm.elements.date.value = item.date;
  cbiForm.elements.patientId.value = item.patientId || "";
  cbiSetVisit(item.visitNumber || "");
  item.answers.forEach((answer, n) => { cbiForm.elements[`q${n}`].value = String(answer); });
  cbiEditing = index;
  cbiFeedback.textContent = `正在回看第 ${index + 1} 筆紀錄；修改後按「計算分數並記錄」會更新此筆。`;
  showScore(totalScore(item.answers));
  progress();
  window.scrollTo({top: 0, behavior: "smooth"});
}
cbiForm.addEventListener("change", () => { progress(); document.querySelector("#cbi-result").hidden = true; });
cbiForm.addEventListener("reset", () => {
  cbiEditing = null;
  cbiFeedback.textContent = "";
  document.querySelector("#cbi-result").hidden = true;
  setTimeout(() => { if (cbiEditing === null) cbiForm.elements.date.value = localDate(); cbiSetVisit(cbiForm.elements.visitNumber.value); progress(); }, 0);
});
cbiForm.addEventListener("submit", event => {
  event.preventDefault();
  const answers = currentAnswers();
  if (!answers) return;
  const total = totalScore(answers);
  showScore(total);
  const item = {date: cbiForm.elements.date.value, patientId: cbiForm.elements.patientId.value.trim(),
    visitNumber: cbiForm.elements.visitNumber.value, answers};
  const updating = cbiEditing !== null && cbiEditing >= 0 && cbiEditing < cbiRecords.length;
  if (updating) cbiRecords[cbiEditing] = item;
  else {
    cbiRecords.push(item);
    cbiEditing = cbiRecords.length - 1;
  }
  persist();
  renderRecords();
  cbiFeedback.textContent = `${updating ? "已更新" : "已記錄"}；總分 ${total} / 96 分。填下一位前請按「清除填答」。`;
});
document.querySelector("#cbi-record-list").addEventListener("click", async event => {
  const restoreButton = event.target.closest("[data-restore]");
  if (restoreButton) { restore(cbiRecords[Number(restoreButton.dataset.restore)], Number(restoreButton.dataset.restore)); return; }
  const deleteButton = event.target.closest("[data-delete]");
  if (deleteButton) {
    const index = Number(deleteButton.dataset.delete);
    cbiRecords.splice(index, 1);
    if (cbiEditing === index) cbiEditing = null;
    else if (cbiEditing !== null && index < cbiEditing) cbiEditing--;
    persist(); renderRecords();
    document.querySelector("#cbi-record-status").textContent = "已刪除紀錄。";
    return;
  }
  const pdfButton = event.target.closest("[data-pdf]");
  if (!pdfButton) return;
  const item = cbiRecords[Number(pdfButton.dataset.pdf)];
  pdfButton.disabled = true;
  try {
    const bytes = await CBIForm.makePdf(item);
    const url = URL.createObjectURL(new Blob([bytes], {type: "application/pdf"}));
    const link = document.createElement("a");
    link.href = url;
    link.download = `CBI量表_${item.date}_${filenamePart(item.patientId || "未填編號")}${item.visitNumber ? `_Time${item.visitNumber}` : ""}.pdf`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (error) {
    document.querySelector("#cbi-record-status").textContent = `PDF 製作失敗：${error.message}`;
  } finally { pdfButton.disabled = false; }
});
renderRecords();
