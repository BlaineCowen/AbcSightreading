import { prisma } from "./db";
import type { Prisma } from "../../generated/prisma/client";
import { ladderById, stepLabel } from "../ladder";
import { uilPresets } from "../uil-presets";
import { parsePresetKey } from "../class-validate";
import { stepOfKey, trackStepLabel } from "../curriculum/tracks";
import { trackStepOptions } from "../curriculum/options";
import { overridesFrom } from "../curriculum/subscriptions";
import { CUSTOM_KEYS, RETENTION_DAYS, assignedExercise, assignmentPage, assignmentProgress, creditSeconds, isCustomKey, practiceDay, type AssignmentRequest } from "../practice";
import { nyssmaById } from "../nyssma-presets";
import { tmeaLevelOf } from "../tmea-presets";
import { loadScore } from "./pieces";
import { shortUsername } from "./students";
import { checkpointOf } from "../portfolio";
import { isBoardTest } from "../board-test";
import { barsLabel, checkPieceAssignment, pieceAssignmentOf } from "../pieces/assign";

/**
 * Assignments and the practice log, against the database. The rules are in
 * src/lib/practice.ts; this applies them.
 */

/**
 * What an assignment shows and opens, from the teacher's request. Null if
 * it is not theirs to assign; `{ error }` when a piece's part or bars cannot
 * be assigned (checked against the piece's score). A sight-reading
 * assignment with one exercise for everyone keeps it in `params.exercise`.
 */
export async function describePreset(teacherId: string, req: AssignmentRequest) {
  const d = await describeKind(teacherId, req);
  if (!d || "error" in d || d.page === "piece" || !req.exercise) return d;
  const params = { ...((d.params ?? {}) as Prisma.InputJsonObject), exercise: req.exercise };
  return { ...d, params };
}

async function describeKind(teacherId: string, req: AssignmentRequest) {
  const presetKey = req.presetKey;
  if (isCustomKey(presetKey)) {
    if (!req.custom) return null;
    const { name, params } = req.custom;
    return { title: name, page: CUSTOM_KEYS[presetKey], params: { id: "custom", name, params: params as Prisma.InputJsonObject } as Prisma.InputJsonObject };
  }
  const key = parsePresetKey(presetKey);
  if (!key) return null;
  if (key.kind === "piece") {
    const piece = await prisma.piece.findFirst({ where: { id: key.id, userId: teacherId } });
    if (!piece) return null;
    const score = await loadScore(piece.scorePath);
    const checked = checkPieceAssignment(req.piece, piece.id, score);
    if (!checked.ok) return { error: checked.error };
    const label = barsLabel(score, checked.value);
    return { title: `${piece.title}: ${label}`, page: "piece" as const, params: checked.value as unknown as Prisma.InputJsonObject };
  }
  if (key.kind === "step") return { title: stepLabel(ladderById[key.id]), page: assignmentPage(presetKey), params: null };
  if (key.kind === "uil") return { title: uilPresets[key.level].label ?? key.level, page: "choral" as const, params: null };
  if (key.kind === "nyssma") return { title: nyssmaById[key.id].label, page: "unison" as const, params: null };
  if (key.kind === "tmea") {
    const t = tmeaLevelOf(key.id)!;
    return { title: t.part ? `${t.level.label} · ${t.part}` : t.level.label, page: "unison" as const, params: null };
  }
  if (key.kind === "track") {
    // The teacher's own version of the step if they kept one, copied in like a saved preset.
    const found = stepOfKey(presetKey)!;
    const pref = await prisma.userPreference.findUnique({ where: { userId: teacherId }, select: { trackOverrides: true } });
    const options = overridesFrom(pref?.trackOverrides)[presetKey] ?? trackStepOptions(found.track, found.step, found.part);
    const title = trackStepLabel(found.track, found.step, found.part);
    return { title, page: "unison" as const, params: { id: presetKey, name: title, params: options as Prisma.InputJsonObject } };
  }
  const saved = await prisma.preset.findFirst({ where: { id: key.id, userId: teacherId } });
  if (!saved) return null;
  return { title: saved.name, page: assignmentPage(presetKey, saved.store), params: { id: saved.id, name: saved.name, params: saved.params } as Prisma.InputJsonObject };
}

