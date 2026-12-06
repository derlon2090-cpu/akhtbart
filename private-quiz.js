const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
const slug =
  new URLSearchParams(location.search).get("slug") ||
  location.pathname.match(/^\/(?:quiz|exam)\/([^/]+)/)?.[1] ||
  "";
let quiz = null,
  questions = [],
  answers = [],
  index = 0,
  startedAt = 0,
  deadlineAt = 0,
  serverTimeOffset = 0,
  participantName = "",
  submitting = false,
  timer = null,
  violations = 0,
  questionDeadline = 0,
  lastTimedIndex = -1,
  locked = false,
  lastBlurAt = 0,
  captureMaskTimer = null;
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const mmss = (n) =>
  `${Math.floor(n / 60)
    .toString()
    .padStart(2, "0")}:${Math.floor(n % 60)
    .toString()
    .padStart(2, "0")}`;
const steps = (active) =>
  `<div class="steps"><span class="step ${active > 1 ? "done" : active === 1 ? "active" : ""}"><i>${active > 1 ? "✓" : "1"}</i><span>بيانات المشارك</span></span><b class="step-line"></b><span class="step ${active > 2 ? "done" : active === 2 ? "active" : ""}"><i>${active > 2 ? "✓" : "2"}</i><span>بدء الأسئلة</span></span><b class="step-line"></b><span class="step ${active === 3 ? "active" : ""}"><i>3</i><span>تسليم الإجابات</span></span></div>`;
