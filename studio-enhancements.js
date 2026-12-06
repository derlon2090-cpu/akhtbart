const realtimeBundleReady = import("/realtime-results.js").catch(() => null);
const lightThemeMigration = "studio-light-default-v2";
if (!localStorage.getItem(lightThemeMigration)) {
  localStorage.setItem("studio-theme", "light");
  localStorage.setItem(lightThemeMigration, "1");
}
if (localStorage.getItem("studio-theme") !== "dark") {
  document.documentElement.dataset.theme = "light";
  const toggle = document.querySelector("#themeToggle");
  if (toggle) toggle.textContent = "☾ الوضع الداكن";
}
let registrationIndex = 0;
const defaultRegistrationFields = () => [
  { id: "name", label: "اسم الطالب الثلاثي", type: "text", required: true },
  { id: "email", label: "البريد الإلكتروني", type: "email", required: true },
  {
    id: "honor",
    label: "أقر أن البيانات المدخلة تخصني وأنني سأجيب بنفسي",
    type: "checkbox",
    required: true,
  },
];
const quizTemplates = {
  quick: {
    duration: 10,
    passing: 50,
    attempts: 1,
    description: "اختبار قصير لقياس الفهم بسرعة. اقرأ السؤال جيدًا قبل اختيار الإجابة.",
    fields: defaultRegistrationFields().slice(0, 2),
  },
  academic: {
    duration: 30,
    passing: 60,
    attempts: 1,
    description: "اختبار أكاديمي منظم. تأكد من صحة بياناتك، ثم أجب عن جميع الأسئلة قبل انتهاء الوقت.",
    fields: defaultRegistrationFields(),
  },
  comprehensive: {
    duration: 60,
    passing: 70,
    attempts: 1,
    description: "تقييم شامل لقياس المعرفة والفهم والتطبيق. راجع إجاباتك بعناية قبل التسليم.",
    fields: [
      ...defaultRegistrationFields(),
      {
        id: "student_id",
        label: "الرقم الطلابي أو الجامعي",
        type: "text",
        required: true,
      },
      {
        id: "classroom",
        label: "الصف أو الشعبة",
        type: "text",
        required: true,
      },
    ],
  },
};

const quizDateFormat = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const localDateTimeValue = (date) => quizDateFormat.format(date).replace(" ", "T");
const scheduleDate = (value) => value ? new Date(`${value}+03:00`).toISOString() : null;
const scheduleLabel = new Intl.DateTimeFormat("ar-SA-u-ca-gregory", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Riyadh",
});
function initializeNewQuizSchedule() {
  const start = $("#quizForm")?.elements.namedItem("startsAt"),
    end = $("#quizForm")?.elements.namedItem("endsAt");
  if (!start || !end) return;
  start.min = "";
  start.value = "";
  end.min = "";
}
function syncQuizSchedule() {
  const start = $("#quizForm")?.elements.namedItem("startsAt"),
    end = $("#quizForm")?.elements.namedItem("endsAt");
  if (!start || !end) return;
  end.min = start.value || start.min;
  end.setCustomValidity(start.value && end.value && end.value <= start.value
    ? "يجب أن يكون موعد الإغلاق بعد موعد الفتح."
    : "");
}

function renderRegistrationFields(fields = defaultRegistrationFields()) {
  const root = $("#registrationFields");
  if (!root) return;
  root.innerHTML = "";
  registrationIndex = 0;
  fields.forEach(addRegistrationField);
}
function addRegistrationField(field = {}) {
  const root = $("#registrationFields");
  if (!root) return;
  const id = field.id || `field_${Date.now().toString(36)}_${registrationIndex++}`;
  const row = document.createElement("div");
  row.className = "registration-field";
  row.dataset.fieldId = id;
  row.innerHTML = `<input class="input field-label" maxlength="120" value="${esc(field.label || "حقل مخصص")}" aria-label="اسم الحقل"><select class="field-type" aria-label="نوع الحقل"><option value="text">نص</option>${id === "name" ? '<option value="arabic_name">اسم ثلاثي بالعربية</option>' : ""}<option value="email">بريد إلكتروني</option><option value="school_email">بريد مدرسي</option><option value="number">رقم</option><option value="select">قائمة خيارات</option><option value="checkbox">إقرار / موافقة</option></select><label class="required-toggle"><input class="field-required" type="checkbox" ${id === "name" ? "checked disabled" : field.required !== false ? "checked" : ""}> مطلوب</label>${id === "name" ? '<span class="badge">أساسي</span>' : '<button class="btn ghost remove-field" type="button">حذف</button>'}<input class="input field-options ${field.type === "select" ? "" : "hidden"}" maxlength="800" value="${esc((field.options || []).join("، "))}" placeholder="خيارات القائمة مفصولة بفاصلة" style="grid-column:1/-1">`;
  root.append(row);
  row.querySelector(".field-type").value = field.type || "text";
  row.querySelector(".field-type").onchange = (e) => row.querySelector(".field-options").classList.toggle("hidden", e.target.value !== "select");
  row.querySelector(".remove-field")?.addEventListener("click", () => row.remove());
}
function registrationFieldsValue() {
  return $$("#registrationFields .registration-field").map((row) => {
    const type = row.querySelector(".field-type").value,
      field = {
        id: row.dataset.fieldId,
        label: row.querySelector(".field-label").value.trim(),
        type,
        required: row.querySelector(".field-required").checked,
      };
    if (type === "select")
      field.options = row
        .querySelector(".field-options")
        .value.split(/[،,\n]/)
        .map((x) => x.trim())
        .filter(Boolean);
    return field;
  });
}

