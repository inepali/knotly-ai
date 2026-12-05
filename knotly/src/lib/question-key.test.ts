import { describe, expect, it } from "vitest";
import { questionKey } from "./question-key";

describe("questionKey", () => {
  it("groups the same question asked differently", () => {
    expect(questionKey("Do you travel?")).toBe(questionKey("  do you   TRAVEL "));
    expect(questionKey("Do you offer drone footage?")).toBe("do you offer drone footage");
  });

  it("keeps letters and numbers in any language", () => {
    expect(questionKey("¿Hacen bodas en 2027?")).toBe("hacen bodas en 2027");
  });
});
