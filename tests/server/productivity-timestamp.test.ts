import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  validateTimestampString,
  validateReminderInput,
  validateTaskInput,
} from "../../server/src/productivity/sanitizer.js";
import { createApp } from "../../server/src/app.js";
import { loadServerConfig } from "../../server/src/config.js";
import { defaultProductivityStore } from "../../server/src/productivity/store.js";

describe("Strict ISO 8601 Timestamp Validation & Remediation", () => {
  describe("validateTimestampString Unit Tests", () => {
    it("accepts valid ISO 8601 timestamps in UTC with 'Z'", () => {
      const res = validateTimestampString("2026-10-20T14:30:00Z");
      expect(res.allowed).toBe(true);
      expect(res.data).toBe("2026-10-20T14:30:00.000Z");
    });

    it("accepts lowercase 'z' and 't' separators", () => {
      const res = validateTimestampString("2026-10-20t14:30:00z");
      expect(res.allowed).toBe(true);
      expect(res.data).toBe("2026-10-20T14:30:00.000Z");
    });

    it("accepts valid fractional seconds and normalizes accurately", () => {
      const res1 = validateTimestampString("2026-10-20T14:30:00.123Z");
      expect(res1.allowed).toBe(true);
      expect(res1.data).toBe("2026-10-20T14:30:00.123Z");

      const res2 = validateTimestampString("2026-10-20T14:30:00.5Z");
      expect(res2.allowed).toBe(true);
      expect(res2.data).toBe("2026-10-20T14:30:00.500Z");

      const res3 = validateTimestampString("2026-10-20T14:30:00.05Z");
      expect(res3.allowed).toBe(true);
      expect(res3.data).toBe("2026-10-20T14:30:00.050Z");
    });

    it("accepts valid leap year calendar dates (e.g. 2024-02-29)", () => {
      const res = validateTimestampString("2024-02-29T12:00:00Z");
      expect(res.allowed).toBe(true);
      expect(res.data).toBe("2024-02-29T12:00:00.000Z");
    });

    it("accepts valid positive and negative timezone offsets and normalizes to UTC", () => {
      // +05:30 (e.g. IST) -> 14:30 IST is 09:00 UTC
      const resIst = validateTimestampString("2026-10-20T14:30:00+05:30");
      expect(resIst.allowed).toBe(true);
      expect(resIst.data).toBe("2026-10-20T09:00:00.000Z");

      // -04:00 (e.g. EDT) -> 14:30 EDT is 18:30 UTC
      const resEdt = validateTimestampString("2026-10-20T14:30:00-04:00");
      expect(resEdt.allowed).toBe(true);
      expect(resEdt.data).toBe("2026-10-20T18:30:00.000Z");

      // +00:00
      const resZero = validateTimestampString("2026-10-20T14:30:00+00:00");
      expect(resZero.allowed).toBe(true);
      expect(resZero.data).toBe("2026-10-20T14:30:00.000Z");

      // Valid boundary offsets (+14:00 and -12:00)
      const resPlus14 = validateTimestampString("2026-10-20T14:30:00+14:00");
      expect(resPlus14.allowed).toBe(true);
      expect(resPlus14.data).toBe("2026-10-20T00:30:00.000Z");

      const resMinus12 = validateTimestampString("2026-10-20T14:30:00-12:00");
      expect(resMinus12.allowed).toBe(true);
      expect(resMinus12.data).toBe("2026-10-21T02:30:00.000Z");
    });

    it("rejects non-ISO date formats that Date.parse would otherwise accept", () => {
      const nonIsoDates = [
        "10/20/2026",
        "2026/10/20",
        "October 20, 2026",
        "Oct 20 2026",
        "2026-10-20 14:30:00",
        "today",
        "tomorrow",
        "yesterday",
        "not-a-valid-date",
      ];

      for (const nonIso of nonIsoDates) {
        const res = validateTimestampString(nonIso);
        expect(res.allowed).toBe(false);
        expect(res.reason).toBeDefined();
      }
    });

    it("rejects ambiguous date strings lacking timezone indicators", () => {
      // Date only
      expect(validateTimestampString("2026-10-20").allowed).toBe(false);
      // Local time without timezone offset (ambiguous across environments)
      expect(validateTimestampString("2026-10-20T14:30:00").allowed).toBe(false);
    });

    it("rejects impossible calendar dates fail-closed", () => {
      // Non-leap year Feb 29 (2026 is not a leap year)
      const resNonLeap = validateTimestampString("2026-02-29T10:00:00Z");
      expect(resNonLeap.allowed).toBe(false);
      expect(resNonLeap.reason).toContain("Invalid day");

      // Feb 30
      const resFeb30 = validateTimestampString("2026-02-30T10:00:00Z");
      expect(resFeb30.allowed).toBe(false);
      expect(resFeb30.reason).toContain("Invalid day");

      // April 31 (April has 30 days)
      const resApr31 = validateTimestampString("2026-04-31T10:00:00Z");
      expect(resApr31.allowed).toBe(false);
      expect(resApr31.reason).toContain("Invalid day");

      // June 31
      expect(validateTimestampString("2026-06-31T10:00:00Z").allowed).toBe(false);

      // Month 13
      const resM13 = validateTimestampString("2026-13-01T10:00:00Z");
      expect(resM13.allowed).toBe(false);

      // Month 00
      expect(validateTimestampString("2026-00-10T10:00:00Z").allowed).toBe(false);

      // Day 00
      expect(validateTimestampString("2026-01-00T10:00:00Z").allowed).toBe(false);

      // Day 32
      expect(validateTimestampString("2026-01-32T10:00:00Z").allowed).toBe(false);
    });

    it("rejects invalid time components", () => {
      // Hour 24
      expect(validateTimestampString("2026-10-20T24:00:00Z").allowed).toBe(false);
      // Hour 25
      expect(validateTimestampString("2026-10-20T25:00:00Z").allowed).toBe(false);
      // Minute 60
      expect(validateTimestampString("2026-10-20T12:60:00Z").allowed).toBe(false);
      // Second 60
      expect(validateTimestampString("2026-10-20T12:00:60Z").allowed).toBe(false);
    });

    it("rejects invalid timezone offsets", () => {
      // Offset hour 25
      expect(validateTimestampString("2026-10-20T10:00:00+25:00").allowed).toBe(false);
      // Offset minute 99
      expect(validateTimestampString("2026-10-20T10:00:00+05:99").allowed).toBe(false);
      // Offset minute 60
      expect(validateTimestampString("2026-10-20T10:00:00+05:60").allowed).toBe(false);
    });

    it("enforces timezone offset boundaries (-12:00 to +14:00) including boundary minutes", () => {
      // Exactly -12:00 is allowed
      const resMinus12 = validateTimestampString("2026-10-20T14:30:00-12:00");
      expect(resMinus12.allowed).toBe(true);
      expect(resMinus12.data).toBe("2026-10-21T02:30:00.000Z");

      // Beyond -12:00: -12:01 and -13:00 must be rejected
      const resMinus1201 = validateTimestampString("2026-10-20T14:30:00-12:01");
      expect(resMinus1201.allowed).toBe(false);
      expect(resMinus1201.reason).toContain("exceeds minimum UTC offset (-12:00)");

      const resMinus13 = validateTimestampString("2026-10-20T14:30:00-13:00");
      expect(resMinus13.allowed).toBe(false);
      expect(resMinus13.reason).toContain("exceeds minimum UTC offset (-12:00)");

      // Exactly +14:00 is allowed
      const resPlus14 = validateTimestampString("2026-10-20T14:30:00+14:00");
      expect(resPlus14.allowed).toBe(true);
      expect(resPlus14.data).toBe("2026-10-20T00:30:00.000Z");

      // Beyond +14:00: +14:01 and +15:00 must be rejected
      const resPlus1401 = validateTimestampString("2026-10-20T14:30:00+14:01");
      expect(resPlus1401.allowed).toBe(false);
      expect(resPlus1401.reason).toContain("exceeds maximum UTC offset (+14:00)");

      const resPlus15 = validateTimestampString("2026-10-20T10:00:00+15:00");
      expect(resPlus15.allowed).toBe(false);
      expect(resPlus15.reason).toContain("exceeds maximum UTC offset (+14:00)");
    });

    it("rejects invalid timestamp separators such as literal pipe character", () => {
      const resPipe = validateTimestampString("2026-10-20|14:30:00Z");
      expect(resPipe.allowed).toBe(false);
      expect(resPipe.reason).toContain("Timestamp must strictly match ISO 8601 format");
    });

    it("rejects malformed inputs and non-string types", () => {
      expect(validateTimestampString("").allowed).toBe(false);
      expect(validateTimestampString("   ").allowed).toBe(false);
      expect(validateTimestampString(null).allowed).toBe(false);
      expect(validateTimestampString(undefined).allowed).toBe(false);
      expect(validateTimestampString(1792486800000).allowed).toBe(false);
      expect(validateTimestampString({}).allowed).toBe(false);
      expect(validateTimestampString("2026-10-20T10:00:00Zextra").allowed).toBe(false);
      expect(validateTimestampString("prefix2026-10-20T10:00:00Z").allowed).toBe(false);
    });
  });

  describe("Integration & Store Compatibility", () => {
    let tempDir: string;
    let tempFile: string;
    let origStoragePath: string;
    const config = loadServerConfig({
      NODE_ENV: "test",
      PORT: "3001",
      HOST: "127.0.0.1",
      CLIENT_ORIGIN: "http://127.0.0.1:5173",
    });
    const app = createApp(config);

    beforeEach(() => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "timestamp-test-"));
      tempFile = path.join(tempDir, "productivity.json");
      origStoragePath = (defaultProductivityStore as unknown as { storagePath: string }).storagePath;
      (defaultProductivityStore as unknown as { storagePath: string }).storagePath = tempFile;
      defaultProductivityStore.reset();
    });

    afterEach(() => {
      (defaultProductivityStore as unknown as { storagePath: string }).storagePath = origStoragePath;
      defaultProductivityStore.reset();
      try {
        if (fs.existsSync(tempDir)) {
          fs.rmSync(tempDir, { recursive: true, force: true });
        }
      } catch {
        // ignore
      }
    });

    it("allows reminder creation with valid ISO timestamp", async () => {
      const validDue = new Date(Date.now() + 3600000).toISOString();
      const res = await request(app)
        .post("/api/productivity/reminders")
        .send({ title: "Valid Reminder", dueAt: validDue });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.reminder.dueAt).toBe(validDue);
    });

    it("allows reminder rescheduling with valid offset ISO timestamp", async () => {
      const initialDue = new Date(Date.now() + 3600000).toISOString();
      const createRes = await request(app)
        .post("/api/productivity/reminders")
        .send({ title: "Initial Reminder", dueAt: initialDue });

      const reminderId = createRes.body.reminder.id;

      // Reschedule with offset
      const newDue = "2026-12-25T18:00:00+05:30";
      const rescheduleRes = await request(app)
        .put(`/api/productivity/reminders/${reminderId}`)
        .send({ dueAt: newDue });

      expect(rescheduleRes.status).toBe(200);
      expect(rescheduleRes.body.reminder.dueAt).toBe("2026-12-25T12:30:00.000Z");
    });

    it("rejects reminder creation with non-ISO date string", async () => {
      const res = await request(app)
        .post("/api/productivity/reminders")
        .send({ title: "Bad Reminder", dueAt: "10/20/2026" });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain("Timestamp must strictly match ISO 8601 format");
    });

    it("rejects reminder creation with impossible calendar date", async () => {
      const res = await request(app)
        .post("/api/productivity/reminders")
        .send({ title: "Bad Calendar", dueAt: "2026-02-29T12:00:00Z" });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain("Invalid day");
    });

    it("rejects reminder rescheduling with invalid timezone offset", async () => {
      const initialDue = new Date(Date.now() + 3600000).toISOString();
      const createRes = await request(app)
        .post("/api/productivity/reminders")
        .send({ title: "Test Reminder", dueAt: initialDue });

      const reminderId = createRes.body.reminder.id;

      const res = await request(app)
        .put(`/api/productivity/reminders/${reminderId}`)
        .send({ dueAt: "2026-12-25T18:00:00+25:00" });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain("Invalid timezone offset");
    });

    it("validates task input dueDate with both YYYY-MM-DD and strict ISO timestamps", () => {
      // YYYY-MM-DD
      const dateRes = validateTaskInput({ title: "Task 1", dueDate: "2026-10-20" });
      expect(dateRes.allowed).toBe(true);
      expect(dateRes.data?.dueDate).toBe("2026-10-20");

      // ISO timestamp
      const tsRes = validateTaskInput({ title: "Task 2", dueDate: "2026-10-20T14:30:00Z" });
      expect(tsRes.allowed).toBe(true);
      expect(tsRes.data?.dueDate).toBe("2026-10-20T14:30:00.000Z");

      // Non-ISO / impossible date rejected
      const badRes = validateTaskInput({ title: "Task 3", dueDate: "2026-02-29T10:00:00Z" });
      expect(badRes.allowed).toBe(false);

      const nonIsoRes = validateTaskInput({ title: "Task 4", dueDate: "10/20/2026" });
      expect(nonIsoRes.allowed).toBe(false);
    });

    it("validates reminder inputs directly using validateReminderInput", () => {
      const valid = validateReminderInput({
        title: "Doctor Appointment",
        dueAt: "2026-10-20T14:30:00Z",
      });
      expect(valid.allowed).toBe(true);
      expect(valid.data?.dueAt).toBe("2026-10-20T14:30:00.000Z");

      const impossibleDate = validateReminderInput({
        title: "Bad Date",
        dueAt: "2026-02-29T10:00:00Z",
      });
      expect(impossibleDate.allowed).toBe(false);

      const nonIso = validateReminderInput({
        title: "Non ISO Date",
        dueAt: "10/20/2026",
      });
      expect(nonIso.allowed).toBe(false);
    });
  });
});