function updateQuestionCount() {
  const count = $$("#questions .question-card").length,
    target = $("#questionCount"),
    total = $$("#questions .question-points").reduce((sum, input) => sum + (Number(input.value) || 0), 0);
  if (target) target.textContent = `${count} ${count === 1 ? "سؤال" : "أسئلة"}`;
  if ($("#scoreTotal")) $("#scoreTotal").textContent = `المجموع الحالي: ${Math.round(total * 100) / 100} درجة`;
}
const originalAddQuestion = addQuestion;
const originalQuestionsValue = questionsValue;
function attachExplanation(card, value = "") {
  let saved = value;
  const select = card.querySelector(".qtype"),
    add = () => {
      if (card.querySelector(".explanation")) return;
      const field = document.createElement("label");
      field.className = "field";
      field.innerHTML = `شرح الإجابة (اختياري)<textarea class="explanation" rows="2" maxlength="1000" placeholder="تفسير مختصر يظهر لاحقًا في التقارير">${esc(saved)}</textarea>`;
      card.querySelector(".qfields").append(field);
    };
  add();
  select.addEventListener(
    "change",
    () => {
      saved = card.querySelector(".explanation")?.value || saved;
    },
    { capture: true },
  );
  select.addEventListener("change", () => queueMicrotask(add));
}
function attachQuestionPoints(card, value = 1) {
  if (card.querySelector(".question-points")) return;
  const field = document.createElement("label");
  field.className = "field question-points-control";
  field.style.cssText = "max-width:190px;margin:10px 0";
  field.innerHTML = `درجة السؤال<input class="input question-points" type="number" min="0.01" max="10000" step="0.01" value="${esc(Number(value) > 0 ? Math.round(Number(value) * 100) / 100 : 1)}" aria-label="درجة السؤال">`;
  card.querySelector(".question-row").after(field);
  field.querySelector("input").addEventListener("input", updateQuestionCount);
}
function attachAiReview(card, q = {}) {
  const meta = q.aiMeta;
  if (!meta) return;
  card.dataset.aiMeta = JSON.stringify(meta);
  card.dataset.aiTags = JSON.stringify(q.tags || []);
  card.dataset.aiExtra = JSON.stringify({
    source: q.source,
    difficulty: q.difficulty,
    modelAnswer: q.modelAnswer,
    gradingKeywords: q.gradingKeywords,
    correctionIfFalse: q.correctionIfFalse,
  });
  const sourceText =
      {
        explicit_marker: "علامة صريحة",
        answer_key: "مفتاح الحلول",
        inferred: "استنتاج ذكي",
        document: "مستند مرفوع",
      }[meta.answerSource] || "تحليل ذكي",
    confidence = Math.round((Number(meta.confidenceScore) || 0) * 100),
    panel = document.createElement("div");
  panel.className = "callout ai-review";
  panel.style.marginTop = "10px";
  panel.innerHTML = `<div class="actions" style="justify-content:space-between"><span><b>تحليل الإجابة: ${sourceText}</b> · الثقة ${confidence}٪</span>${meta.duplicateOptionsRemoved ? `<span class="badge wait">حُذف ${meta.duplicateOptionsRemoved} خيار مكرر</span>` : ""}</div>${q.source ? `<div class="muted" style="margin-top:7px">صفحة ${q.source.page} · ${q.source.grounded ? "مرجع متحقق ✓" : "الاقتباس يحتاج مراجعة"}<br>«${esc(q.source.citation || "")}»</div>` : ""}${q.tags?.length ? `<div class="muted" style="margin-top:7px">الوسوم: ${q.tags.map(esc).join(" · ")}</div>` : ""}${meta.requiresReview ? `<label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input class="ai-reviewed" type="checkbox" ${meta.reviewed ? "checked" : ""}> راجعت السؤال والإجابة والمرجع وأؤكد صحتها</label>` : '<div class="badge" style="margin-top:9px">تم استخراج الإجابة من النص</div>'}`;
  card.append(panel);
}
addQuestion = function (q = {}) {
  originalAddQuestion(q);
  const card = $$("#questions .question-card").at(-1);
  if (card) {
    attachQuestionPoints(card, q.points);
    attachExplanation(card, q.explanation || "");
    attachAiReview(card, q);
  }
  updateQuestionCount();
};
questionsValue = function () {
  const values = originalQuestionsValue();
  $$("#questions .question-card").forEach((card, index) => {
    values[index].points = Math.round(Number(card.querySelector(".question-points")?.value || 1) * 100) / 100;
    const explanation = card.querySelector(".explanation")?.value.trim();
    if (explanation) values[index].explanation = explanation;
    try {
      const meta = JSON.parse(card.dataset.aiMeta || "null");
      if (meta) {
        meta.reviewed = card.querySelector(".ai-reviewed")?.checked ?? meta.reviewed;
        values[index].aiMeta = meta;
        values[index].tags = JSON.parse(card.dataset.aiTags || "[]");
        const extra = JSON.parse(card.dataset.aiExtra || "{}");
        for (const [key, value] of Object.entries(extra)) if (value !== undefined) values[index][key] = value;
      }
    } catch {}
  });
  return values;
};
$$("#questions .question-card").forEach((card) => {
  attachQuestionPoints(card);
  attachExplanation(card);
});
new MutationObserver(updateQuestionCount).observe($("#questions"), {
  childList: true,
});

function applyQuizTemplate(name) {
  const template = quizTemplates[name];
  if (!template) return;
  const f = $("#quizForm");
  f.elements.duration.value = template.duration;
  f.elements.passing.value = template.passing;
  f.elements.attempts.value = template.attempts;
  f.elements.description.value = template.description;
  renderRegistrationFields(template.fields);
  $("#quizFeedback").classList.add("hidden");
  document.querySelector(".builder-grid")?.scrollIntoView({ behavior: "smooth", block: "start" });
}
$$("[data-quiz-template]").forEach((button) => (button.onclick = () => applyQuizTemplate(button.dataset.quizTemplate)));
$("#addRegistrationField").onclick = () => addRegistrationField();

const integritySection = document.createElement("section");
integritySection.className = "card step-card";
integritySection.innerHTML = `<div class="step-title"><span class="step-number">3</span><div><h3>عرض الأسئلة والنزاهة</h3></div></div>
  <div class="quiz-policy">
    <div class="policy-group">
      <h4>عرض الأسئلة</h4>
      <label><input id="shuffleQuestions" type="checkbox" checked> خلط ترتيب الأسئلة لكل طالب</label>
      <label><input id="shuffleOptions" type="checkbox" checked> خلط خيارات الاختيار من متعدد</label>
      <label><input id="showStudentResult" type="checkbox" checked> إظهار الدرجة للطالب بعد التسليم</label>
      <label class="field">مؤقت كل سؤال بالثواني (0 = معطل)<input id="perQuestionSec" class="input" type="number" min="0" max="3600" value="0"></label>
    </div>
    <div class="policy-group">
      <h4>حماية المحتوى</h4>
      <label><input id="disableCopy" type="checkbox" checked> تعطيل نسخ الأسئلة وتحديدها</label>
      <label><input id="protectScreens" type="checkbox"> علامة مائية باسم الطالب وإخفاء الأسئلة عند فقدان التركيز أو الطباعة</label>
      <small class="muted">لقطات الشاشة وتصوير الجهاز ممكنان خارج المتصفح.</small>
    </div>
    <div class="policy-group">
      <h4>مغادرة التبويب</h4>
      <label><input id="trackTabSwitches" type="checkbox" checked> رصد مغادرة تبويب الاختبار</label>
      <label class="field">حد المغادرات قبل القفل (0 = تسجيل فقط)<input id="tabSwitchLimit" class="input" type="number" min="0" max="20" value="3"></label>
    </div>
  </div>`;
document.querySelector("#registrationFields")?.closest(".step-card")?.after(integritySection);
function syncTabTracking() {
  $("#tabSwitchLimit").disabled = !$("#trackTabSwitches").checked;
}
$("#trackTabSwitches").addEventListener("change", syncTabTracking);

function integritySettingsValue() {
  const trackTabSwitches = $("#trackTabSwitches").checked;
  return {
    trackTabSwitches,
    tabSwitchLimit: trackTabSwitches ? Number($("#tabSwitchLimit").value) || 0 : 0,
    protectScreens: $("#protectScreens").checked,
    showStudentResult: $("#showStudentResult").checked,
    disableCopy: $("#disableCopy").checked,
    shuffleQuestions: $("#shuffleQuestions").checked,
    shuffleOptions: $("#shuffleOptions").checked,
    perQuestionSec: Number($("#perQuestionSec").value) || 0,
  };
}

let documentFile = null,
  documentBase64 = "";
