import { describe, expect, it } from "vitest";
import { detectPersonalDetails, maskPersonalDetails, restorePersonalDetails } from "../../src/client/personal-details.ts";

const HEADER = "Jordan Rivera\nAustin, TX | (555) 010-4477 | jordan.rivera@example.com\nlinkedin.com/in/jordan-rivera\nSenior Data Analyst\nSummary";

describe("detecting personal details", () => {
  it("takes the name from the first line and contact items from the header lines under it", () => {
    expect(detectPersonalDetails(HEADER, [])).toEqual({
      name: "Jordan Rivera",
      contact: ["Austin, TX", "(555) 010-4477", "jordan.rivera@example.com", "linkedin.com/in/jordan-rivera"],
      otherContact: [],
    });
  });

  it("keeps labels written in the header, such as Email:", () => {
    expect(detectPersonalDetails("Pat Lee\nEmail: pat@example.test • Phone: 555-010-9999\nSummary", []).contact).toEqual(["Email: pat@example.test", "Phone: 555-010-9999"]);
  });

  it("accepts City ST without a comma only when ST is a US state code", () => {
    expect(detectPersonalDetails("Pat Lee\nAustin TX | pat@example.test\nSummary", []).contact).toEqual(["Austin TX", "pat@example.test"]);
    expect(detectPersonalDetails("Pat Lee\nSenior Analyst II\npat@example.test", []).contact).toEqual(["pat@example.test"]);
  });

  it("skips a RESUME title line above the name", () => {
    expect(detectPersonalDetails("RESUME\nJordan Rivera\njordan@example.test\nSummary", [])).toEqual({ name: "Jordan Rivera", contact: ["jordan@example.test"], otherContact: [] });
    expect(detectPersonalDetails("Résumé\nJordan Rivera\nSummary", []).name).toBe("Jordan Rivera");
  });

  it("takes a bare personal domain in the header as a contact item, so it is masked", () => {
    const text = "Jordan Rivera\njordanrivera.dev | jordan@example.test\nSummary\nSee jordanrivera.dev for work";
    const details = detectPersonalDetails(text, []);
    expect(details.contact).toEqual(["jordanrivera.dev", "jordan@example.test"]);
    expect(maskPersonalDetails(text, details).text).not.toContain("jordanrivera.dev");
  });

  it("does not treat a bare domain-like word in the body as contact", () => {
    expect(maskPersonalDetails("Pat Lee\nSummary\nBuilt APIs in Node.js", detectPersonalDetails("Pat Lee\nSummary\nBuilt APIs in Node.js", [])).text).toContain("Node.js");
  });

  it("keeps the location when a job title sits between the name and the contact line", () => {
    expect(detectPersonalDetails("Jordan Rivera\nSenior Data Analyst\nAustin, TX | jordan@example.test\nSummary", []).contact).toEqual(["Austin, TX", "jordan@example.test"]);
  });

  it("leaves the name empty when the first line does not look like a name, and collects contact matches anywhere", () => {
    expect(detectPersonalDetails("RESUME OF 2026 | pat@example.test\nWork history\nCall 555-010-9999", [])).toEqual({ name: "", contact: ["pat@example.test", "555-010-9999"], otherContact: [] });
  });
});

describe("detecting personal details with the model's matches", () => {
  it("takes the model's first person near the top, skipping a title line and letters after the name", () => {
    const text = "RESUME\nJordan Rivera, MBA\njordan@example.test\nSummary";
    const matches = [{ label: "PERSON" as const, value: "Jordan Rivera", start: 7 }, { label: "EMAIL" as const, value: "jordan@example.test", start: 26 }];
    expect(detectPersonalDetails(text, matches)).toEqual({ name: "Jordan Rivera", contact: ["jordan@example.test"], otherContact: ["jordan@example.test"] });
  });

  it("ignores a person the model finds far below the header", () => {
    const text = "Jordan Rivera\n" + "x".repeat(400) + " Maria Lopez";
    expect(detectPersonalDetails(text, [{ label: "PERSON", value: "Maria Lopez", start: 415 }]).name).toBe("Jordan Rivera");
  });

  it("accepts a header item the patterns miss when the model marks it as contact", () => {
    const text = "Jordan Rivera\nAustin TX | jordanrivera.dev\nSummary";
    const matches = [{ label: "ADDRESS" as const, value: "Austin TX", start: 14 }, { label: "URL" as const, value: "jordanrivera.dev", start: 26 }];
    expect(detectPersonalDetails(text, matches).contact).toEqual(["Austin TX", "jordanrivera.dev"]);
  });
});

describe("masking personal details", () => {
  const details = { name: "Jordan Rivera", contact: ["Austin, TX", "(555) 010-4477", "jordan.rivera@example.com", "linkedin.com/in/jordan-rivera"], otherContact: [] };

  it("replaces the name, last name and every contact item, in any letter case, with placeholders", () => {
    const text = `${HEADER}\nJORDAN RIVERA founded Rivera Analytics; portfolio at https://jordan.example.dev.`;
    const masked = maskPersonalDetails(text, details);
    expect(masked.text).toBe("[NAME]\n[CONTACT_1] | [CONTACT_2] | [CONTACT_3]\n[CONTACT_4]\nSenior Data Analyst\nSummary\n[NAME] founded [LAST_NAME] Analytics; portfolio at [CONTACT_5].");
    for (const value of ["Jordan", "Rivera", "555", "example"]) expect(masked.text).not.toContain(value);
  });

  it("also hides contact details the model found outside the header", () => {
    const masked = maskPersonalDetails("Sam Test\nSummary\nBased in Austin TX", { name: "Sam Test", contact: [], otherContact: ["Austin TX"] });
    expect(masked.text).toBe("[NAME]\nSummary\nBased in [CONTACT_1]");
  });

  it("only replaces the last name as a whole word", () => {
    expect(maskPersonalDetails("Sam Test\nTesting and test plans; Test Labs", { name: "Sam Test", contact: [], otherContact: [] }).text).toBe("[NAME]\nTesting and [LAST_NAME] plans; [LAST_NAME] Labs");
  });

  it("sends the text unchanged apart from contact matches when no name is given", () => {
    expect(maskPersonalDetails("Summary\nWrite to pat@example.test", { name: "", contact: [], otherContact: [] })).toEqual({
      text: "Summary\nWrite to [CONTACT_1]",
      placeholders: [{ token: "[CONTACT_1]", value: "pat@example.test" }],
    });
  });
});

describe("restoring personal details", () => {
  it("puts the original values back into every string of the AI's resume", () => {
    const { placeholders } = maskPersonalDetails(HEADER, { name: "Jordan Rivera", contact: ["jordan.rivera@example.com"], otherContact: [] });
    const resume = { summary: "[NAME] leads", experience: [{ company: "[LAST_NAME] Analytics", bullets: ["Reach [CONTACT_1]"] }], count: 3 };
    expect(restorePersonalDetails(resume, placeholders)).toEqual({ summary: "Jordan Rivera leads", experience: [{ company: "Rivera Analytics", bullets: ["Reach jordan.rivera@example.com"] }], count: 3 });
  });

  it("restores placeholders the AI wrote in a different case, without mixing up CONTACT_1 and CONTACT_10", () => {
    const placeholders = [{ token: "[NAME]", value: "Jordan Rivera" }, { token: "[CONTACT_1]", value: "a@example.test" }, { token: "[CONTACT_10]", value: "$5 site.dev" }];
    expect(restorePersonalDetails("[name] at [Contact_1] and [CONTACT_10]", placeholders)).toBe("Jordan Rivera at a@example.test and $5 site.dev");
  });
});