/** Whether this account is in the class, or teaches it. */
export async function roleIn(userId: string, classId: string): Promise<"teacher" | "student" | null> {
  const cls = await prisma.class.findUnique({ where: { id: classId }, select: { userId: true } });
  if (!cls) return null;
  if (cls.userId === userId) return "teacher";
  const e = await prisma.enrollment.findFirst({ where: { classId, studentId: userId }, select: { id: true } });
  return e ? "student" : null;
}

/**
 * One report from a practice page. Logged only for accounts in a class - a
 * teacher's own practice, or a student's with no class, is nobody's to see.
 * Returns the seconds credited.
 */
export async function recordPractice(
  userId: string,
  r: { seconds: number; exercises: number; assignmentId: string | null; page: string; day: unknown }
) {
  const enrollments = await prisma.enrollment.findMany({ where: { studentId: userId }, select: { classId: true } });
  if (!enrollments.length) return { logged: false, credited: 0 };

  let assignmentId: string | null = null;
  if (r.assignmentId) {
    const a = await prisma.assignment.findUnique({ where: { id: r.assignmentId }, select: { classId: true } });
    if (a && enrollments.some((e) => e.classId === a.classId)) assignmentId = r.assignmentId;
  }

  const now = new Date();
  const clock = await prisma.practiceClock.findUnique({ where: { studentId: userId } });
  const credited = creditSeconds({ claimed: r.seconds, lastCreditedAt: clock?.lastCreditedAt ?? null, now });
  const exercises = Number.isInteger(r.exercises) ? Math.min(Math.max(r.exercises, 0), 10) : 0;
  if (!credited && !exercises) return { logged: true, credited: 0 };
  if (credited) {
    await prisma.practiceClock.upsert({
      where: { studentId: userId },
      create: { studentId: userId, lastCreditedAt: now },
      update: { lastCreditedAt: now },
    });
  }

  const day = practiceDay(r.day, now);
  const page = ["unison", "piece", "piano", "ensemble"].includes(r.page) ? r.page : "choral";
  const row = await prisma.practiceTime.findFirst({ where: { studentId: userId, day, assignmentId, page }, select: { id: true } });
  if (row) {
    await prisma.practiceTime.update({
      where: { id: row.id },
      data: { seconds: { increment: credited }, exercises: { increment: exercises } },
    });
  } else {
    await prisma.practiceTime.create({ data: { studentId: userId, day, assignmentId, page, seconds: credited, exercises } });
  }

  return { logged: true, credited };
}

/** Seconds, exercises and last activity per student on each of these assignments. */
async function totalsFor(assignmentIds: string[], studentIds?: string[]) {
  const rows = await prisma.practiceTime.groupBy({
    by: ["assignmentId", "studentId"],
    where: { assignmentId: { in: assignmentIds }, ...(studentIds ? { studentId: { in: studentIds } } : {}) },
    _sum: { seconds: true, exercises: true },
    _max: { updatedAt: true },
  });
  const map = new Map<string, { seconds: number; exercises: number; lastActive: number | null }>();
  for (const r of rows) {
    map.set(`${r.assignmentId}:${r.studentId}`, {
      seconds: r._sum.seconds ?? 0,
      exercises: r._sum.exercises ?? 0,
      lastActive: r._max.updatedAt?.getTime() ?? null,
    });
  }
  return map;
}