const documentBox = document.createElement("div");
documentBox.className = "bulk-box";
documentBox.style.marginBottom = "18px";
documentBox.innerHTML = `<div class="section-head"><div><b>تحويل كتاب أو PDF إلى اختبار</b><p class="format-hint">ارفع PDF أو صورة أو ملفًا نصيًا، وحدد الصفحات وأنواع الأسئلة. تبقى كل الأسئلة في مساحة مراجعة قبل الحفظ.</p></div><span class="badge">Ollama محلي</span></div><label id="documentDrop" style="display:block;padding:22px;text-align:center;border:1px dashed #818cf8;border-radius:14px;cursor:pointer"><input id="documentFile" type="file" accept="application/pdf,image/*,.txt,.md" hidden><b>اسحب الملف هنا أو انقر للاختيار</b><br><span id="documentMeta" class="muted">PDF / صورة / نص — حتى 25MB محلياً</span></label><div class="form-grid" style="margin-top:14px"><label class="field">الصفحات<input id="pageRanges" class="input" value="all" placeholder="all أو 12-25, 40-48"></label><label class="field">عدد الأسئلة<input id="documentQuestionCount" class="input" type="number" min="1" max="50" value="10"></label><label class="field">الخيارات<select id="documentOptions"><option value="4">4 خيارات</option><option value="3">3 خيارات</option></select></label><label class="field">الصعوبة<select id="documentDifficulty"><option value="mixed">مزيج متوازن</option><option value="easy">سهل</option><option value="medium">متوسط</option><option value="hard">صعب</option></select></label><label class="field">اللغة<select id="documentLanguage"><option value="same">لغة المصدر</option><option value="Arabic">العربية</option><option value="English">English</option></select></label><label class="field wide">مجال التركيز<input id="documentFocus" class="input" placeholder="المفاهيم، التعريفات، العمليات، الاستنتاج…"></label></div><div class="actions" style="margin:12px 0"><button type="button" class="btn secondary distribution-preset" data-dist="60,40,0">قياسي 60/40</button><button type="button" class="btn secondary distribution-preset" data-dist="50,30,20">شامل 50/30/20</button><button type="button" class="btn secondary distribution-preset" data-dist="100,0,0">مراجعة MCQ</button></div><div class="form-grid"><label class="field">اختيار من متعدد %<input id="distMcq" class="input" type="number" min="0" max="100" value="60"></label><label class="field">صح/خطأ %<input id="distTf" class="input" type="number" min="0" max="100" value="40"></label><label class="field">مقالي قصير %<input id="distShort" class="input" type="number" min="0" max="100" value="0"></label></div><div class="actions"><button type="button" class="btn" id="generateDocumentQuestions">✦ استخراج وتوليد الأسئلة</button><button type="button" class="btn secondary" id="deduplicateQuestions">فحص التكرار</button></div><div id="documentStatus" class="status-line" role="status"></div>`;
document.querySelector(".bulk-box")?.before(documentBox);
const readFile = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
async function selectDocument(file) {
  if (!file) return;
  documentFile = file;
  documentBase64 = "";
  $("#documentMeta").textContent = `${file.name} · ${(file.size / 1024 / 1024).toFixed(2)}MB · جارٍ قراءة البيانات…`;
  try {
    documentBase64 = await readFile(file);
    const { r, p } = await api("/api/studio/document-questions", {
      method: "POST",
      body: JSON.stringify({
        action: "inspect",
        fileName: file.name,
        mimeType: file.type,
        data: documentBase64,
      }),
    });
    if (!r.ok) throw Error(p.error);
    $("#documentMeta").textContent = `${file.name} · ${(file.size / 1024 / 1024).toFixed(2)}MB · ${p.totalPages} صفحة`;
    $("#documentStatus").textContent = "الملف جاهز. اختر النطاق وإعدادات التوليد.";
  } catch (error) {
    $("#documentStatus").textContent = error.message === "file_too_large" ? "الملف أكبر من الحد المحلي 25MB." : "تعذر قراءة الملف أو نوعه غير مدعوم.";
  }
}
$("#documentFile").onchange = (e) => selectDocument(e.target.files[0]);
for (const event of ["dragenter", "dragover"])
  $("#documentDrop").addEventListener(event, (e) => {
    e.preventDefault();
    e.currentTarget.style.background = "#6366f118";
  });
$("#documentDrop").addEventListener("dragleave", (e) => (e.currentTarget.style.background = ""));
$("#documentDrop").addEventListener("drop", (e) => {
  e.preventDefault();
  e.currentTarget.style.background = "";
  selectDocument(e.dataTransfer.files[0]);
});
$$(".distribution-preset").forEach(
  (button) =>
    (button.onclick = () => {
      const [a, b, c] = button.dataset.dist.split(",");
      $("#distMcq").value = a;
      $("#distTf").value = b;
      $("#distShort").value = c;
    }),
);
$("#generateDocumentQuestions").onclick = async () => {
  const button = $("#generateDocumentQuestions"),
    status = $("#documentStatus");
  if (!documentFile || !documentBase64) return (status.textContent = "اختر ملفاً أولاً.");
  const distribution = {
    multiple_choice: Number($("#distMcq").value),
    true_false: Number($("#distTf").value),
    short_answer: Number($("#distShort").value),
  };
  if (Object.values(distribution).reduce((a, b) => a + b, 0) !== 100) return (status.textContent = "يجب أن يكون مجموع نسب الأنواع 100٪.");
  button.disabled = true;
  status.textContent = "يُستخرج النص ويُنظف، ثم يولّد Ollama أسئلة موثقة بالمصدر…";
  try {
    const { r, p } = await api("/api/studio/document-questions", {
      method: "POST",
      body: JSON.stringify({
        action: "generate",
        fileName: documentFile.name,
        mimeType: documentFile.type,
        data: documentBase64,
        pageRanges: $("#pageRanges").value,
        settings: {
          totalQuestions: Number($("#documentQuestionCount").value),
          optionCount: Number($("#documentOptions").value),
          difficulty: $("#documentDifficulty").value,
          language: $("#documentLanguage").value,
          focus: $("#documentFocus").value,
          distribution,
        },
      }),
    });
    if (!r.ok) throw Error(p.error);
    appendImportedQuestions(p.questions);
    status.textContent = `أضيف ${p.questions.length} سؤال من الصفحات ${p.sourceInfo.pagesExtracted}. راجع كل سؤال ومرجعه ثم أكد صحته.${p.warnings?.length ? ` ${p.warnings.length} مرجع يحتاج تدقيقاً يدوياً.` : ""}`;
    document.querySelector("#questions")?.scrollIntoView({ behavior: "smooth" });
  } catch (error) {
    status.textContent =
      {
        invalid_page_range: "نطاق الصفحات غير صالح.",
        too_many_pages: "النطاق كبير جداً؛ الحد 1000 صفحة لكل عملية.",
        document_text_missing: "لم يُستخرج نص كافٍ من الصفحات. تأكد من تشغيل نموذج الرؤية OCR.",
        question_count_mismatch: "لم يلتزم النموذج بعدد الأسئلة؛ لم تُضف نتائج ناقصة.",
        invalid_generated_question: "أعاد النموذج سؤالاً ناقص الخيارات أو نموذج الإجابة؛ رُفضت الدفعة بالكامل للحفاظ على الجودة.",
        ollama_model_missing: "لا يوجد نموذج Ollama مثبت.",
      }[error.message] || "تعذر التحليل. تحقق من Ollama والملف ثم حاول مجدداً.";
  } finally {
    button.disabled = false;
  }
};
$("#deduplicateQuestions").onclick = () => {
  const cards = $$("#questions .question-card"),
    seen = new Map(),
    duplicates = [];
  cards.forEach((card, i) => {
    const key = card
      .querySelector(".prompt")
      .value.toLocaleLowerCase("ar")
      .replace(/\s|\p{P}/gu, "");
    if (seen.has(key)) {
      duplicates.push(i + 1);
      card.style.borderColor = "#f59e0b";
    } else seen.set(key, i);
  });
  $("#documentStatus").textContent = duplicates.length ? `أسئلة متكررة محتملة: ${duplicates.join("، ")}. راجعها أو احذفها.` : "لا توجد أسئلة متطابقة نصياً.";
};

