import crypto from "node:crypto";
import { db, json, method, sameOrigin, safeError } from "../../server.js";
import { digest, validSlug, readCookie, verifyQuizPassword, validRegistrationFields, normalizeParticipantData } from "../../studio-auth.js";
import { automaticQuizScore, scoreToPoints, totalQuizPoints } from "../../quiz-scoring.js";
const cookieName = (slug) => `pq_${slug}`,
  participantCookie = "quiz_participant";
const receiptLifetimeSec = 24 * 60 * 60;
const defaults = {
  tabSwitchLimit: 0,
  trackTabSwitches: true,
  protectScreens: false,
  showStudentResult: true,
  disableCopy: true,
  shuffleQuestions: true,
  shuffleOptions: true,
  perQuestionSec: 0,
};
const attemptDeadline = (startedAt, durationSec, endsAt) =>
  Math.min(new Date(startedAt).getTime() + durationSec * 1000, endsAt ? new Date(endsAt).getTime() : Infinity);
const shuffle = (values) => {
  const copy = [...values];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};
const publicQuestion = (q, order) => ({
  type: q.type,
  prompt: q.prompt,
  ...(["single", "multi"].includes(q.type)
    ? {
        options: (order || q.options.map((_, i) => i)).map((i) => q.options[i]),
      }
    : {}),
});
const attemptQuestions = (questions, questionOrder, optionOrders) => questionOrder.map((original) => publicQuestion(questions[original], optionOrders[String(original)]));
function normalizeAnswer(q, a) {
  if (q.type === "single") return Number.isInteger(a) ? [a] : [];
  if (q.type === "multi") return Array.isArray(a) ? [...new Set(a.filter(Number.isInteger))].sort((x, y) => x - y) : [];
  if (q.type === "boolean") return typeof a === "boolean" ? a : null;
  return typeof a === "string" ? a.trim().slice(0, 1000) : "";
}
function originalAnswers(questions, displayAnswers, questionOrder, optionOrders) {
  const result = Array(questions.length).fill(null);
  questionOrder.forEach((original, display) => {
    const q = questions[original],
      answer = displayAnswers[display];
    if (["single", "multi"].includes(q.type)) {
      const map = optionOrders[String(original)] || q.options.map((_, i) => i);
      result[original] = normalizeAnswer(q, answer)
        .map((index) => map[index])
        .filter(Number.isInteger)
        .sort((a, b) => a - b);
    } else result[original] = normalizeAnswer(q, answer);
  });
  return result;
}
function setCookie(res, name, token, maxAge) {
  res.setHeader("Set-Cookie", `${name}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/api/public${Number.isFinite(maxAge) ? `; Max-Age=${maxAge}` : ""}`);
}
async function firstSubmissionReceipt(sql, slug, tokenHash) {
  const [receipt] = await sql`SELECT r.participant_name AS "participantName",r.duration_sec AS "durationSec"
    FROM studio_quiz_attempts a JOIN studio_quizzes q USING(quiz_id)
    JOIN studio_quiz_responses r ON r.quiz_id=a.quiz_id AND r.participant_hash=a.participant_hash
    WHERE a.token_hash=${tokenHash} AND a.submitted_at>=now()-${receiptLifetimeSec}*interval '1 second' AND q.max_attempts=1
      AND q.integrity_settings->>'showStudentResult'='false'
      AND (q.slug=${slug} OR q.public_slug=${slug} OR q.quiz_id IN (SELECT quiz_id FROM studio_quiz_aliases WHERE slug=${slug}))
    ORDER BY r.completed_at ASC,r.response_id ASC LIMIT 1`;
  return receipt ? { completed: true, ...receipt } : null;
}
async function sendFirstReceipt(sql, res, slug, token) {
  const receipt = await firstSubmissionReceipt(sql, slug, digest(token));
  if (!receipt) return json(res, 409, { error: "attempt_expired_or_submitted" });
  setCookie(res, cookieName(slug), token, receiptLifetimeSec);
  return json(res, 200, receipt);
}
function ordersFor(questions, settings) {
  const questionOrder = settings.shuffleQuestions ? shuffle(questions.map((_, i) => i)) : questions.map((_, i) => i),
    optionOrders = {};
  for (const [i, q] of questions.entries()) if (["single", "multi"].includes(q.type)) optionOrders[i] = settings.shuffleOptions ? shuffle(q.options.map((_, x) => x)) : q.options.map((_, x) => x);
  return { questionOrder, optionOrders };
}
export default async function handler(req, res) {
  if (!["GET", "POST"].includes(req.method)) return method(req, res, "GET, POST");
  const slug = String(req.method === "GET" ? req.query?.slug : req.body?.slug || "");
  if (!validSlug(slug)) return json(res, 404, { error: "quiz_not_found" });
  try {
    const sql = db();
    if (req.method === "GET") {
      let participant = readCookie(req, participantCookie);
      if (!/^[A-Za-z0-9_-]{40,60}$/.test(participant)) {
        participant = crypto.randomBytes(32).toString("base64url");
        setCookie(res, participantCookie, participant, null);
      }
      const rows = await sql`SELECT quiz_id AS id,title,description,duration_sec AS "durationSec",passing_score AS "passingScore",starts_at AS "startsAt",ends_at AS "endsAt",max_attempts AS "maxAttempts",completion_message AS "completionMessage",registration_fields AS "registrationFields",integrity_settings AS "integritySettings",questions,(password_hash IS NOT NULL) AS "requiresPassword",published FROM studio_quizzes WHERE slug=${slug} OR public_slug=${slug} OR quiz_id IN (SELECT quiz_id FROM studio_quiz_aliases WHERE slug=${slug}) LIMIT 1`,
        q = rows[0];
      if (!q || !q.published) return json(res, 404, { error: "quiz_not_found" });
      const token = readCookie(req, cookieName(slug));
      const quiz = {
        id: q.id, title: q.title, description: q.description, durationSec: q.durationSec,
        passingScore: q.passingScore, totalPoints: totalQuizPoints(q.questions),
        startsAt: q.startsAt, endsAt: q.endsAt, requiresPassword: q.requiresPassword,
        registrationFields: q.registrationFields,
        integritySettings: { ...defaults, ...q.integritySettings },
      };
      if (q.maxAttempts === 1 && q.integritySettings?.showStudentResult === false && /^[A-Za-z0-9_-]{40,60}$/.test(token)) {
        const receipt = await firstSubmissionReceipt(sql, slug, digest(token));
        if (receipt) return json(res, 200, { quiz, receipt });
      }
      const now = Date.now();
      if (q.startsAt && new Date(q.startsAt).getTime() > now)
        return json(res, 200, {
          unavailable: true,
          reason: "not_started",
          startsAt: q.startsAt,
          title: q.title,
        });
      if (q.endsAt && new Date(q.endsAt).getTime() <= now)
        return json(res, 200, {
          unavailable: true,
          reason: "closed",
          title: q.title,
        });
      let resume = null;
      if (/^[A-Za-z0-9_-]{40,60}$/.test(token)) {
        const active = await sql`SELECT a.started_at AS "startedAt",a.participant_name AS name,a.question_order AS "questionOrder",a.option_orders AS "optionOrders",a.violation_count AS "violationCount",a.locked_at AS "lockedAt",a.current_question AS "currentQuestion",a.last_activity_at AS "lastActivityAt",q.questions FROM studio_quiz_attempts a JOIN studio_quizzes q USING(quiz_id) WHERE a.token_hash=${digest(token)} AND (q.slug=${slug} OR q.public_slug=${slug} OR q.quiz_id IN (SELECT quiz_id FROM studio_quiz_aliases WHERE slug=${slug})) AND a.submitted_at IS NULL AND a.expires_at>now() AND a.started_at+q.duration_sec*interval '1 second'>=now() LIMIT 1`;
        if (active.length) {
          const a = active[0];
          resume = {
            startedAt: new Date(a.startedAt).getTime(),
            deadlineAt: attemptDeadline(a.startedAt, q.durationSec, q.endsAt),
            serverNow: Date.now(),
            name: a.name,
            questions: attemptQuestions(a.questions, a.questionOrder, a.optionOrders),
            violationCount: a.violationCount,
            locked: Boolean(a.lockedAt),
            currentQuestion: a.currentQuestion,
            lastActivityAt: new Date(a.lastActivityAt).getTime(),
          };
        }
      }
      return json(res, 200, { quiz, resume });
    }
    if (!sameOrigin(req)) return json(res, 403, { error: "origin_rejected" });
    const action = req.body?.action;
    if (action === "start") {
      const participantKey = readCookie(req, participantCookie),
        password = String(req.body?.password || "");
      if (!/^[A-Za-z0-9_-]{40,60}$/.test(participantKey)) return json(res, 400, { error: "invalid_participant" });
      const rows = await sql`SELECT quiz_id AS id,title,description,duration_sec AS "durationSec",max_attempts AS "maxAttempts",registration_fields AS "registrationFields",integrity_settings AS "integritySettings",questions,password_hash IS NOT NULL AS "requiresPassword",encode(password_hash,'hex') AS "passwordHash",starts_at AS "startsAt",ends_at AS "endsAt",completion_message AS "completionMessage" FROM studio_quizzes WHERE (slug=${slug} OR public_slug=${slug} OR quiz_id IN (SELECT quiz_id FROM studio_quiz_aliases WHERE slug=${slug})) AND published LIMIT 1`,
        q = rows[0];
      if (!q) return json(res, 404, { error: "quiz_not_found" });
      const now = Date.now();
      if ((q.startsAt && new Date(q.startsAt).getTime() > now) || (q.endsAt && new Date(q.endsAt).getTime() <= now)) return json(res, 409, { error: "quiz_closed" });
      if (!validRegistrationFields(q.registrationFields)) return json(res, 500, { error: "invalid_registration_fields" });
      const participantData = normalizeParticipantData(q.registrationFields, req.body?.participantData),
        name = String(participantData?.name || "");
      if (!participantData) return json(res, 400, { error: "invalid_participant" });
      if (q.requiresPassword && (!password || !(await verifyQuizPassword(password, q.passwordHash)))) return json(res, 401, { error: "quiz_password_required" });
      const identity = q.registrationFields.find(field => field.type === "school_email" && field.required);
      const participantHash = identity
        ? digest(`school-email:${q.id}:${participantData[identity.id]}`)
        : digest(participantKey);
      const settings = { ...defaults, ...q.integritySettings },
        order = ordersFor(q.questions, settings),
        token = crypto.randomBytes(32).toString("base64url"),
        tokenHash = digest(token),
        attemptId = crypto.randomUUID(),
        duration = Number(q.durationSec),
        expiry = new Date(Date.now() + (duration + 60) * 1000);
      const created = await sql`WITH eligible AS (SELECT quiz_id,max_attempts FROM studio_quizzes WHERE quiz_id=${q.id}::uuid AND published AND (starts_at IS NULL OR starts_at<=now()) AND (ends_at IS NULL OR ends_at>now()) FOR SHARE),reserved AS (INSERT INTO studio_quiz_participants(quiz_id,participant_hash,attempts_started) SELECT quiz_id,decode(${participantHash},'hex'),1 FROM eligible ON CONFLICT(quiz_id,participant_hash) DO UPDATE SET attempts_started=studio_quiz_participants.attempts_started+1 WHERE studio_quiz_participants.attempts_started<(SELECT max_attempts FROM eligible) RETURNING quiz_id),inserted AS (INSERT INTO studio_quiz_attempts(attempt_id,quiz_id,token_hash,participant_hash,participant_name,participant_data,question_order,option_orders,expires_at) SELECT ${attemptId}::uuid,r.quiz_id,${tokenHash},decode(${participantHash},'hex'),${name},${JSON.stringify(participantData)}::jsonb,${JSON.stringify(order.questionOrder)}::jsonb,${JSON.stringify(order.optionOrders)}::jsonb,${expiry} FROM reserved r RETURNING attempt_id,started_at AS "startedAt") SELECT * FROM inserted`;
      if (!created.length) return json(res, 409, { error: "attempt_limit_reached" });
      setCookie(res, cookieName(slug), token, duration + 60);
      return json(res, 200, {
        startedAt: new Date(created[0].startedAt).getTime(),
        deadlineAt: attemptDeadline(created[0].startedAt, duration, q.endsAt),
        serverNow: Date.now(),
        name,
        durationSec: duration,
        title: q.title,
        description: q.description,
        completionMessage: q.completionMessage,
        totalPoints: totalQuizPoints(q.questions),
        integritySettings: settings,
        questions: attemptQuestions(q.questions, order.questionOrder, order.optionOrders),
      });
    }
    const token = readCookie(req, cookieName(slug));
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return json(res, 401, { error: "quiz_session_expired" });
    const tokenHash = digest(token);
    if (action === "integrity") {
      const event = String(req.body?.event || "").slice(0, 40),
        detail = String(req.body?.detail || "").slice(0, 120),
        current = Math.max(0, Math.min(999, Number(req.body?.currentQuestion) || 0));
      if (!["tab_hidden", "window_blur", "copy_attempt", "context_menu", "question_timeout", "heartbeat"].includes(event)) return json(res, 400, { error: "invalid_integrity_event" });
      const tabEvent = ["tab_hidden", "window_blur"].includes(event);
      const counts = event === "tab_hidden";
      const rows = await sql`UPDATE studio_quiz_attempts a SET integrity_events=CASE WHEN jsonb_array_length(a.integrity_events)<200 AND (NOT ${tabEvent} OR (q.integrity_settings->>'trackTabSwitches') IS DISTINCT FROM 'false') THEN a.integrity_events||${JSON.stringify([{ event, detail, at: new Date().toISOString(), currentQuestion: current }])}::jsonb ELSE a.integrity_events END,violation_count=a.violation_count+CASE WHEN ${counts} AND (q.integrity_settings->>'trackTabSwitches') IS DISTINCT FROM 'false' THEN 1 ELSE 0 END,current_question=${current},last_activity_at=now(),locked_at=CASE WHEN a.locked_at IS NULL AND ${counts} AND (q.integrity_settings->>'trackTabSwitches') IS DISTINCT FROM 'false' AND COALESCE((q.integrity_settings->>'tabSwitchLimit')::int,0)>0 AND a.violation_count+1>=COALESCE((q.integrity_settings->>'tabSwitchLimit')::int,0) THEN now() ELSE a.locked_at END FROM studio_quizzes q WHERE a.quiz_id=q.quiz_id AND a.token_hash=${tokenHash} AND (q.slug=${slug} OR q.public_slug=${slug} OR q.quiz_id IN (SELECT quiz_id FROM studio_quiz_aliases WHERE slug=${slug})) AND a.submitted_at IS NULL RETURNING a.violation_count AS "violationCount",a.locked_at AS "lockedAt"`;
      if (!rows.length) return json(res, 409, { error: "attempt_expired_or_submitted" });
      return json(res, 200, {
        violationCount: rows[0].violationCount,
        locked: Boolean(rows[0].lockedAt),
      });
    }
    if (action === "submit") {
      const answers = req.body?.answers;
      if (!Array.isArray(answers) || answers.length > 100) return json(res, 400, { error: "invalid_answers" });
      const rows = await sql`SELECT a.attempt_id AS id,a.quiz_id AS "quizId",a.participant_hash AS "participantHash",a.participant_name AS name,a.participant_data AS "participantData",a.started_at AS "startedAt",a.expires_at AS "expiresAt",a.question_order AS "questionOrder",a.option_orders AS "optionOrders",a.integrity_events AS "integrityEvents",a.violation_count AS "violationCount",a.locked_at AS "lockedAt",q.questions,q.duration_sec AS "durationSec",q.ends_at AS "endsAt",q.passing_score AS "passingScore",q.max_attempts AS "maxAttempts",q.integrity_settings AS "integritySettings" FROM studio_quiz_attempts a JOIN studio_quizzes q USING(quiz_id) WHERE a.token_hash=${tokenHash} AND a.submitted_at IS NULL AND a.expires_at>now() AND LEAST(a.started_at+q.duration_sec*interval '1 second',q.ends_at)+interval '5 seconds'>=now() AND (q.slug=${slug} OR q.public_slug=${slug} OR q.quiz_id IN (SELECT quiz_id FROM studio_quiz_aliases WHERE slug=${slug})) LIMIT 1`,
        a = rows[0];
      if (!a) return sendFirstReceipt(sql, res, slug, token);
      if (a.lockedAt) return json(res, 423, { error: "attempt_locked" });
      if (answers.length !== a.questions.length) return json(res, 400, { error: "answer_count_mismatch" });
      const safeAnswers = originalAnswers(a.questions, answers, a.questionOrder, a.optionOrders),
        score = automaticQuizScore(a.questions, safeAnswers),
        deadline = new Date(attemptDeadline(a.startedAt, a.durationSec, a.endsAt)),
        duration = Math.max(0, Math.floor((Math.min(Date.now(), deadline.getTime()) - new Date(a.startedAt).getTime()) / 1000)),
        verificationCode = crypto.randomBytes(12).toString("base64url"),
        integrity = {
          violationCount: a.violationCount,
          events: a.integrityEvents,
        };
      const result = await sql`WITH submitted AS (UPDATE studio_quiz_attempts SET submitted_at=now(),last_activity_at=now() WHERE token_hash=${tokenHash} AND submitted_at IS NULL AND locked_at IS NULL AND expires_at>now() AND ${deadline}::timestamptz+interval '5 seconds'>=now() RETURNING attempt_id,quiz_id,participant_hash,participant_name,participant_data) INSERT INTO studio_quiz_responses(response_id,quiz_id,participant_hash,participant_name,participant_data,integrity_summary,verification_code,issued_at,answers,score,duration_sec,review_status) SELECT ${crypto.randomUUID()}::uuid,quiz_id,participant_hash,participant_name,participant_data,${JSON.stringify(integrity)}::jsonb,${verificationCode},now(),${JSON.stringify(safeAnswers)}::jsonb,${score},${duration},'submitted' FROM submitted RETURNING response_id`;
      if (!result.length) return sendFirstReceipt(sql, res, slug, token);
      if (a.maxAttempts === 1 && a.integritySettings?.showStudentResult === false) {
        return sendFirstReceipt(sql, res, slug, token);
      }
      res.setHeader("Set-Cookie", `${cookieName(slug)}=; HttpOnly; Secure; SameSite=Strict; Path=/api/public; Max-Age=0`);
      if (a.integritySettings?.showStudentResult === false) {
        return json(res, 200, { completed: true, participantName: a.name, durationSec: duration });
      }
      const totalPoints = totalQuizPoints(a.questions);
      return json(res, 200, {
        score,
        earnedPoints: scoreToPoints(score, a.questions),
        totalPoints,
        needsReview: false,
        passingScore: Number(a.passingScore),
        passed: score >= Number(a.passingScore),
        durationSec: duration,
        verificationCode,
        message: "تم تسليم إجاباتك وتصحيحها تلقائيًا بنجاح.",
      });
    }
    return json(res, 400, { error: "invalid_action" });
  } catch (error) {
    return json(res, 500, safeError(error));
  }
}
