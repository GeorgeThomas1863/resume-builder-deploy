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

  it("keeps contact lines written above the name in the header, ahead of the ones below it", () => {
    expect(detectPersonalDetails("RESUME\njordan@example.test\nJordan Rivera\n555-010-9999\nSummary", [])).toEqual({
      name: "Jordan Rivera",
      contact: ["jordan@example.test", "555-010-9999"],
      otherContact: [],
    });
  });

  it("still reads contact under a job title when contact also sits above the name", () => {
    expect(detectPersonalDetails("jordan@example.test\nJordan Rivera\nSenior Data Analyst\n555-010-9999\nSummary", []).contact).toEqual(["jordan@example.test", "555-010-9999"]);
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

  it("hides a bare domain with a path anywhere in the body, but not a bare domain or a tool name", () => {
    const text = "Pat Lee\npat@example.test\nProjects\nSee patportfolio.dev/work. Wrote socket.io/docs examples for Acme.com";
    expect(maskPersonalDetails(text, detectPersonalDetails(text, [])).text).toBe("[NAME]\n[CONTACT_1]\nProjects\nSee [CONTACT_2]. Wrote socket.io/docs examples for Acme.com");
  });

  it("hides a full link or an email in the body once, not its domain again", () => {
    const text = "Pat Lee\nSummary\nDemo at https://patlee.dev/demo";
    expect(maskPersonalDetails(text, detectPersonalDetails(text, [])).placeholders).toEqual([
      { token: "[NAME]", value: "Pat Lee" },
      { token: "[LAST_NAME]", value: "Lee" },
      { token: "[CONTACT_1]", value: "https://patlee.dev/demo" },
    ]);
  });

  it("keeps the location when a job title sits between the name and the contact line", () => {
    expect(detectPersonalDetails("Jordan Rivera\nSenior Data Analyst\nAustin, TX | jordan@example.test\nSummary", []).contact).toEqual(["Austin, TX", "jordan@example.test"]);
  });

  it("splits contact items joined by a single space, as PDF text often has them", () => {
    expect(detectPersonalDetails("Pat Lee\nHickory, NC\nPat.Lee@example.test 555-010-9999 \nProfessional Summary", []).contact).toEqual(["Hickory, NC", "Pat.Lee@example.test", "555-010-9999"]);
    expect(detectPersonalDetails("Pat Lee\npat@example.test, 555-010-9999; linkedin.com/in/pat-lee\nSummary", []).contact).toEqual(["pat@example.test", "555-010-9999", "linkedin.com/in/pat-lee"]);
  });

  it("splits contact items joined by colons, dashes, slashes or other bullets, keeping a location among them", () => {
    const expected = ["Austin, TX", "pat@example.test", "555-010-9999"];
    for (const separator of [": ", " – ", " / ", " ● ", " ~ ", "  "]) {
      expect(detectPersonalDetails(`Pat Lee\nAustin, TX${separator}pat@example.test${separator}555-010-9999\nSummary`, []).contact).toEqual(expected);
    }
  });

  it("drops a label such as Tel. sitting between packed contact items", () => {
    expect(detectPersonalDetails("Pat Lee\npat@example.test Tel. 555-010-9999\nSummary", []).contact).toEqual(["pat@example.test", "555-010-9999"]);
  });

  it("masks a bare personal site packed after an email and phone", () => {
    const text = "Pat Lee\npat@example.test 555-010-9999 patlee.example.test\nSummary";
    expect(maskPersonalDetails(text, detectPersonalDetails(text, [])).text).not.toContain("patlee.example.test");
  });

  it("finds the name and contact when both sit on the first line", () => {
    expect(detectPersonalDetails("Pat Lee – Austin, TX – pat@example.test\nSummary", [])).toEqual({ name: "Pat Lee", contact: ["Austin, TX", "pat@example.test"], otherContact: [] });
    expect(detectPersonalDetails("Pat Lee | pat@example.test | 555-010-9999\nSummary", []).name).toBe("Pat Lee");
  });

  it("does not take letters after the name as contact", () => {
    expect(detectPersonalDetails("Pat Lee, MBA\npat@example.test\nSummary", [{ label: "PERSON", value: "Pat Lee", start: 0 }]).contact).toEqual(["pat@example.test"]);
  });

  it("hides international and local phone numbers, accented emails and header handles", () => {
    const text = "Pat Lee\némile@exämple.test | @patlee_dev | in/pat-lee\nSummary\nCall +44 20 7946 0123 or 020 7946 0124, or +33 1 23 45 67 89.";
    const masked = maskPersonalDetails(text, detectPersonalDetails(text, [])).text;
    for (const value of ["émile@exämple.test", "@patlee_dev", "in/pat-lee", "+44 20 7946 0123", "020 7946 0124", "+33 1 23 45 67 89"]) expect(masked).not.toContain(value);
  });

  it("leaves skills, job titles, degrees, dates and percentages visible to the AI", () => {
    const text = "Pat Lee, MBA\nSoftware Engineer, Backend\nNode.js | React.js | ASP.NET\npat@example.test\nSummary\nUsed Node.js and Socket.io. Grew revenue +20% from 01.2019-2021. Logged in daily.\nEducation: MBA";
    const masked = maskPersonalDetails(text, detectPersonalDetails(text, [])).text;
    for (const value of ["MBA", "Software Engineer, Backend", "Node.js", "React.js", "ASP.NET", "Socket.io", "+20%", "01.2019-2021", "Logged in"]) expect(masked).toContain(value);
  });

  it("accepts locations with accents and with a region and country, but not a job title with a comma", () => {
    expect(detectPersonalDetails("Pat Lee\nMünchen, Germany | Toronto, ON, Canada | pat@example.test\nSummary", []).contact).toEqual(["München, Germany", "Toronto, ON, Canada", "pat@example.test"]);
    expect(detectPersonalDetails("Pat Lee\nProduct Manager, Growth\npat@example.test\nSummary", []).contact).toEqual(["pat@example.test"]);
  });

  it("does not take a section heading or job title on the first line as the name, and drops a trailing Resume", () => {
    expect(detectPersonalDetails("Professional Summary\nNurse with 10 years of experience", []).name).toBe("");
    expect(detectPersonalDetails("Software Engineer\nBuilt services", []).name).toBe("");
    expect(detectPersonalDetails("Pat Lee Resume\npat@example.test", []).name).toBe("Pat Lee");
  });

  it("hides the header location once, leaving the same city visible in job lines", () => {
    const text = "Pat Lee\nAustin, TX | pat@example.test\nExperience\nSoftware Engineer, Dell, Austin, TX";
    expect(maskPersonalDetails(text, detectPersonalDetails(text, [])).text).toBe("[NAME]\n[CONTACT_1] | [CONTACT_2]\nExperience\nSoftware Engineer, Dell, Austin, TX");
  });

  it("drops credentials written after the name without a comma, and finds the name under a contact line", () => {
    expect(detectPersonalDetails("Pat Lee RN BSN\npat@example.test", []).name).toBe("Pat Lee");
    expect(detectPersonalDetails("pat@example.test | 555-010-9999\nPat Lee\nSummary", []).name).toBe("Pat Lee");
  });

  it("does not take a line holding words besides contact items as a contact line", () => {
    expect(detectPersonalDetails("Pat Lee\npat@example.test\nCall 555-010-9999 anytime\nSummary", []).contact).toEqual(["pat@example.test"]);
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