const scorePlanner = document.createElement("div");
scorePlanner.className = "bulk-box";
scorePlanner.style.marginTop = "16px";
scorePlanner.innerHTML = `<div class="section-head"><div><b>درجات الأسئلة</b><p class="format-hint">اكتب درجة كل سؤال يدويًا، أو اطلب من الذكاء الاصطناعي توزيعها حسب الصعوبة ونوع السؤال.</p></div><span class="badge" id="scoreTotal">المجموع الحالي: 0 درجة</span></div><div class="form-grid"><label class="field">إجمالي الدرجات المطلوب<input id="scoreTarget" class="input" type="number" min="1" max="10000" step="0.01" value="100"></label><label class="field wide">تعليمات توزيع الدرجات<textarea id="scoreInstructions" rows="2" maxlength="2000" placeholder="مثال: وزّع 100 درجة، وأعطِ الأسئلة التحليلية والمقالية وزنًا أعلى">وزّع الدرجات بعدالة حسب صعوبة السؤال وعمق التفكير والوقت المتوقع للإجابة.</textarea></label></div><div class="actions"><button type="button" class="btn secondary" id="distributeScoresEqual">توزيع متساوٍ</button><button type="button" class="btn" id="distributeScoresAi">✦ توزيع ذكي للدرجات</button></div><label id="scoreReview" class="callout hidden" style="margin-top:12px"><input id="confirmAiScores" type="checkbox"> راجعت الدرجات المقترحة وأؤكد اعتمادها.</label><div id="scoreStatus" class="status-line" role="status"></div>`;
document.querySelector("#bulkStatus")?.closest(".bulk-box")?.after(scorePlanner);
function applyScorePlan(allocations) {
  const inputs = $$("#questions .question-points");
  if (allocations.length !== inputs.length) return false;
  allocations.forEach((item, index) => (inputs[index].value = Number(item.points).toFixed(2).replace(/\.00$/, "")));
  updateQuestionCount();
  return true;
}
function resetScorePlannerState(total = 100) {
  if ($("#scoreTarget")) $("#scoreTarget").value = Math.round(total * 100) / 100;
  if ($("#scoreReview")) $("#scoreReview").classList.add("hidden");
  if ($("#confirmAiScores")) $("#confirmAiScores").checked = false;
  if ($("#scoreStatus")) $("#scoreStatus").textContent = "";
  updateQuestionCount();
}
function equalScorePlan() {
  const count = $$("#questions .question-card").length,
    total = Number($("#scoreTarget").value);
  if (!count || !Number.isFinite(total) || total <= 0) return ($("#scoreStatus").textContent = "أدخل إجمالي درجات صالحًا وأضف سؤالًا واحدًا على الأقل.");
  const cents = Math.round(total * 100),
    base = Math.floor(cents / count),
    remainder = cents - base * count;
  applyScorePlan(
    Array.from({ length: count }, (_, index) => ({
      points: (base + (index < remainder ? 1 : 0)) / 100,
    })),
  );
  $("#scoreReview").classList.add("hidden");
  $("#confirmAiScores").checked = false;
  $("#scoreStatus").textContent = `تم توزيع ${Math.round(total * 100) / 100} درجة بالتساوي. يمكنك تعديل أي سؤال يدويًا.`;
}
$("#distributeScoresEqual").onclick = equalScorePlan;
$("#distributeScoresAi").onclick = async () => {
  const button = $("#distributeScoresAi"),
    status = $("#scoreStatus"),
    questions = questionsValue(),
    instructions = $("#scoreInstructions").value.trim(),
    totalPoints = Number($("#scoreTarget").value);
  if (!questions.length || instructions.length < 3 || !Number.isFinite(totalPoints) || totalPoints < 1) return (status.textContent = "أضف الأسئلة، واكتب تعليمات واضحة وإجمالي درجات صالحًا.");
  button.disabled = true;
  status.textContent = "يحلل الذكاء الاصطناعي نوع كل سؤال وصعوبته ثم يوزع الدرجات…";
  try {
    const { r, p } = await api("/api/studio/distribute-scores", {
      method: "POST",
      body: JSON.stringify({ questions, instructions, totalPoints }),
    });
    if (!r.ok) throw Error(p.error);
    if (!applyScorePlan(p.allocations)) throw Error("allocation_mismatch");
    $("#scoreReview").classList.remove("hidden");
    $("#confirmAiScores").checked = false;
    status.textContent = `تم توزيع ${p.totalPoints} درجة باستخدام ${p.model}. ${p.summary} راجع كل درجة قبل الاعتماد.`;
  } catch (error) {
    status.textContent = error.message === "ollama_unavailable" ? "Ollama غير متصل. استخدم التوزيع المتساوي أو شغّل المنصة محليًا." : error.message === "ollama_model_missing" ? "لا يوجد نموذج Ollama مثبت لتوزيع الدرجات." : "تعذر توزيع الدرجات آليًا؛ لم تُغيّر الدرجات الحالية.";
  } finally {
    button.disabled = false;
  }
};
updateQuestionCount();

function resetQuizBuilder() {
  const f = $("#quizForm");
  f.reset();
  delete f.dataset.quizId;
  f.elements.duration.value = 30;
  f.elements.passing.value = 60;
  f.elements.attempts.value = 1;
  f.elements.completion.value = "تم تسليم إجاباتك بنجاح. شكرًا لمشاركتك.";
  initializeNewQuizSchedule();
  syncQuizSchedule();
  renderRegistrationFields();
  $("#trackTabSwitches").checked = true;
  $("#protectScreens").checked = false;
  $("#showStudentResult").checked = true;
  $("#tabSwitchLimit").value = 3;
  syncTabTracking();
  $("#perQuestionSec").value = 0;
  $("#disableCopy").checked = $("#shuffleQuestions").checked = $("#shuffleOptions").checked = true;
  $("#questions").innerHTML = "";
  quizIndex = 0;
  addQuestion();
  resetScorePlannerState(100);
  $("#bulkQuestions").value = "";
  $("#bulkStatus").textContent = "";
  $("#quizFeedback").classList.add("hidden");
  $("#pageTitle").textContent = "إنشاء الاختبارات";
  document.querySelector(".builder-grid")?.scrollIntoView({ behavior: "smooth", block: "start" });
}
$("#newQuiz").onclick = resetQuizBuilder;

