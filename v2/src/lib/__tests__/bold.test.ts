import { existsSync } from "fs";
import { describe, expect, it } from "vitest";

import { renderPdf } from "../render";
import { typstBin } from "../render/run";
import { boldPattern, profileAsTailored, resolveResume } from "../resolve";
import { Profile, Settings } from "../types";
import { profile } from "./fixture";

// JS regex reads these patterns the same way Typst's Rust regex does (ASCII words here). Like the
// template, a number's leading character (the one before it) isn't bolded.
const bolded = (terms: string[], text: string) =>
  (text.match(new RegExp(boldPattern(terms), "g")) ?? []).map((m) => (/^[^\w$]/.test(m) && /^[\d$]/.test(m.slice(1)) ? m.slice(1) : m));

describe("bold terms in bullets", () => {
  it("bolds skills as whole words, case as written, longest first", () => {
    expect(bolded(["React", "React Native", "Go", "C++", "C#", ".NET"], "Ported React Native and React apps to C++, C# and .NET; let's go")).toEqual(["React Native", "React", "C++", "C#", ".NET"]);
    expect(bolded(["Java"], "JavaScript, not Java")).toEqual(["Java"]);
    expect(bolded(["C/C++", "HTML/CSS", "A/B testing"], "C/C++ and C++ code, HTML and CSS, A/B testing, A team")).toEqual(["C/C++", "C++", "HTML", "CSS", "A/B testing"]);
  });

  it("bolds numbers with their unit, but not digits inside a word", () => {
    expect(bolded([], "Cut cost 77% ($6.33 to $1.45) for 1,300 users, 3.5x faster, $2M saved, 100+ tests")).toEqual(["77%", "$6.33", "$1.45", "1,300", "3.5x", "$2M", "100+"]);
    expect(bolded([], "Trained Wan2.1 in 3D on a 5-person team, 12, not 12, v2 or 45-60")).toEqual(["5", "12", "12", "45", "60"]);
  });

  it("is off unless Resume design turns it on, and then uses skills and project tech", () => {
    const layout = Settings.parse({}).resume;
    expect(resolveResume(profile, profileAsTailored(profile), layout).bold).toBeNull();
    const on = resolveResume(profile, profileAsTailored(profile), { ...layout, style: { ...layout.style, boldTerms: true } });
    expect(on.bold).toBe(boldPattern([...profile.skills.flatMap((s) => s.items), ...profile.projects.flatMap((p) => p.tech)]));
  });

  it.skipIf(!existsSync(typstBin()))("Typst accepts the pattern, symbols in skill names included", async () => {
    const layout = Settings.parse({}).resume;
    const p = Profile.parse({ ...profile, skills: [{ id: "s1", category: "Languages", items: ["C++", "C#", ".NET", "Node.js", "R&D", "A/B testing", "(weird) [skill] {x} $y ^z |w"] }] });
    const data = resolveResume(p, profileAsTailored(p), { ...layout, style: { ...layout.style, boldTerms: true } });
    const pdf = await renderPdf({ kind: "resume", data });
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
  }, 60_000);
});
