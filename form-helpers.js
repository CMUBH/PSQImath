"use strict";
const FormHelpers = (() => {
  function groupPicker(form) {
    const input = form.elements.studyGroup;
    const buttons = [...form.querySelectorAll("[data-study-group]")];
    function set(value) {
      input.value = value || "";
      for (const button of buttons) button.setAttribute("aria-pressed", String(button.dataset.studyGroup === input.value));
    }
    for (const button of buttons) button.addEventListener("click", () =>
      set(input.value === button.dataset.studyGroup ? "" : button.dataset.studyGroup));
    form.addEventListener("reset", () => setTimeout(() => set(input.value), 0));
    return {set, get: () => input.value};
  }
  function labelOf(control) {
    const fieldset = control.closest("fieldset");
    if (fieldset) return fieldset.querySelector("legend")?.textContent.trim() || control.name;
    const question = control.closest(".question");
    if (question) return question.querySelector(".question-title")?.textContent.trim().replace(/\s*\*$/, "") || control.name;
    const field = control.closest("label,.field");
    if (field) return field.textContent.trim().replace(/\s*\*$/, "") || control.name;
    return control.getAttribute("aria-label") || control.name;
  }
  function warn(control, label, invalid = false) {
    window.alert(invalid ? `輸入格式有誤：${label}。請檢查內容。` : `尚未填寫：${label}。請先完成這一題。`);
    control.scrollIntoView({behavior: "smooth", block: "center"});
    control.focus({preventScroll: true});
    return false;
  }
  function validate(form) {
    for (const control of form.querySelectorAll("input,select,textarea")) {
      if (control.disabled || control.type === "hidden" || control.type === "button") continue;
      if (!control.checkValidity()) return warn(control, labelOf(control), !control.validity.valueMissing);
    }
    return true;
  }
  return {groupPicker, validate, warn};
})();
