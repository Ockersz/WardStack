import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ValidationError } from "./errors";
import { displayValue, fields, formToInput, inputValue, parseInput, statusLabel } from "./resource-kit";

const form = (entries: [string, string][]) => {
  const fd = new FormData();
  for (const [k, v] of entries) fd.append(k, v);
  return fd;
};

describe("formToInput", () => {
  const spec = { title: "text", count: "number", amount: "money", due: "date", paid: "boolean", status: "status", assigneeId: "assignee" } as const;

  it("reads every kind of field", () => {
    const input = formToInput(
      form([["title", "A"], ["count", "1,200"], ["amount", "$1,250.50"], ["due", "2026-03-01"], ["paid", "false"], ["paid", "true"], ["status", "sent"], ["assigneeId", "u1"]]),
      spec,
    );
    expect(input).toEqual({ title: "A", count: 1200, amount: 125050, due: "2026-03-01", paid: true, status: "sent", assigneeId: "u1" });
  });

  it("leaves out fields the form did not send (disabled inputs)", () => {
    expect(formToInput(form([["title", "A"]]), spec)).toEqual({ title: "A" });
  });

  it("an unticked checkbox is false; empty values are null", () => {
    expect(formToInput(form([["paid", "false"], ["count", ""], ["amount", ""], ["due", ""], ["assigneeId", ""]]), spec)).toEqual({
      paid: false,
      count: null,
      amount: null,
      due: null,
      assigneeId: null,
    });
  });

  it("turns malformed numbers into NaN, which the schema rejects", () => {
    const input = formToInput(form([["count", "12abc"], ["amount", "1.234"]]), spec);
    expect(input.count).toBeNaN();
    expect(input.amount).toBeNaN();
  });
});

describe("schemas", () => {
  const schema = z.strictObject({
    title: fields.text(),
    note: fields.optionalText().optional(),
    amount: fields.money(),
    status: fields.status(["draft", "sent"] as const).optional(),
  });

  it("parses valid input", () => {
    expect(parseInput(schema, { title: " A ", note: "", amount: 100, status: "sent" })).toEqual({ title: "A", note: null, amount: 100, status: "sent" });
  });

  it("rejects unknown fields, empty required text, NaN, negative money and unknown statuses", () => {
    for (const bad of [
      { title: "A", amount: 1, extra: 1 },
      { title: "", amount: 1 },
      { title: "A", amount: Number.NaN },
      { title: "A", amount: -1 },
      { title: "A", amount: 1, status: "paid" },
    ]) {
      expect(() => parseInput(schema, bad)).toThrow(ValidationError);
    }
  });

  it("names the field in the error", () => {
    try {
      parseInput(schema, { title: "", amount: 1 });
      expect.unreachable();
    } catch (e) {
      expect((e as ValidationError).fieldErrors).toEqual({ title: "Required" });
    }
  });
});

describe("display", () => {
  it("formats each kind", () => {
    expect(displayValue("money", 125050)).toBe("$1,250.50");
    expect(displayValue("number", 1200)).toBe("1,200");
    expect(displayValue("date", new Date("2026-03-01"))).toBe("Mar 1, 2026");
    expect(displayValue("boolean", false)).toBe("No");
    expect(displayValue("text", null)).toBe("—");
  });

  it("fills inputs", () => {
    expect(inputValue("money", 125050)).toBe("1250.50");
    expect(inputValue("date", new Date("2026-03-01"))).toBe("2026-03-01");
    expect(inputValue("text", null)).toBe("");
  });

  it("labels statuses", () => {
    expect(statusLabel("in_review")).toBe("In review");
  });
});