const answerMap = {
  أ: 0,
  ا: 0,
  A: 0,
  ب: 1,
  B: 1,
  ج: 2,
  C: 2,
  د: 3,
  D: 3,
  هـ: 4,
  E: 4,
  و: 5,
  F: 5,
  ز: 6,
  G: 6,
  ح: 7,
  H: 7,
};
function parseBulkQuestions(text) {
  const blocks = text
      .replace(/\r/g, "")
      .split(/\n\s*\n+/)
      .map((x) => x.trim())
      .filter(Boolean),
    result = [];
  for (const block of blocks) {
    const lines = block
        .split("\n")
        .map((x) => x.trim())
        .filter(Boolean),
      answerLine = lines.findIndex((x) => /^(?:الإجابة|الاجابة|answer)\s*[:：]/i.test(x));
    const answer =
      answerLine >= 0
        ? lines
            .splice(answerLine, 1)[0]
            .replace(/^[^:：]+[:：]\s*/, "")
            .trim()
        : "";
    const optionLines = lines.filter((x) => /^[أابجدهـوزحA-H]\s*[).:\-ـ]/i.test(x));
    const promptLines = lines.filter((x) => !optionLines.includes(x));
    const prompt = promptLines
      .join(" ")
      .replace(/^\s*\d+\s*[).:\-ـ]\s*/, "")
      .trim();
    if (!prompt) continue;
    if (optionLines.length >= 2) {
      const options = optionLines.map((x) => x.replace(/^[أابجدهـوزحA-H]\s*[).:\-ـ]\s*/i, "").trim()).filter(Boolean),
        keys = answer.split(/[،,;+\s]+/).filter(Boolean),
        correct = keys.map((key) => answerMap[key] ?? (Number(key) > 0 ? Number(key) - 1 : -1)).filter((i) => i >= 0 && i < options.length);
      result.push({
        type: correct.length > 1 ? "multi" : "single",
        prompt,
        options,
        correct: correct.length ? correct : [0],
      });
    } else if (/^(?:صح|صحيح|خطأ|خطا|true|false)$/i.test(answer)) {
      result.push({
        type: "boolean",
        prompt,
        correct: /^(?:صح|صحيح|true)$/i.test(answer),
      });
    } else {
      result.push({
        type: "text",
        prompt,
        ...(answer
          ? {
              accepted: answer
                .split(/[،,]/)
                .map((x) => x.trim())
                .filter(Boolean),
            }
          : {}),
      });
    }
  }
  return result;
}
function appendImportedQuestions(items) {
  if (!items.length) return false;
  const onlyPrompt = $("#questions .prompt")?.value.trim();
  if ($$("#questions .question-card").length === 1 && (!onlyPrompt || onlyPrompt === "ما العنصر الذي يحدد العدد الذري؟")) $("#questions").innerHTML = "";
  items.forEach(addQuestion);
  updateQuestionCount();
  return true;
}
$("#parseBulk").onclick = () => {
  const items = parseBulkQuestions($("#bulkQuestions").value);
  $("#bulkStatus").textContent = appendImportedQuestions(items) ? `تم تنظيم وإضافة ${items.length} سؤال بنجاح.` : "لم أتعرف على أسئلة. استخدم سطرًا فارغًا بين كل سؤالين وحدد الإجابة.";
};
$("#bulkQuestions").addEventListener("paste", (event) => {
  const html = event.clipboardData?.getData("text/html");
  if (!html) return;
  const doc = new DOMParser().parseFromString(html, "text/html"),
    marked = doc.querySelectorAll('strong,b,mark,[style*="font-weight: bold"],[style*="font-weight: 7"],[style*="background"]');
  if (!marked.length) return;
  event.preventDefault();
  marked.forEach((node) => node.append(" *"));
  const blocks = new Set(["P", "DIV", "LI", "TR", "H1", "H2", "H3", "H4"]),
    walk = (node) => {
      if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || "";
      if (node.nodeName === "BR") return "\n";
      const content = [...node.childNodes].map(walk).join("");
      return blocks.has(node.nodeName) ? content + "\n" : content;
    },
    text = walk(doc.body)
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
    input = event.currentTarget;
  input.setRangeText(text, input.selectionStart, input.selectionEnd, "end");
});
const inferenceControl = document.createElement("label");
inferenceControl.className = "callout";
inferenceControl.style.cssText = "display:flex;gap:9px;align-items:flex-start;margin-top:12px";
inferenceControl.innerHTML = '<input id="allowAiInference" type="checkbox" checked style="margin-top:4px"><span><b>حل الأسئلة غير المحددة بالاستنتاج الذكي</b><br><small class="muted">ستظهر درجة الثقة، ويلزم تأكيد المشرف قبل حفظ أي إجابة مستنتجة.</small></span>';
$("#bulkStatus").before(inferenceControl);
const aiProviderStatus = document.createElement("div");
aiProviderStatus.className = "callout ai-provider-status";
aiProviderStatus.style.marginTop = "12px";
aiProviderStatus.dataset.state = "checking";
aiProviderStatus.innerHTML = "◌ جارٍ التحقق من محرك التنظيم الذكي…";
$("#bulkStatus").before(aiProviderStatus);
setAiAvailability(false);
function setAiAvailability(available) {
  for (const button of [$("#organizeAi"), $("#generateDocumentQuestions"), $("#distributeScoresAi")])
    if (button) {
      button.disabled = !available;
      button.title = available ? "" : "استخدم الأدوات المحلية، أو شغّل المنصة مع Ollama محليًا.";
    }
}
async function checkOllama() {
  try {
    const { r, p } = await api("/api/studio/organize-questions");
    if (!r.ok) throw Error();
    if (p.available) {
      aiProviderStatus.dataset.state = "online";
      aiProviderStatus.innerHTML = `<b>● المحرك الذكي المحلي متصل</b><br><span class="muted">النموذج: ${esc(p.model || "نموذج Ollama متاح")} · المعالجة خاصة ولا تُرسل إلى مزود سحابي</span>`;
      setAiAvailability(true);
      return;
    }
    const cloud = p.deployment === "cloud";
    aiProviderStatus.dataset.state = cloud ? "cloud-offline" : "local-offline";
    aiProviderStatus.innerHTML = cloud ? '<b>◇ التنظيم الذكي المحلي اختياري</b><br><span class="muted">النسخة السحابية لا تستطيع الوصول إلى Ollama على جهازك. استخدم «تنظيم محلي سريع»، أو شغّل المشروع محليًا لتفعيل الذكاء الاصطناعي.</span>' : '<b>◌ Ollama متوقف على هذا الجهاز</b><br><span class="muted">شغّل Ollama وثبّت نموذجًا مدعومًا، ثم افتح قسم الاختبارات مجددًا. التنظيم المحلي السريع متاح الآن.</span>';
    setAiAvailability(false);
  } catch {
    aiProviderStatus.dataset.state = "cloud-offline";
    aiProviderStatus.innerHTML = '<b>◇ تعذر فحص المحرك الذكي</b><br><span class="muted">يمكنك متابعة العمل باستخدام التنظيم المحلي السريع دون تعطيل منشئ الاختبار.</span>';
    setAiAvailability(false);
  }
}
document.querySelector('[data-view="quizzes"]')?.addEventListener("click", checkOllama);
setTimeout(checkOllama, 800);
$("#organizeAi").onclick = async () => {
  const button = $("#organizeAi"),
    status = $("#bulkStatus"),
    text = $("#bulkQuestions").value.trim(),
    allowInference = $("#allowAiInference").checked;
  if (text.length < 10) {
    status.textContent = "ألصق الأسئلة أولًا.";
    return;
  }
  button.disabled = true;
  status.textContent = "Ollama المحلي يحلل العلامات ومفتاح الحلول ويتحقق من جودة الخيارات…";
  try {
    const { r, p } = await api("/api/studio/organize-questions", {
      method: "POST",
      body: JSON.stringify({ text, allowInference }),
    });
    if (!r.ok) {
      const issue = Error(p.error);
      issue.details = p;
      throw issue;
    }
    appendImportedQuestions(p.questions);
    const low = (p.warnings || []).filter((w) => w.code === "low_confidence").length;
    status.textContent = `تمت إضافة ${p.questions.length} سؤال باستخدام ${p.model}. ${p.requiresReview ? `${p.requiresReview} إجابة مستنتجة تحتاج تأكيدك.` : "كل الإجابات مستخرجة من مؤشرات صريحة."}${low ? ` توجد ${low} نتيجة منخفضة الثقة.` : ""}`;
  } catch (error) {
    status.textContent = error.message === "ollama_unavailable" ? "Ollama غير متصل. شغّله على هذا الجهاز ثم حاول مجددًا." : error.message === "ollama_model_missing" ? "Ollama يعمل، لكن لا يوجد نموذج مثبت. ثبّت qwen2.5:7b أو استخدم نموذجًا متاحًا." : error.message === "inference_disabled" ? `الأسئلة ${error.details?.questions?.join("، ")} بلا إجابة صريحة. فعّل الاستنتاج أو أضف مفتاح الحلول.` : error.message === "missing_correct_answers" ? `تعذر تحديد إجابة للأسئلة: ${(error.details?.questions || []).join("، ")}. وضّح الإجابة أو أعد صياغة النص.` : error.message === "ollama_timeout" ? "استغرق النموذج وقتًا طويلًا. جرّب نموذجًا أصغر أو قلّل عدد الأسئلة." : error.message === "invalid_ollama_output" ? "أعاد النموذج بيانات غير مطابقة للمخطط؛ لم تُضف أي أسئلة للحفاظ على سلامة الاختبار." : "تعذر التنظيم المحلي الآن؛ يمكنك استخدام التنظيم المحلي السريع.";
  } finally {
    button.disabled = false;
  }
};

