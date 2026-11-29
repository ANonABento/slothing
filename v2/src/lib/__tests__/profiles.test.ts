import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import { setJobProfileAction } from "@/app/actions";
import { createJob, createProfile, deleteProfile, getDoc, getJob, getProfile, jobProfile, listProfiles, listVersions, migrate, profileId, saveProfile, setJobProfile } from "../db";
import { tailorJob } from "../tailor-job";
import { Profile } from "../types";
import { profile } from "./fixture";

const job = () => createJob({ company: "Globex", title: "Engineer", url: "", location: "", description: "TypeScript, GraphQL and CI." });

describe("profiles", () => {
  it("refuses to delete the last profile", () => {
    expect(listProfiles()).toHaveLength(1);
    expect(() => deleteProfile(listProfiles()[0].id)).toThrow(/at least one/);
  });

  it("a database from before profiles keeps its profile as the first one, Main; migrating twice changes nothing", async () => {
    const { default: Database } = await import("better-sqlite3");
    const old = new Database(":memory:");
    old.exec(`CREATE TABLE profile (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL, updated_at TEXT NOT NULL);
      INSERT INTO profile VALUES (1, '{"contact":{"name":"Ada"}}', '2026-01-01');
      CREATE TABLE jobs (id TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'saved', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE documents (id TEXT PRIMARY KEY, job_id TEXT NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL);`);
    migrate(old);
    migrate(old);
    expect(old.prepare("SELECT id, name, data FROM profiles").all()).toEqual([{ id: "main", name: "Main", data: '{"contact":{"name":"Ada"}}' }]);
    expect((old.prepare("PRAGMA table_info(jobs)").all() as { name: string }[]).map((c) => c.name)).toContain("profile_id");
  });

  it("an unknown or missing id falls back to the first profile", () => {
    saveProfile(profile);
    expect(profileId("nope")).toBe(listProfiles()[0].id);
    expect(getProfile(null).contact.name).toBe(profile.contact.name);
    expect(jobProfile({ profileId: "gone" }).contact.name).toBe(profile.contact.name);
  });

  it("each job tailors from its own profile", () => {
    const swe = createProfile("SWE", { ...profile, contact: { ...profile.contact, name: "Ada SWE" } });
    const id = job();
    expect(jobProfile(getJob(id)!).contact.name).toBe(profile.contact.name);
    setJobProfile(id, swe);
    expect(jobProfile(getJob(id)!).contact.name).toBe("Ada SWE");
    expect(() => setJobProfile(id, "nope")).toThrow(/doesn't exist/);
  });

  it("refuses to delete a profile a job uses, and deletes one no job uses", () => {
    const used = createProfile("Used");
    setJobProfile(job(), used);
    expect(() => deleteProfile(used)).toThrow(/1 job uses this profile/);
    const spare = createProfile("Spare");
    deleteProfile(spare);
    expect(listProfiles().some((p) => p.id === spare)).toBe(false);
  });

  it("moving a tailored job to another profile rebuilds its resume from that profile and keeps the old one in history", async () => {
    saveProfile(profile, listProfiles()[0].id);
    const id = job();
    await tailorJob(id, false);
    const other = createProfile("Other", { ...profile, experience: profile.experience.slice(0, 1).map((e) => ({ ...e, id: "exp_other" })) });
    expect(await setJobProfileAction(id, other)).toEqual({ ok: true });
    expect(getJob(id)!.profileId).toBe(other);
    expect(getDoc(id, "resume")!.data.experience.map((e) => e.sourceId)).toEqual(["exp_other"]);
    expect(listVersions(id, "resume").length).toBe(2);
  });

  it("if the resume can't be rebuilt from the new profile, the job keeps its old one", async () => {
    const id = job();
    await tailorJob(id, false);
    const empty = createProfile("Empty", Profile.parse({}));
    const res = await setJobProfileAction(id, empty);
    expect(res).toMatchObject({ ok: false, error: expect.stringMatching(/profile is empty/) });
    expect(getJob(id)!.profileId).toBeNull();
  });
});