const assignmentView = (a: {
  id: string; title: string; page: string; presetKey: string; minutes: number; dueAt: Date | null; note: string; createdAt: Date; params?: unknown;
  classroomWorkId?: string | null; gradesSentAt?: Date | null;
}) => {
  const piece = a.page === "piece" ? pieceAssignmentOf(a.params) : null;
  return {
    id: a.id,
    title: a.title,
    page: a.page,
    presetKey: a.presetKey,
    minutes: a.minutes,
    dueAt: a.dueAt?.getTime() ?? null,
    note: a.note,
    createdAt: a.createdAt.getTime(),
    // A piece's graded attempts: null for as many as they like.
    ...(piece ? { maxAttempts: piece.maxAttempts } : {}),
    // Sight reading: one exercise every student sings, not new ones each time.
    ...(!piece && assignedExercise(a.params) ? { fixed: true } : {}),
    // A portfolio checkpoint (portfolio.ts): its stage and tries.
    ...(!piece && checkpointOf(a.params) ? { checkpoint: checkpointOf(a.params), maxAttempts: checkpointOf(a.params)!.tries } : {}),
    // A test given on the teacher's board, one student at a time (board-test.ts).
    ...(!piece && isBoardTest(a.params) ? { board: true } : {}),
    // Posted to Google Classroom, and when its grades were last sent there.
    classroom: a.classroomWorkId ? { sentAt: a.gradesSentAt?.getTime() ?? null } : null,
  };
};

/**
 * Graded attempts, per assignment and student: how many, the best score, the
 * part chosen (a piece's; for sight reading, how it was graded). A piece is done once one attempt is graded
 * (and its minutes are in, if it asks for any).
 */
async function attemptsFor(assignmentIds: string[], studentIds?: string[]) {
  const rows = assignmentIds.length
    ? await prisma.pieceAttempt.findMany({
        where: { assignmentId: { in: assignmentIds }, ...(studentIds ? { studentId: { in: studentIds } } : {}) },
        orderBy: { startedAt: "asc" },
        select: { id: true, assignmentId: true, studentId: true, overall: true, partName: true },
      })
    : [];
  const map = new Map<string, { attempts: number; best: number | null; bestId: string | null; part: string | null }>();
  for (const r of rows) {
    const k = `${r.assignmentId}:${r.studentId}`;
    const m = map.get(k) ?? { attempts: 0, best: null, bestId: null, part: null };
    m.attempts++;
    m.part = r.partName;
    if (r.overall !== null && (m.best === null || r.overall > m.best)) {
      m.best = r.overall;
      m.bestId = r.id;
    }
    map.set(k, m);
  }
  return map;
}

function withAttempts(
  a: { page: string; minutes: number; params?: unknown },
  time: ReturnType<typeof assignmentProgress>,
  att: { attempts: number; best: number | null; bestId: string | null; part: string | null } | undefined,
) {
  // Sight reading: done by its minutes; graded attempts, if any, are its grade.
  // A checkpoint or a board test, as a piece: done once a try is graded (and any minutes are in).
  if (a.page !== "piece" && !checkpointOf(a.params) && !isBoardTest(a.params)) return { ...time, attempts: att?.attempts ?? 0, best: att?.best ?? null, bestId: att?.bestId ?? null };
  const graded = att?.best !== null && att?.best !== undefined;
  const timeDone = a.minutes <= 0 || time.status === "done";
  const status = graded && timeDone ? "done" : graded || time.status !== "not-started" || (att?.attempts ?? 0) > 0 ? "in-progress" : "not-started";
  return { ...time, status: status as typeof time.status, attempts: att?.attempts ?? 0, best: att?.best ?? null, bestId: att?.bestId ?? null, part: att?.part ?? null };
}

/** Is this assignment done for this student (as the teacher's list says), and when is it due? For points (server/points.ts). */
export async function assignmentDoneFor(studentId: string, assignmentId: string) {
  const a = await prisma.assignment.findUnique({ where: { id: assignmentId } });
  if (!a) return null;
  const [totals, tries] = await Promise.all([totalsFor([a.id], [studentId]), attemptsFor([a.id], [studentId])]);
  const t = totals.get(`${a.id}:${studentId}`) ?? { seconds: 0 };
  const status = withAttempts(a, assignmentProgress(t.seconds, a.minutes), tries.get(`${a.id}:${studentId}`)).status;
  // Sight reading with no minutes has no "done": started is as far as it goes.
  const done = status === "done";
  return { done, dueAt: a.dueAt, board: isBoardTest(a.params) };
}