$("#quizForm").onsubmit = async (e) => {
  e.preventDefault();
  const f = e.currentTarget,
    d = new FormData(f),
    button = f.querySelector("[type=submit]"),
    feedback = $("#quizFeedback"),
    registrationFields = registrationFieldsValue(),
    unreviewed = $$(".ai-reviewed:not(:checked)"),
    invalidPoints = $$("#questions .question-points").find((input) => !Number.isFinite(Number(input.value)) || Number(input.value) <= 0 || Number(input.value) > 10000);
  feedback.classList.remove("hidden");
  if (invalidPoints) {
    feedback.textContent = "أدخل درجة صحيحة أكبر من صفر لكل سؤال.";
    invalidPoints.focus();
    return;
  }
  if (!$("#scoreReview").classList.contains("hidden") && !$("#confirmAiScores").checked) {
    feedback.textContent = "راجع الدرجات المقترحة من الذكاء الاصطناعي ثم فعّل تأكيد الاعتماد.";
    $("#scoreReview").scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }
  if (unreviewed.length) {
    feedback.textContent = `راجع وأكد ${unreviewed.length} سؤالاً أو إجابة أنشأها الذكاء الاصطناعي قبل الحفظ.`;
    unreviewed[0].closest(".question-card")?.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }
  if (!registrationFields.some((x) => x.id === "name")) return;
  button.disabled = true;
  try {
    const quizId = f.dataset.quizId,
      endpoint = quizId ? "/api/studio/update-quiz" : "/api/studio/quizzes",
      request = {
        title: d.get("title"),
        description: d.get("description"),
        durationSec: Number(d.get("duration")) * 60,
        passingScore: Number(d.get("passing")),
        maxAttempts: Number(d.get("attempts")),
        startsAt: scheduleDate(d.get("startsAt")),
        endsAt: scheduleDate(d.get("endsAt")),
        password: d.get("password"),
        completionMessage: d.get("completion"),
        published: d.has("published"),
        registrationFields,
        integritySettings: integritySettingsValue(),
        questions: questionsValue(),
      };
    if (quizId) request.quizId = quizId;
    const { r, p } = await api(endpoint, {
      method: "POST",
      body: JSON.stringify(request),
    });
    if (!r.ok) throw Error(p.error);
    delete f.dataset.quizId;
    feedback.textContent = quizId ? "تم تحديث الاختبار بنجاح." : "تم حفظ الاختبار. ستجده في قسم روابط الاختبارات والإحصائيات.";
    await loadQuizzes();
    await loadOverview();
    if (!quizId) go("links");
  } catch (error) {
    feedback.textContent = error.message === "active_attempts" ? "توجد محاولة نشطة؛ انتظر انتهاءها قبل تعديل الأسئلة." : error.message === "insufficient_permissions" ? "صلاحيتك للعرض فقط." : "تعذر الحفظ؛ تأكد من اكتمال بيانات الطالب والأسئلة والإجابات الصحيحة.";
  } finally {
    button.disabled = false;
  }
};

function quizScheduleStatus(quiz) {
  if (!quiz.published) return "غير منشور";
  if (quiz.isActive) return "متاح الآن";
  if (quiz.startsAt && new Date(quiz.startsAt) > new Date()) return "مجدول";
  return "مغلق";
}

loadQuizzes = async function () {
  try {
    const { r, p } = await api("/api/studio/quizzes");
    if (!r.ok) throw Error();
    quizCatalog = p.quizzes;
    renderActiveQuizLinks(quizCatalog);
    $("#quizList").innerHTML = quizCatalog.map((q) => `<article class="card card-pad link-card"><div><div class="actions"><span class="badge ${q.isActive ? "" : "wait"}">${esc(quizScheduleStatus(q))}</span><span class="muted">${q.questionCount} سؤال · ${Math.ceil(q.durationSec / 60)} دقيقة</span></div><h3 style="margin:10px 0 0">${esc(q.title)}</h3><div class="quiz-window muted">${q.startsAt ? `<span>الفتح ${scheduleLabel.format(new Date(q.startsAt))}</span>` : ""}${q.endsAt ? `<span>الإغلاق ${scheduleLabel.format(new Date(q.endsAt))}</span>` : ""}</div><code class="link-code" dir="ltr">${esc(quizLink(q))}</code></div><div class="actions"><button class="btn secondary copyquiz" data-slug="${esc(q.slug)}">نسخ الرابط</button><button class="btn secondary showqr" data-slug="${esc(q.slug)}">QR</button><a class="btn secondary" href="${esc(quizLink(q))}" target="_blank" rel="noopener">معاينة</a>${role === "viewer" ? "" : `<button class="btn secondary editquiz" data-id="${esc(q.quizId)}">تعديل</button><button class="btn secondary togglequiz" data-id="${esc(q.quizId)}" data-published="${!q.published}">${q.published ? "إيقاف" : "نشر"}</button>`}${["manager", "superadmin"].includes(role) ? `<button class="btn secondary responses" data-id="${esc(q.quizId)}">النتائج</button>` : ""}</div><div id="qr-${esc(q.quizId)}" class="quiz-qr hidden" style="grid-column:1/-1"></div><div id="review-${esc(q.quizId)}" style="grid-column:1/-1"></div></article>`).join("") || '<div class="card empty">لا توجد اختبارات بعد. اختر أحد القوالب وابدأ أول اختبار.</div>';
    $$(".copyquiz").forEach(
      (x) =>
        (x.onclick = async () => {
          await navigator.clipboard.writeText(quizLink(x.dataset.slug));
          x.textContent = "تم النسخ ✓";
        }),
    );
    $$(".editquiz").forEach((x) => (x.onclick = () => editQuiz(x.dataset.id)));
    $$(".togglequiz").forEach((x) => (x.onclick = () => toggleQuiz(x.dataset.id, x.dataset.published === "true")));
    $$(".responses").forEach((x) => (x.onclick = () => loadResponses(x.dataset.id)));
    $$(".showqr").forEach((x) => (x.onclick = () => loadQr(x.dataset.slug, x.closest("article"))));
  } catch {
    renderActiveQuizLinks(null);
    $("#quizList").innerHTML = '<div class="card empty">تعذر تحميل الاختبارات.</div>';
  }
};

