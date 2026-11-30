import { BULLETS, FONTS, Settings, type CoverLetter, type ResolvedStyle, type ResumeStyle, type Job, type Paper, type Profile, type ResolvedLetter, type ResolvedResume, type ResumeLayout, type TailoredResume } from "./types";

const DEFAULTS = Settings.parse({});

/** What automatic tailoring may pick from: the profile without hidden entries and bullets. */
export function withoutHidden(profile: Profile): Profile {
  const shown = <T extends { rank: string }>(xs: T[]) => xs.filter((x) => x.rank !== "hidden");
  return {
    ...profile,
    experience: shown(profile.experience).map((e) => ({ ...e, bullets: shown(e.bullets) })),
    projects: shown(profile.projects).map((p) => ({ ...p, bullets: shown(p.bullets) })),
    education: shown(profile.education),
    extras: profile.extras.map((s) => ({ ...s, entries: shown(s.entries).map((e) => ({ ...e, bullets: shown(e.bullets) })) })),
  };
}

/** The profile as-is (minus hidden items), rendered as a resume. Also the starting point for manual tailoring. */
export function profileAsTailored(full: Profile): TailoredResume {
  const profile = withoutHidden(full);
  const cite = (bullets: { id: string; text: string }[]) => bullets.map((b) => ({ text: b.text, sourceIds: [b.id] }));
  return {
    summary: profile.summary,
    experience: profile.experience.map((e) => ({ sourceId: e.id, bullets: cite(e.bullets) })),
    projects: profile.projects.map((p) => ({ sourceId: p.id, bullets: cite(p.bullets) })),
    extras: profile.extras.flatMap((s) => s.entries.map((e) => ({ sourceId: e.id, bullets: cite(e.bullets) }))),
    educationIds: profile.education.map((e) => e.id),
    skills: profile.skills.map(({ category, items }) => ({ category, items })),
  };
}

export function resolveStyle(style: ResumeStyle): ResolvedStyle {
  const font = FONTS[style.font].family;
  return { ...style, font, headingFont: style.headingFont === "same" ? font : FONTS[style.headingFont].family, bullet: BULLETS[style.bullet] };
}

/**
 * A Typst (Rust) regex for what's bolded inside bullets: these terms as whole words, case as written,
 * longest first so "React Native" wins over "React"; and numbers (12, 1,300, 3.5x, 40%, $2M, 100+),
 * but not digits inside a word ("Wan2.1", "3D"). Rust regex can't look behind, so a number's match
 * starts with the character before it (or the start); the template prints that one plain (see bolded).
 */
export function boldPattern(terms: string[]): string {
  const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const word = (t: string) => `${/^\w/.test(t) ? "\\b" : ""}${esc(t)}${/\w$/.test(t) ? "\\b" : ""}`;
  // "C/C++" is also "C++", "HTML/CSS" also "HTML" and "CSS"; a one-letter part ("C", the "A" of "A/B testing") would bold too much.
  const parts = terms.flatMap((t) => [t, ...(t.includes("/") ? t.split("/").filter((p) => p.trim().length > 1) : [])]);
  const unique = [...new Set(parts.map((t) => t.trim()).filter(Boolean))].sort((a, b) => b.length - a.length);
  const number = String.raw`(?:^|[^\w.])\$?\d(?:[\d,]*\d)?(?:\.\d+)?(?:%|[xX×]\b|[kKMB]\b|\+|\b)`;
  return [...unique.map(word), number].join("|");
}

/** Join a tailored resume back onto the profile. Identity fields always come from the profile. */
export function resolveResume(profile: Profile, doc: TailoredResume, layout: ResumeLayout = DEFAULTS.resume): ResolvedResume {
  const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
  const exps = byId(profile.experience);
  const prjs = byId(profile.projects);
  const edus = byId(profile.education);
  const hidden = new Set<string>(layout.hide);
  return {
    sections: layout.order.filter((s) => !hidden.has(s)),
    paper: layout.paper,
    style: resolveStyle(layout.style),
    contact: profile.contact,
    summary: doc.summary,
    experience: doc.experience.flatMap(({ sourceId, bullets }) => {
      const e = exps.get(sourceId);
      if (!e) return [];
      const { company, title, url, location, start, end } = e;
      return [{ company, title, url, location, start, end, bullets: bullets.map((b) => b.text).filter(Boolean) }];
    }),
    projects: doc.projects.flatMap(({ sourceId, bullets }) => {
      const p = prjs.get(sourceId);
      return p ? [{ name: p.name, tech: p.tech, url: p.url, bullets: bullets.map((b) => b.text).filter(Boolean) }] : [];
    }),
    education: doc.educationIds.flatMap((id) => {
      const e = edus.get(id);
      if (!e) return [];
      const { id: _id, ...rest } = e;
      return [rest];
    }),
    skills: doc.skills.filter((s) => s.items.length),
    // Extra sections in profile order; a section with none of its entries on this resume is left off.
    extras: profile.extras.flatMap((section) => {
      const chosen = new Map(doc.extras.map((e) => [e.sourceId, e]));
      const entries = section.entries.flatMap((e) => {
        const t = chosen.get(e.id);
        if (!t) return [];
        const { title, org, location, start, end, url } = e;
        return [{ title, org, location, start, end, url, bullets: t.bullets.map((b) => b.text).filter(Boolean) }];
      });
      return entries.length ? [{ title: section.title, entries }] : [];
    }),
    bold: layout.style.boldTerms ? boldPattern([...profile.skills.flatMap((s) => s.items), ...profile.projects.flatMap((p) => p.tech)]) : null,
  };
}

/** The letter shares the resume's paper, font, accent and header. */
export function resolveLetter(profile: Profile, job: Pick<Job, "company" | "title">, letter: CoverLetter, layout: Pick<ResumeLayout, "paper" | "style"> = DEFAULTS.resume): ResolvedLetter {
  return {
    paper: layout.paper,
    style: resolveStyle(layout.style),
    contact: profile.contact,
    date: new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(new Date()),
    recipient: { company: job.company, title: job.title },
    greeting: letter.greeting,
    paragraphs: letter.paragraphs.filter((p) => p.trim()),
    closing: letter.closing,
  };
}