/** A class's assignments with every student's progress, and each student's last week of practice. */
export async function classAssignments(classId: string) {
  const [assignments, enrollments, library] = await Promise.all([
    prisma.assignment.findMany({ where: { classId }, orderBy: { createdAt: "desc" } }),
    prisma.enrollment.findMany({
      where: { classId },
      orderBy: { createdAt: "asc" },
      select: { student: { select: { id: true, name: true, username: true } } },
    }),
    prisma.classPiece.findMany({ where: { classId }, orderBy: { createdAt: "desc" }, select: { piece: { select: { id: true, title: true } } } }),
  ]);
  const students = enrollments.map((e) => ({ id: e.student.id, name: e.student.name, username: shortUsername(e.student.username) }));
  const ids = students.map((s) => s.id);
  const totals = await totalsFor(assignments.map((a) => a.id), ids);
  const tries = await attemptsFor(assignments.map((a) => a.id), ids);

  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
  const week = await prisma.practiceTime.groupBy({
    by: ["studentId"],
    where: { studentId: { in: ids }, day: { gte: weekAgo } },
    _sum: { seconds: true, exercises: true },
  });
  const weekBy = new Map(week.map((w) => [w.studentId, { seconds: w._sum.seconds ?? 0, exercises: w._sum.exercises ?? 0 }]));

  return {
    // The songs in the class's library (ClassPiece): every piece assigned, until the teacher takes one out.
    library: library.map((l) => l.piece),
    students: students.map((s) => ({ id: s.id, name: s.name, username: s.username, week: weekBy.get(s.id) ?? { seconds: 0, exercises: 0 } })),
    assignments: assignments.map((a) => ({
      ...assignmentView(a),
      progress: students.map((s) => {
        const t = totals.get(`${a.id}:${s.id}`) ?? { seconds: 0, exercises: 0, lastActive: null };
        return { studentId: s.id, ...t, ...withAttempts(a, assignmentProgress(t.seconds, a.minutes), tries.get(`${a.id}:${s.id}`)) };
      }),
    })),
  };
}

/**
 * Every assignment in every class of a teacher's, newest first, with how many
 * in its class are done: the account page's Assignments tab, where one is
 * opened again or given to more classes (copyAssignment).
 */
export async function teacherAssignments(teacherId: string) {
  const classes = await prisma.class.findMany({
    where: { userId: teacherId },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    select: { id: true, name: true, enrollments: { select: { studentId: true } } },
  });
  const assignments = await prisma.assignment.findMany({ where: { classId: { in: classes.map((c) => c.id) } }, orderBy: { createdAt: "desc" } });
  const ids = assignments.map((a) => a.id);
  const [totals, tries] = await Promise.all([totalsFor(ids), attemptsFor(ids)]);
  const byClass = new Map(classes.map((c) => [c.id, c]));
  return {
    classes: classes.map((c) => ({ id: c.id, name: c.name, students: c.enrollments.length })),
    assignments: assignments.map((a) => {
      const students = byClass.get(a.classId)?.enrollments.map((e) => e.studentId) ?? [];
      const status = students.map((s) => {
        const t = totals.get(`${a.id}:${s}`) ?? { seconds: 0 };
        return withAttempts(a, assignmentProgress(t.seconds, a.minutes), tries.get(`${a.id}:${s}`)).status;
      });
      return {
        ...assignmentView(a),
        classId: a.classId,
        className: byClass.get(a.classId)?.name ?? "",
        // Same title, kind and settings: the one assignment given to several classes.
        group: `${a.page}|${a.presetKey}|${a.title}|${JSON.stringify(a.params ?? null)}`,
        students: students.length,
        done: status.filter((x) => x === "done").length,
        started: status.filter((x) => x !== "not-started").length,
      };
    }),
  };
}