editQuiz = function (id) {
  const q = quizCatalog.find((x) => x.quizId === id);
  if (!q) return;
  go("quizzes");
  const f = $("#quizForm");
  for (const [k, v] of Object.entries({
    title: q.title,
    description: q.description || "",
    duration: Math.ceil(q.durationSec / 60),
    passing: q.passingScore,
    attempts: q.maxAttempts,
    completion: q.completionMessage || "",
  }))
    f.elements.namedItem(k).value = v;
  f.elements.namedItem("published").checked = q.published;
  for (const key of ["startsAt", "endsAt"]) f.elements.namedItem(key).value = q[key] ? localDateTimeValue(new Date(q[key])) : "";
  f.elements.namedItem("startsAt").min = "";
  syncQuizSchedule();
  const integrity = {
    tabSwitchLimit: 0,
    disableCopy: true,
    shuffleQuestions: true,
    shuffleOptions: true,
    perQuestionSec: 0,
    ...q.integritySettings,
  };
  $("#trackTabSwitches").checked = integrity.trackTabSwitches !== false;
  $("#protectScreens").checked = integrity.protectScreens === true;
  $("#showStudentResult").checked = integrity.showStudentResult !== false;
  $("#tabSwitchLimit").value = integrity.tabSwitchLimit;
  syncTabTracking();
  $("#perQuestionSec").value = integrity.perQuestionSec;
  $("#disableCopy").checked = integrity.disableCopy;
  $("#shuffleQuestions").checked = integrity.shuffleQuestions;
  $("#shuffleOptions").checked = integrity.shuffleOptions;
  f.dataset.quizId = q.quizId;
  renderRegistrationFields(q.registrationFields || defaultRegistrationFields());
  $("#questions").innerHTML = "";
  quizIndex = 0;
  q.questions.forEach(addQuestion);
  resetScorePlannerState(q.questions.reduce((sum, item) => sum + (Number(item.points) || 1), 0));
  $("#quizFeedback").classList.add("hidden");
  $("#pageTitle").textContent = "تعديل الاختبار";
  document.querySelector(".builder-grid")?.scrollIntoView({ behavior: "smooth", block: "start" });
};

loadResponses = async function (quizId) {
  const root = $("#review-" + quizId);
  root.innerHTML = '<div class="skeleton" style="margin-top:14px"></div>';
  try {
    const { r, p } = await api("/api/studio/responses?quizId=" + encodeURIComponent(quizId));
    if (!r.ok) throw Error();
    root.innerHTML =
      p.responses
        .map((x) => {
          const meta = (x.registrationFields || [])
            .filter((f) => f.id !== "name" && x.participantData?.[f.id] !== undefined)
            .map((f) => `<span><b>${esc(f.label)}:</b> ${f.type === "checkbox" ? (x.participantData[f.id] ? "نعم" : "لا") : esc(x.participantData[f.id])}</span>`)
            .join(" · ");
          return `<article class="question-card"><b>${esc(x.name)}</b> <span class="badge ${x.reviewStatus === "needs_review" ? "wait" : ""}">${x.reviewStatus === "needs_review" ? "بانتظار التصحيح" : x.reviewStatus === "graded" ? "تم التصحيح" : "مصحح آليًا"}</span><p class="muted">${meta || "لا توجد بيانات إضافية"}<br>${new Date(x.completedAt).toLocaleString("ar-SA")} · ${Math.floor(x.durationSec / 60)}:${String(x.durationSec % 60).padStart(2, "0")}</p><div>${x.questions.map((q, i) => `<p><b>${esc(q.prompt)}</b><br><span>إجابة الطالب: ${esc(Array.isArray(x.answers[i]) ? x.answers[i].map((a) => q.options?.[a] || a).join("، ") : q.type === "boolean" ? (x.answers[i] ? "صح" : "خطأ") : x.answers[i])}</span></p>`).join("")}</div><label class="field">الدرجة من 100<input class="input grade-value" type="number" min="0" max="100" step="0.01" value="${x.score ?? ""}"></label><button class="btn save-grade" data-id="${esc(x.id)}">حفظ التصحيح</button></article>`;
        })
        .join("") || '<div class="empty">لا توجد إجابات لهذا الاختبار.</div>';
    root.querySelectorAll(".save-grade").forEach(
      (button) =>
        (button.onclick = async () => {
          const score = button.parentElement.querySelector(".grade-value").value,
            { r } = await api("/api/studio/responses", {
              method: "POST",
              body: JSON.stringify({ responseId: button.dataset.id, score }),
            });
          if (!r.ok) return alert("تعذر حفظ الدرجة.");
          button.textContent = "تم الحفظ ✓";
          button.disabled = true;
        }),
    );
  } catch {
    root.innerHTML = '<div class="empty">تعذر تحميل النتائج.</div>';
  }
};

initializeNewQuizSchedule();
for (const field of ["startsAt", "endsAt"]) {
  $("#quizForm").elements.namedItem(field).addEventListener("input", syncQuizSchedule);
}
renderRegistrationFields();
updateQuestionCount();

