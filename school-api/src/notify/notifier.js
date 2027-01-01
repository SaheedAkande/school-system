import { formatWhen, unsubscribeToken } from "../lib/contact.js";
import { formatMoney } from "../lib/money.js";
import * as templates from "./templates.js";
 
// The "triggers": things that happen in the school, turned into messages in the
// outbox. Each method works out WHO should hear, WHAT to say (templates.js), and
// hands it to enqueue(). Nothing here sends anything: the worker does that later.
export function createNotifier({ stores, secret, publicUrl }) {
  const { notificationStore, ledgerStore, paymentStore, studentStore, academicStore, liveClassStore } = stores;
 
  const unsubscribeUrl = (userId) =>
    publicUrl.replace(/\/+$/, "") + "/unsubscribe?u=" + encodeURIComponent(userId) +
    "&c=email&t=" + unsubscribeToken(secret, userId, "email");
 
  // Routes hand over the signed-in person ({ user }). The weekly jobs and webhooks have
  // nobody signed in, so they hand over { schoolId, school }. Either way works.
  const scopeOf = (args) => ({
    schoolId: args.user ? args.user.schoolId : args.schoolId,
    school: args.user ? args.user.school : args.school
  });
 
  const total = () => ({ recipients: 0, queued: 0, duplicates: 0, notSubscribed: 0 });
  function add(sum, r) {
    sum.recipients += 1;
    sum.queued += r.queued;
    sum.duplicates += r.duplicates;
    sum.notSubscribed += r.notSubscribed;
  }
 
  // Sends one rendered message to each of these people (a "person" is { id, name })
  async function toEach(schoolId, people, { kind, now, dedupe, render }) {
    const n = notificationStore.forSchool(schoolId);
    const sum = total();
    for (const person of people) {
      const content = render(person, unsubscribeUrl(person.id));
      add(sum, await n.enqueue({ userId: person.id, kind, dedupeKey: dedupe(person), email: content.email, sms: content.sms, now }));
    }
    return sum;
  }
 
  // Every parent of every pupil who owes money. At most once a day per parent and pupil.
  async function feeReminders(args) {
    const { termId, now } = args;
    const { schoolId, school } = scopeOf(args);
    const n = notificationStore.forSchool(schoolId);
    const due = (await ledgerStore.forSchool(schoolId).balances(termId)).filter((b) => b.balanceMinor > 0);
    const day = now.toISOString().slice(0, 10);
 
    const sum = { students: due.length, ...total() };
    for (const pupil of due) {
      const parents = await n.parentsOfStudent(pupil.studentId);
      const part = await toEach(schoolId, parents, {
        kind: "fee_reminder", now,
        dedupe: (parent) => "fee-reminder:" + day + ":" + pupil.studentId + ":" + parent.id,
        render: (parent, url) => templates.feeReminder({
          school: school.name, parentName: parent.name, studentName: pupil.name,
          balanceText: formatMoney(pupil.balanceMinor, school.currency), unsubscribeUrl: url
        })
      });
      for (const key of ["recipients", "queued", "duplicates", "notSubscribed"]) sum[key] += part[key];
    }
    return sum;
  }
 
  async function paymentReceived(args) {
    const { paymentId, now } = args;
    const { schoolId, school } = scopeOf(args);
    const payment = await paymentStore.forSchool(schoolId).get(paymentId);
    if (!payment || payment.status !== "succeeded") return total();
    const student = await studentStore.forSchool(schoolId).get(payment.studentId);
    const balance = await ledgerStore.forSchool(schoolId).balanceOf(payment.studentId);
    const parents = await notificationStore.forSchool(schoolId).parentsOfStudent(payment.studentId);
 
    return toEach(schoolId, parents, {
      kind: "payment_received", now,
      dedupe: (parent) => "payment-received:" + paymentId + ":" + parent.id,
      render: (parent, url) => templates.paymentReceived({
        school: school.name, parentName: parent.name, studentName: student.name,
        amountText: formatMoney(payment.amountMinor, school.currency), receiptNo: payment.receiptNo,
        balanceText: formatMoney(balance, school.currency), unsubscribeUrl: url
      })
    });
  }
 
  async function announcement(args) {
    const { announcement: a, now } = args;
    const { schoolId, school } = scopeOf(args);
    const people = await notificationStore.forSchool(schoolId).usersByAudience(a.audience);
    return toEach(schoolId, people, {
      kind: "announcement", now,
      dedupe: (person) => "announcement:" + a.id + ":" + person.id,
      render: (person, url) => templates.announcement({
        school: school.name, recipientName: person.name, title: a.title, body: a.body, unsubscribeUrl: url
      })
    });
  }
 
  async function currentTermId(schoolId) {
    const term = await academicStore.forSchool(schoolId).getCurrentTerm();
    return term ? term.id : null;
  }
 
  async function liveClassNew(args) {
    const { live, now } = args;
    const { schoolId, school } = scopeOf(args);
    const termId = await currentTermId(schoolId);
    if (!termId) return total();
    const people = await notificationStore.forSchool(schoolId).classRecipients(live.classId, termId);
    return toEach(schoolId, people, {
      kind: "live_class_new", now,
      dedupe: (person) => "live-new:" + live.id + ":" + person.id,
      render: (person, url) => templates.liveClassNew({
        school: school.name, recipientName: person.name, title: live.title, className: live.className,
        whenText: formatWhen(live.startsAt), unsubscribeUrl: url
      })
    });
  }
 
  // SYSTEM job (run by the worker): a reminder for every class starting within the hour,
  // to its teacher, parents and students. Safe to run every 30 seconds: each person is
  // reminded about each class only once.
  async function liveClassSoon({ now, windowMinutes = 60 }) {
    const upcoming = await liveClassStore.dueSoonUnscoped(now, new Date(now.getTime() + windowMinutes * 60000));
    const sum = { classes: upcoming.length, ...total() };
 
    for (const live of upcoming) {
      const school = await notificationStore.outbox.schoolInfo(live.schoolId);
      const termId = await currentTermId(live.schoolId);
      const n = notificationStore.forSchool(live.schoolId);
      const people = termId ? await n.classRecipients(live.classId, termId) : [];
      const teacher = await n.contactOf(live.teacherId);
      if (teacher) people.push({ id: teacher.id, name: teacher.name, role: teacher.role });
 
      const part = await toEach(live.schoolId, people, {
        kind: "live_class_soon", now,
        dedupe: (person) => "live-soon:" + live.id + ":" + person.id,
        render: (person, url) => templates.liveClassSoon({
          school: school.name, recipientName: person.name, title: live.title,
          whenText: formatWhen(live.startsAt), unsubscribeUrl: url
        })
      });
      for (const key of ["recipients", "queued", "duplicates", "notSubscribed"]) sum[key] += part[key];
    }
    return sum;
  }
 
  return { feeReminders, paymentReceived, announcement, liveClassNew, liveClassSoon };
}