/**
 * The same assignment in more of the teacher's classes: its settings, title,
 * minutes, due date and note, each class's own students and grades. Classes
 * not the teacher's are left out. Returns the new assignments' ids, by class.
 */
export async function copyAssignment(teacherId: string, assignmentId: string, classIds: string[]) {
  const a = await prisma.assignment.findUnique({ where: { id: assignmentId } });
  if (!a || (await roleIn(teacherId, a.classId)) !== "teacher") return null;
  const mine = await prisma.class.findMany({ where: { id: { in: classIds }, userId: teacherId }, select: { id: true } });
  const made: { classId: string; id: string }[] = [];
  for (const { id: classId } of mine) {
    const c = await prisma.assignment.create({
      data: {
        classId,
        presetKey: a.presetKey,
        title: a.title,
        page: a.page,
        params: (a.params ?? undefined) as Prisma.InputJsonValue | undefined,
        minutes: a.minutes,
        dueAt: a.dueAt,
        note: a.note,
      },
    });
    // A song goes into the class's library too, as when it is first assigned.
    if (a.page === "piece") {
      const pieceId = a.presetKey.slice("piece:".length);
      await prisma.classPiece.upsert({ where: { classId_pieceId: { classId, pieceId } }, create: { classId, pieceId }, update: {} });
    }
    made.push({ classId, id: c.id });
  }
  return made;
}

/** A student's assignments in every class they are in, with their own progress. */
export async function myAssignments(userId: string) {
  const enrollments = await prisma.enrollment.findMany({ where: { studentId: userId }, select: { classId: true, class: { select: { name: true } } } });
  if (!enrollments.length) return { enrolled: false, assignments: [] };
  const assignments = await prisma.assignment.findMany({
    where: { classId: { in: enrollments.map((e) => e.classId) } },
    orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
    take: 50,
  });
  // A board test is taken in class on the teacher's device (board-test.ts): not on the student's list.
  assignments.splice(0, assignments.length, ...assignments.filter((a) => !isBoardTest(a.params)));
  const totals = await totalsFor(assignments.map((a) => a.id), [userId]);
  const tries = await attemptsFor(assignments.map((a) => a.id), [userId]);
  const className = new Map(enrollments.map((e) => [e.classId, e.class.name]));
  return {
    enrolled: true,
    assignments: assignments.map((a) => {
      const t = totals.get(`${a.id}:${userId}`) ?? { seconds: 0, exercises: 0, lastActive: null };
      return {
        ...assignmentView(a),
        className: className.get(a.classId) ?? "",
        seconds: t.seconds,
        ...withAttempts(a, assignmentProgress(t.seconds, a.minutes), tries.get(`${a.id}:${userId}`)),
      };
    }),
  };
}

/** One assignment, to open on a practice page. Teacher or student of the class only. */
export async function openAssignment(userId: string, id: string) {
  const a = await prisma.assignment.findUnique({ where: { id } });
  if (!a) return null;
  const role = await roleIn(userId, a.classId);
  if (!role) return null;
  const totals = role === "student" ? await totalsFor([a.id], [userId]) : new Map();
  const seconds = totals.get(`${a.id}:${userId}`)?.seconds ?? 0;
  return { ...assignmentView(a), params: a.params, role, seconds };
}

/**
 * Forgets practice past keeping (RETENTION_DAYS). Daily, from the cron
 * (api/cron/po-invoices). It ran inside one student report in fifty, and so
 * scanned the whole table every minute or so while a class practised.
 */
export async function deleteOldPractice(now = new Date()) {
  const cutoff = new Date(now.getTime() - RETENTION_DAYS * 86_400_000).toISOString().slice(0, 10);
  const { count } = await prisma.practiceTime.deleteMany({ where: { day: { lt: cutoff } } });
  return count;
}