const liveResultStops = new Map();
const downloadBlob = (name, type, content) => {
  const url = URL.createObjectURL(new Blob([content], { type })),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
const responseTotal = (x) => Math.round((x.questions || []).reduce((sum, q) => sum + (Number(q.points) > 0 ? Number(q.points) : 1), 0) * 100) / 100;
const responsePoints = (x) => (x.score === null || x.score === undefined ? null : Math.round(Number(x.score) * responseTotal(x)) / 100);
const percentFromPoints = (points, total) => Math.round((Number(points) / Number(total)) * 10000) / 100;
const displayGrade = (x) => (responsePoints(x) === null ? "—" : `${responsePoints(x)} / ${responseTotal(x)}`);
function exportRows(responses) {
  return responses.map((x) => ({
    الطالب: x.name,
    البريد: x.participantData?.email || "",
    الدرجة: responsePoints(x) ?? "",
    من: responseTotal(x),
    النسبة: x.score === null || x.score === undefined ? "" : `${x.score}%`,
    الحالة: x.reviewStatus,
    وقت_التسليم: new Date(x.completedAt).toLocaleString("ar-SA"),
    مدة_الحل: x.durationSec,
    مخالفات: x.integritySummary?.violationCount || 0,
    رمز_التحقق: x.verificationCode || "",
  }));
}
function exportCsv(responses) {
  const rows = exportRows(responses),
    headers = Object.keys(rows[0] || { الطالب: "" }),
    csv = "\ufeff" + [headers, ...rows.map((row) => headers.map((key) => row[key]))].map((row) => row.map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(",")).join("\n");
  downloadBlob("نتائج-الاختبار.csv", "text/csv;charset=utf-8", csv);
}
function exportExcel(responses) {
  const rows = exportRows(responses),
    headers = Object.keys(rows[0] || { الطالب: "" }),
    xml = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="النتائج"><Table>${[headers, ...rows.map((row) => headers.map((key) => row[key]))].map((row) => `<Row>${row.map((value) => `<Cell><Data ss:Type="String">${esc(value)}</Data></Cell>`).join("")}</Row>`).join("")}</Table></Worksheet></Workbook>`;
  downloadBlob("نتائج-الاختبار.xls", "application/vnd.ms-excel", xml);
}
async function printVerifiedReport(response) {
  let svg = "";
  try {
    const { r, p } = await api("/api/studio/qr?code=" + encodeURIComponent(response.verificationCode));
    if (r.ok) svg = p.svg;
  } catch {}
  const feedback = response.aiFeedback || {},
    win = open("", "_blank");
  if (!win) return;
  win.document.write(`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>تقرير ${esc(response.name)}</title><style>@page{size:A4;margin:16mm}body{font-family:Tahoma,Arial;color:#172033}header{display:flex;justify-content:space-between;border-bottom:4px solid #087664;padding-bottom:18px}.score{font-size:42px;color:#087664}.grid{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin:24px 0}.box{border:1px solid #d8dee9;border-radius:14px;padding:16px}li{margin:8px 0}.qr svg{width:120px;height:120px}</style><body><header><div><h1>تقرير نتيجة موثّق</h1><p>${esc(response.quizTitle)}</p></div><div class="qr">${svg}</div></header><h2>${esc(response.name)}</h2><div class="score">${esc(displayGrade(response))}</div><p>النسبة: ${esc(response.score)}% · تاريخ الإصدار: ${new Date(response.issuedAt || Date.now()).toLocaleString("ar-SA")} · مخالفات النزاهة: ${response.integritySummary?.violationCount || 0}</p><div class="grid"><section class="box"><h3>نقاط القوة</h3><ul>${(feedback.strengths || ["أتم الطالب التقييم وحُفظت نتيجته."]).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></section><section class="box"><h3>مفاهيم تحتاج مراجعة</h3><ul>${(feedback.learningGaps || ["راجع شرح الأسئلة التي لم تُجب عنها بصورة صحيحة."]).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></section></div><section class="box"><h3>ملخص التصحيح</h3><p>${esc(feedback.studentSummary || "احتُسبت الدرجة وفق مفتاح الإجابة المعتمد.")}</p></section><p>رمز التحقق: <b dir="ltr">${esc(response.verificationCode || "غير صادر")}</b></p></body></html>`);
  const reportStyle = win.document.querySelector("style");
  if (reportStyle) reportStyle.textContent = reportStyle.textContent.replaceAll("#087664", "#167e6c");
  const reportHeading = win.document.querySelector("header");
  if (reportHeading) reportHeading.insertAdjacentHTML("afterbegin", '<img src="/images/ikhtibarati-logo.png" alt="شعار اختباراتي" style="width:72px;height:72px;object-fit:contain;margin-left:16px">');
  win.document.close();
  setTimeout(() => win.print(), 500);
}
function renderResponseWorkspace(root, responses, quizId) {
  root._responses = responses;
  root.innerHTML = `<div class="actions" style="margin:14px 0"><span class="badge" id="live-${quizId}">● نتائج لحظية</span><button class="btn secondary export-csv">تصدير CSV</button><button class="btn secondary export-excel">تصدير Excel</button><span class="muted">${responses.length} مشاركة</span></div>${
    responses
      .map((x) => {
        const meta = (x.registrationFields || [])
            .filter((f) => f.id !== "name" && x.participantData?.[f.id] !== undefined)
            .map((f) => `<span><b>${esc(f.label)}:</b> ${f.type === "checkbox" ? (x.participantData[f.id] ? "نعم" : "لا") : esc(x.participantData[f.id])}</span>`)
            .join(" · "),
          feedback = x.aiFeedback || {};
        return `<article class="question-card" data-response="${esc(x.id)}"><div class="actions" style="justify-content:space-between"><div><b>${esc(x.name)}</b> <span class="badge">${x.reviewStatus === "graded" ? "درجة معدّلة يدويًا" : "مصحح تلقائيًا"}</span></div><b>${displayGrade(x)}</b></div><p class="muted">${meta || "لا توجد بيانات إضافية"}<br>${new Date(x.completedAt).toLocaleString("ar-SA")} · ${Math.floor(x.durationSec / 60)}:${String(x.durationSec % 60).padStart(2, "0")} · مخالفات النزاهة: ${x.integritySummary?.violationCount || 0}</p><details><summary>الإجابات والتفاصيل</summary>${x.questions.map((q, i) => `<p><b>${esc(q.prompt)}</b><br>إجابة الطالب: ${esc(Array.isArray(x.answers[i]) ? x.answers[i].map((a) => q.options?.[a] || a).join("، ") : q.type === "boolean" ? (x.answers[i] ? "صح" : "خطأ") : x.answers[i])}${feedback.details?.[i] ? `<br><small>${esc(feedback.details[i].feedback)}</small>` : ""}</p>`).join("")}</details>${feedback.studentSummary ? `<div class="callout"><b>تحليل فجوات التعلم</b><p>${esc(feedback.studentSummary)}</p><small>نقاط القوة: ${(feedback.strengths || []).map(esc).join("، ") || "—"}<br>تحتاج مراجعة: ${(feedback.learningGaps || []).map(esc).join("، ") || "—"}</small></div>` : ""}<div class="actions"><label>الدرجة من ${responseTotal(x)} <input class="input grade-value" style="width:100px" type="number" min="0" max="${responseTotal(x)}" step="0.01" value="${responsePoints(x) ?? ""}"></label><button class="btn secondary save-grade" data-id="${esc(x.id)}">تعديل الدرجة</button>${x.issuedAt ? `<button class="btn secondary print-report" data-id="${esc(x.id)}">تقرير PDF موثّق</button>` : ""}${x.verificationCode ? `<a class="btn secondary" href="/verify/${esc(x.verificationCode)}" target="_blank">تحقق عام</a>` : ""}<button class="btn danger delete-response" type="button" data-id="${esc(x.id)}" data-name="${esc(x.name)}">حذف المختبر</button></div></article>`;
      })
      .join("") || '<div class="empty">لا توجد إجابات لهذا الاختبار.</div>'
  }`;
  root.querySelector(".export-csv").onclick = () => exportCsv(responses);
  root.querySelector(".export-excel").onclick = () => exportExcel(responses);
  root.querySelectorAll(".save-grade").forEach(
    (button) =>
      (button.onclick = async () => {
        const response = responses.find((x) => x.id === button.dataset.id),
          points = button.closest("article").querySelector(".grade-value").value,
          score = percentFromPoints(points, responseTotal(response)),
          { r } = await api("/api/studio/responses", {
            method: "POST",
            body: JSON.stringify({ responseId: button.dataset.id, score }),
          });
        if (!r.ok) return alert("تعذر حفظ الدرجة.");
        await refreshResponses(quizId, root);
      }),
  );
  root.querySelectorAll(".print-report").forEach((button) => (button.onclick = () => printVerifiedReport(responses.find((x) => x.id === button.dataset.id))));
  root.querySelectorAll(".delete-response").forEach(
    (button) =>
      (button.onclick = async () => {
        if (!confirm(`حذف سجل ${button.dataset.name || "هذا المختبر"}؟\n\nسيتم حذف المحاولة والدرجة نهائيًا، وسيتمكن المختبر من الدخول مجددًا.`)) return;
        button.disabled = true;
        button.textContent = "جارٍ الحذف…";
        const { r } = await api("/api/studio/delete-participant", {
          method: "POST",
          body: JSON.stringify({ quizId, recordId: button.dataset.id, recordType: "response" }),
        });
        if (!r.ok) {
          button.disabled = false;
          button.textContent = "حذف المختبر";
          return alert("تعذر حذف سجل المختبر. حاول مجددًا.");
        }
        await refreshResponses(quizId, root);
        void loadOverview();
      }),
  );
}
async function refreshResponses(quizId, root) {
  const { r, p } = await api("/api/studio/responses?quizId=" + encodeURIComponent(quizId));
  if (!r.ok) throw Error();
  renderResponseWorkspace(root, p.responses, quizId);
}
loadResponses = async function (quizId) {
  const root = $("#review-" + quizId);
  root.innerHTML = '<div class="skeleton" style="margin-top:14px"></div>';
  liveResultStops.get(quizId)?.();
  liveResultStops.delete(quizId);
  try {
    await refreshResponses(quizId, root);
    await realtimeBundleReady;
    if (window.StudioRealtime) {
      try {
        const stop = await window.StudioRealtime.subscribe(
          quizId,
          () => refreshResponses(quizId, root),
          (status) => {
            const badge = $("#live-" + quizId);
            if (badge) badge.textContent = status === "live" ? "● مباشر الآن" : status === "error" ? "○ تعذر الاتصال اللحظي" : "◌ جارٍ الاتصال";
          },
        );
        liveResultStops.set(quizId, stop);
        return;
      } catch {}
    }
    const poll = setInterval(() => refreshResponses(quizId, root).catch(() => {}), 5000);
    liveResultStops.set(quizId, () => clearInterval(poll));
    const badge = $("#live-" + quizId);
    if (badge) badge.textContent = "↻ تحديث احتياطي كل 5 ثوانٍ";
  } catch {
    root.innerHTML = '<div class="empty">تعذر تحميل النتائج.</div>';
  }
};