function syncQuizChrome() {
  if (!quiz) return;
  $("#heroQuizTitle").textContent = quiz.title;
  $("#heroQuizDescription").textContent =
    quiz.description || "أجب عن الأسئلة بهدوء قبل انتهاء الوقت المحدد.";
  $("#quizDuration").textContent = `${Math.ceil(quiz.durationSec / 60)} دقيقة`;
  $("#quizAvailability").textContent = quiz.endsAt
    ? `متاح حتى ${new Intl.DateTimeFormat("ar-SA-u-ca-gregory", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Riyadh" }).format(new Date(quiz.endsAt))}`
    : "متاح الآن";
  document.title = `${quiz.title} | منصة الاختبارات`;
}
async function api(body) {
  const r = await fetch("/api/public/quiz", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { r, p: await r.json() };
}
function stateKey() {
  return `private-quiz:${slug}`;
}
function saveState() {
  try {
    localStorage.setItem(
      stateKey(),
      JSON.stringify({ startedAt, answers, index, questionDeadline }),
    );
  } catch {}
}
function clearState() {
  try {
    localStorage.removeItem(stateKey());
  } catch {}
}
async function load() {
  if (!/^[\p{L}\p{N}_-]{8,80}$/u.test(slug))
    return showError("رابط الاختبار غير صالح.");
  try {
    const r = await fetch("/api/public/quiz?slug=" + encodeURIComponent(slug), {
        cache: "no-store",
        credentials: "same-origin",
      }),
      p = await r.json();
    if (!r.ok) throw Error();
    if (p.unavailable) {
      if (p.title) $("#heroQuizTitle").textContent = p.title;
      return showError(
        p.reason === "not_started"
          ? "لم يبدأ وقت الاختبار بعد."
          : "انتهى وقت استقبال الإجابات.",
      );
    }
    quiz = p.quiz;
    syncQuizChrome();
    if (p.receipt) return showSubmissionReceipt(p.receipt);
    applyIntegrityPolicy();
    if (p.resume) {
      questions = p.resume.questions;
      setAttemptTiming(p.resume);
      participantName = p.resume.name;
      violations = p.resume.violationCount || 0;
      locked = p.resume.locked;
      answers = Array(questions.length).fill(null);
      index = Math.max(
        0,
        Math.min(questions.length - 1, Number(p.resume.currentQuestion) || 0),
      );
      if (quiz.integritySettings?.perQuestionSec) {
        lastTimedIndex = index;
        questionDeadline =
          Number(p.resume.lastActivityAt || Date.now()) +
          quiz.integritySettings.perQuestionSec * 1000;
      }
      try {
        const saved = JSON.parse(localStorage.getItem(stateKey()) || "null");
        if (
          saved &&
          (saved.startedAt === undefined || saved.startedAt === startedAt) &&
          Array.isArray(saved.answers) &&
          saved.answers.length === questions.length
        ) {
          answers = saved.answers;
          index = Math.max(
            index,
            Math.min(questions.length - 1, Number(saved.index) || 0),
          );
          if (Number(saved.questionDeadline) > 0)
            questionDeadline = Math.min(
              questionDeadline || Infinity,
              Number(saved.questionDeadline),
            );
        }
      } catch {}
      if (locked) return showLocked();
      $("#timerbox").classList.remove("hidden");
      render();
      tick();
      timer = setInterval(tick, 1000);
      return;
    }
    showGate();
  } catch {
    showError("تعذر تحميل الاختبار. تحقق من اتصال الإنترنت ثم أعد المحاولة من نفس المتصفح.");
    $("#content .panel").insertAdjacentHTML("beforeend", '<button class="btn" id="retryLoad" type="button">إعادة المحاولة</button>');
    $("#retryLoad").onclick = load;
  }
}
function registrationControl(field) {
  const id = `participant_${field.id}`,
    required = field.required ? "required" : "";
  if (field.type === "checkbox")
    return `<label class="participant-check"><input id="${esc(id)}" data-participant="${esc(field.id)}" type="checkbox" ${required}><span>${esc(field.label)}${field.required ? " *" : ""}</span></label>`;
  if (field.type === "select")
    return `<div class="field"><label for="${esc(id)}">${esc(field.label)}${field.required ? " *" : ""}</label><select id="${esc(id)}" data-participant="${esc(field.id)}" ${required}><option value="">اختر…</option>${(field.options || []).map((x) => `<option>${esc(x)}</option>`).join("")}</select></div>`;
  if (field.type === "arabic_name") {
    return `<div class="field"><label for="${id}">${esc(field.label)} *</label><input id="${id}" data-participant="${esc(field.id)}" type="text" lang="ar" dir="rtl" maxlength="100" autocomplete="name" aria-describedby="${id}_hint" required><small class="field-hint" id="${id}_hint">اكتب ثلاثة أجزاء من اسمك بالحروف العربية فقط.</small></div>`;
  }
  const schoolEmail = field.type === "school_email",
    email = schoolEmail || field.type === "email",
    hint = schoolEmail ? `<small class="field-hint" id="${id}_hint">يجب أن ينتهي البريد بـ <bdi>@jzb.moe.gov.sa</bdi></small>` : "",
    emailAttrs = email ? 'dir="ltr" autocapitalize="none" spellcheck="false"' : "",
    schoolAttrs = schoolEmail ? `pattern=".+@[jJ][zZ][bB]\\.[mM][oO][eE]\\.[gG][oO][vV]\\.[sS][aA]" aria-describedby="${id}_hint"` : "";
  return `<div class="field"><label for="${esc(id)}">${esc(field.label)}${field.required ? " *" : ""}</label><input id="${esc(id)}" data-participant="${esc(field.id)}" type="${email ? "email" : field.type === "number" ? "number" : "text"}" maxlength="300" ${required} ${emailAttrs} ${schoolAttrs} autocomplete="${field.id === "name" ? "name" : email ? "email" : "off"}" placeholder="${schoolEmail ? "student@jzb.moe.gov.sa" : `اكتب ${esc(field.label)}`}">${hint}</div>`;
}
function showGate(error = "", values = {}) {
  $("#content").innerHTML =
    `<div class="panel">${steps(1)}<div class="gate-heading"><div class="eyebrow">خطوة واحدة قبل البدء</div><h2>جاهز لبدء الاختبار؟</h2><p class="desc">أدخل بياناتك الصحيحة، ثم ابدأ الأسئلة.</p></div><div class="exam-summary"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 8v4m0 4h.01"/></svg><span>مدة الاختبار ${Math.ceil(quiz.durationSec / 60)} دقيقة. ستُرفق بياناتك بنتيجتك لدى المشرف، وتبقى جلستك محمية.</span></div><form id="startForm">${(quiz.registrationFields || [{ id: "name", label: "اسم المشارك", type: "text", required: true }]).map(registrationControl).join("")}${quiz.requiresPassword ? '<div class="field"><label for="quizPassword">كلمة مرور الاختبار</label><input id="quizPassword" type="password" required autocomplete="current-password" placeholder="أدخل كلمة المرور"></div>' : ""}<button class="btn full" id="startBtn">تأكيد البيانات وبدء الاختبار</button><div class="error" role="status">${esc(error)}</div></form></div>`;
  for (const input of $$("[data-participant]")) {
    const value = values[input.dataset.participant];
    if (input.type === "checkbox") input.checked = value === true;
    else if (value !== undefined) input.value = value;
  }
  $("#startForm").onsubmit = start;
  const nameInput = $("#participant_name");
  nameInput?.addEventListener("input", () => nameInput.setCustomValidity(""));
}
async function start(e) {
  e.preventDefault();
  const button = $("#startBtn"),
    participantData = {};
  $$("[data-participant]").forEach(
    (input) =>
      (participantData[input.dataset.participant] =
        input.type === "checkbox" ? input.checked : input.value),
  );
  const nameInput = $("#participant_name");
  const arabicNameRequired = quiz.registrationFields?.some(field => field.id === "name" && field.type === "arabic_name");
  if (nameInput && arabicNameRequired) {
    const normalized = nameInput.value.normalize("NFKC").trim().replace(/\s+/g, " ");
    if (!/^(?:[\u0621-\u063A\u0641-\u064A][\u064B-\u0652\u0670]*)+(?: (?:[\u0621-\u063A\u0641-\u064A][\u064B-\u0652\u0670]*)+){2}$/u.test(normalized)) {
      nameInput.setCustomValidity("اكتب اسمك الثلاثي بالحروف العربية فقط، مثل محمد أحمد القحطاني.");
      nameInput.reportValidity();
      return;
    }
    participantData.name = normalized;
  } else if (nameInput && quiz.registrationFields?.some(field => field.type === "school_email" && field.required)) {
    const parts = nameInput.value.normalize("NFKC").trim().split(/\s+/u);
    if (parts.length < 3 || parts.some(part => !/^[\p{L}\p{M}]+(?:[-’'][\p{L}\p{M}]+)*$/u.test(part))) {
      nameInput.setCustomValidity("اكتب اسمك الثلاثي بالحروف.");
      nameInput.reportValidity();
      return;
    }
  }
  button.disabled = true;
  button.textContent = "جارٍ التحقق من البيانات…";
  try {
    const { r, p } = await api({
      action: "start",
      slug,
      participantData,
      password: $("#quizPassword")?.value || "",
    });
    if (!r.ok) throw Error(p.error);
    questions = p.questions;
    answers = Array(questions.length).fill(null);
    index = 0;
    setAttemptTiming(p);
    participantName = p.name || participantData.name;
    quiz = { ...quiz, ...p };
    applyIntegrityPolicy();
    saveState();
    $("#timerbox").classList.remove("hidden");
    render();
    void integrity("heartbeat");
    tick();
    timer = setInterval(tick, 1000);
  } catch (error) {
    showGate(
      error.message === "attempt_limit_reached"
        ? (quiz.registrationFields?.some(field => field.type === "school_email" && field.required)
          ? "سبق بدء محاولة بهذا البريد المدرسي. لاستكمالها افتح الرابط من متصفح المحاولة الأولى."
          : "وصلت إلى الحد الأقصى للمحاولات لهذا المتصفح.")
        : error.message === "quiz_password_required"
          ? "كلمة المرور غير صحيحة."
          : error.message === "invalid_participant"
            ? "راجع بيانات التسجيل وتأكد من صيغة البريد المطلوبة."
            : "تعذر بدء الاختبار. تحقق من الاتصال وحاول مجددًا.",
      participantData,
    );
  } finally {
    if ($("#startBtn")) $("#startBtn").disabled = false;
  }
}
function setAttemptTiming(attempt) {
  startedAt = Number(attempt.startedAt) || Date.now();
  deadlineAt = Number(attempt.deadlineAt) || startedAt + quiz.durationSec * 1000;
  serverTimeOffset = Number(attempt.serverNow) ? Number(attempt.serverNow) - Date.now() : 0;
}

function render() {
  if (locked) return showLocked();
  applyIntegrityPolicy();
  if (index >= questions.length) return submit();
  const q = questions[index],
    per = Number(quiz.integritySettings?.perQuestionSec) || 0;
  if (per && lastTimedIndex !== index) {
    lastTimedIndex = index;
    questionDeadline = Date.now() + per * 1000;
  }
  const mark = quiz.integritySettings?.protectScreens ? esc(participantName) : "";
  $("#content").innerHTML =
    `<div class="progress-card"><div class="progress-wrap"><span><b>السؤال ${index + 1}</b> من ${questions.length}</span>${per ? `<span>وقت السؤال <b id="questionTimer">${mmss(per)}</b></span>` : ""}${quiz.integritySettings?.trackTabSwitches === false ? "" : `<span>مؤشرات النزاهة ${violations}</span>`}</div><div class="progress"><i style="width:${((index + 1) / questions.length) * 100}%"></i></div></div><div class="panel protected-question">${questionWatermark()}${quiz.integritySettings?.protectScreens ? '<div class="question-privacy" aria-hidden="true">تظهر الأسئلة عند العودة إلى نافذة الاختبار.</div>' : ""}${steps(2)}<div class="qnum">${q.type === "text" ? "إجابة قصيرة" : q.type === "multi" ? "اختر كل الإجابات الصحيحة" : q.type === "boolean" ? "صح أو خطأ" : "اختر إجابة واحدة"}</div><h1 class="question">${esc(q.prompt)}${mark ? `<span class="question-author-mark" aria-hidden="true">${mark}</span>` : ""}</h1><div class="answers">${
      q.type === "text"
        ? `<textarea id="textAnswer" class="answer-text" rows="4" placeholder="اكتب إجابتك هنا…">${esc(answers[index] || "")}</textarea>`
        : (q.type === "boolean" ? ["صح", "خطأ"] : q.options)
            .map((x, i) => {
              const v = q.type === "boolean" ? i === 0 : i,
                selected =
                  q.type === "multi"
                    ? (answers[index] || []).includes(i)
                    : answers[index] === v;
              return `<button class="answer ${selected ? "selected" : ""}" data-index="${i}"><span class="letter">${"أبجدهوزح"[i] || i + 1}</span><span>${esc(x)}</span>${mark ? `<span class="choice-author-mark" aria-hidden="true">${mark}</span>` : ""}</button>`;
            })
            .join("")
    }</div><div class="actions"><button class="btn secondary" id="prev" ${index === 0 || per ? "disabled" : ""}>السابق</button><button class="btn" id="next">${index === questions.length - 1 ? "تسليم الإجابات" : "التالي"}</button></div><div class="error" id="error"></div></div>`;
  if (q.type === "text")
    $("#textAnswer").oninput = (e) => {
      answers[index] = e.target.value;
      saveState();
    };
  $$(".answer").forEach(
    (b) =>
      (b.onclick = () => {
        const i = Number(b.dataset.index);
        if (q.type === "multi") {
          const a = answers[index] || [];
          answers[index] = a.includes(i) ? a.filter((x) => x !== i) : [...a, i];
        } else answers[index] = q.type === "boolean" ? i === 0 : i;
        saveState();
        render();
      }),
  );
  $("#prev").onclick = () => {
    index--;
    lastTimedIndex = -1;
    saveState();
    render();
  };
  $("#next").onclick = () => {
    const a = answers[index];
    if (
      a === null ||
      a === undefined ||
      (Array.isArray(a) && !a.length) ||
      (typeof a === "string" && !a.trim())
    ) {
      $("#error").textContent = "أجب عن السؤال للمتابعة.";
      return;
    }
    if (index < questions.length - 1) {
      index++;
      lastTimedIndex = -1;
      saveState();
      render();
      void integrity("heartbeat");
    } else submit();
  };
}
function tick() {
  const left = Math.max(
    0,
    Math.ceil((deadlineAt - Date.now() - serverTimeOffset) / 1000),
  );
  $("#timer").textContent = mmss(left);
  if (submitting) return;
  $("#timerbox").classList.toggle("urgent", left < 60);
  const per = Number(quiz.integritySettings?.perQuestionSec) || 0;
  if (per && questionDeadline) {
    const qleft = Math.max(
      0,
      Math.ceil((questionDeadline - Date.now()) / 1000),
    );
    if ($("#questionTimer")) $("#questionTimer").textContent = mmss(qleft);
    if (qleft === 0) {
      questionDeadline = 0;
      void integrity("question_timeout");
      if (index < questions.length - 1) {
        index++;
        lastTimedIndex = -1;
        saveState();
        render();
      } else void submit();
    }
  }
  if (left === 0) {
    clearInterval(timer);
    void submit();
  }
}
function showSubmissionReceipt(receipt) {
  clearState();
  $("#content").innerHTML = `<div class="panel success" role="status"><div class="success-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m5 12 4 4L19 6"/></svg></div><h1>تم الحل</h1><dl class="submission-receipt"><div><dt>اسم الطالب</dt><dd>${esc(receipt.participantName || participantName)}</dd></div><div><dt>زمن الحل</dt><dd><bdi>${mmss(receipt.durationSec)}</bdi></dd></div></dl></div>`;
}
async function submit() {
  if (!questions.length || submitting) return;
  submitting = true;
  $$("#content button").forEach((b) => (b.disabled = true));
  try {
    const { r, p } = await api({ action: "submit", slug, answers });
    if (!r.ok) throw Error(p.error);
    if (timer) clearInterval(timer);
    clearState();
    questions = [];
    applyIntegrityPolicy();
    $("#timerbox").classList.add("hidden");
    if (p.completed || quiz.integritySettings?.showStudentResult === false) return showSubmissionReceipt(p);
    $("#content").innerHTML =
      `<div class="panel success">${steps(3)}<div class="success-mark"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m5 12 4 4L19 6"/></svg></div><div class="eyebrow">تم استلام المشاركة بنجاح</div><div class="score">${p.needsReview ? "قيد المراجعة" : esc(p.earnedPoints)}${p.needsReview ? "" : `<span style="font-size:20px;color:var(--muted)"> / ${esc(p.totalPoints)}</span>`}</div><h1>${p.needsReview ? "تم استلام الإجابات" : p.passed ? "أحسنت، اجتزت الاختبار" : "تم حفظ إجاباتك"}</h1><p class="desc">${esc(quiz.completionMessage || p.message)} · زمن الحل ${mmss(p.durationSec)}${p.needsReview ? " · الدرجة قيد المراجعة" : ` · النسبة ${esc(p.score)}%`}</p></div>`;
  } catch (error) {
    if (["attempt_expired_or_submitted", "quiz_session_expired"].includes(error.message)) {
      showError("انتهت الجلسة أو سبق تسليمها.");
    } else if (error.message === "attempt_locked") {
      locked = true;
      showLocked();
    } else if (Date.now() + serverTimeOffset < deadlineAt) {
      render();
      $("#error").textContent = "تعذر التسليم. إجاباتك محفوظة على هذا المتصفح. تحقق من الاتصال ثم أعد المحاولة.";
    } else {
      $("#error").textContent = "تعذر التسليم. تحقق من الاتصال وحاول إرسال الإجابات المحفوظة.";
      $("#next").textContent = "إعادة محاولة التسليم";
      $("#next").disabled = false;
      $("#next").onclick = submit;
    }
  } finally {
    submitting = false;
  }
}
async function integrity(event, detail = "") {
  if (!questions.length || locked || submitting) return;
  if (quiz.integritySettings?.trackTabSwitches === false && ["tab_hidden", "window_blur"].includes(event)) return;
  try {
    const { r, p } = await api({
      action: "integrity",
      slug,
      event,
      detail,
      currentQuestion: index,
    });
    if (r.ok) {
      violations = p.violationCount || 0;
      if (p.locked && questions.length && !submitting) {
        locked = true;
        showLocked();
      }
    }
  } catch {}
}
function questionWatermark() {
  if (!quiz.integritySettings?.protectScreens) return "";
  const label = `${participantName} · ${new Intl.DateTimeFormat("ar-SA-u-ca-gregory", {
    dateStyle: "short", timeStyle: "short", timeZone: "Asia/Riyadh",
  }).format(startedAt)}`;
  return `<div class="question-watermark" aria-hidden="true">${`<span>${esc(label)}</span>`.repeat(3)}</div>`;
}
function syncQuestionPrivacy(forceConceal = false) {
  const obscure = questions.length && !locked && quiz?.integritySettings?.protectScreens &&
    (forceConceal || document.hidden || !document.hasFocus() || captureMaskTimer !== null);
  document.documentElement.classList.toggle("quiz-screen-concealed", Boolean(obscure));
}
function maskCaptureShortcut() {
  clearTimeout(captureMaskTimer);
  captureMaskTimer = setTimeout(() => {
    captureMaskTimer = null;
    syncQuestionPrivacy();
  }, 1600);
  syncQuestionPrivacy();
}
function applyIntegrityPolicy() {
  const active = questions.length > 0 && !locked;
  document.documentElement.classList.toggle("integrity-lock", active && Boolean(quiz?.integritySettings?.disableCopy));
  document.documentElement.classList.toggle("hide-printed-questions", active && Boolean(quiz?.integritySettings?.protectScreens));
  syncQuestionPrivacy();
}
function showLocked() {
  applyIntegrityPolicy();
  if (timer) clearInterval(timer);
  $("#timerbox").classList.add("hidden");
  $("#content").innerHTML =
    `<div class="panel">${steps(2)}<div class="eyebrow">تم إيقاف المحاولة</div><h1>تجاوزت حد مخالفات النزاهة</h1><p class="desc">تم قفل الاختبار تلقائيًا وتسجيل الحوادث للمشرف. تواصل مع مسؤول الاختبار إذا كنت تعتقد أن ذلك حدث بالخطأ.</p></div>`;
}
window.addEventListener("focus", () => syncQuestionPrivacy());
window.addEventListener("pagehide", () => syncQuestionPrivacy(true));
window.addEventListener("pageshow", () => syncQuestionPrivacy());
document.addEventListener("visibilitychange", () => {
  syncQuestionPrivacy();
  if (document.hidden && questions.length && !locked)
    void integrity("tab_hidden", "غادر تبويب الاختبار");
});
window.addEventListener("blur", () => {
  syncQuestionPrivacy(true);
  if (!questions.length || locked || Date.now() - lastBlurAt < 1200) return;
  lastBlurAt = Date.now();
  void integrity("window_blur", "فقدت نافذة الاختبار التركيز");
});
for (const event of ["copy", "cut", "contextmenu"])
  document.addEventListener(event, (e) => {
    if (!quiz?.integritySettings?.disableCopy || !e.target.closest?.(".protected-question") || e.target.closest("textarea")) return;
    e.preventDefault();
    void integrity(
      event === "contextmenu" ? "context_menu" : "copy_attempt",
      event,
    );
  });
for (const event of ["keydown", "keyup"]) {
  document.addEventListener(event, (e) => {
    if (questions.length && !locked && quiz?.integritySettings?.protectScreens && e.key === "PrintScreen") {
      e.preventDefault();
      maskCaptureShortcut();
    }
  });
}
document.addEventListener("keydown", (e) => {
  if (
    document.querySelector(".protected-question") &&
    quiz?.integritySettings?.disableCopy &&
    !e.target.closest?.("textarea") &&
    (e.ctrlKey || e.metaKey) &&
    ["c", "x", "a", "s"].includes(e.key.toLowerCase())
  ) {
    e.preventDefault();
    void integrity("copy_attempt", `shortcut:${e.key}`);
  }
});
function showError(message) {
  if (timer) clearInterval(timer);
  questions = [];
  applyIntegrityPolicy();
  $("#timerbox").classList.add("hidden");
  $("#content").innerHTML =
    `<div class="panel"><div class="gate-heading"><div class="eyebrow">تعذّر فتح الاختبار</div><h2>تحقق من الرابط</h2><p class="desc">${esc(message)}</p></div></div>`;
}
function syncNetworkStatus() {
  $("#networkStatus").hidden = navigator.onLine;
}
window.addEventListener("online", syncNetworkStatus);
window.addEventListener("offline", syncNetworkStatus);
syncNetworkStatus();

const savedQuizTheme =
  localStorage.getItem("quiz-theme") === "dark" ? "dark" : "light";
document.documentElement.dataset.theme = savedQuizTheme;
$("#quizThemeToggle").onclick = () => {
  const next =
    document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  localStorage.setItem("quiz-theme", next);
};
void load();
