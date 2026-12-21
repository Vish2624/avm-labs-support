import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeSamples, sampleForTest, sampleLabel, samplesFromVsoft } from "@/lib/ai-assistant/sample-guide";

test("a blood test uses the tube set on the website", () => {
  assert.equal(sampleForTest("XYZ", "Some Test", "Blood", "Heparin")?.tube, "Heparin");
  assert.equal(sampleLabel(sampleForTest("XYZ", "Some Test", "Blood", "Heparin")!), "Blood, Heparin tube (green top)");
});

test("without a tube from the website, the usual one by lab practice", () => {
  assert.equal(sampleForTest("XYZ", "Random Blood Sugar", "Blood", null)?.tube, "Fluoride");
  assert.equal(sampleForTest("XYZ", "Some Test", "Blood")?.tube, "Serum");
  assert.equal(sampleForTest("XYZ", "Some Test", "Blood", "Purple")?.tube, "Serum");
});

test("only blood has a tube", () => {
  assert.equal(sampleForTest("XYZ", "Urine Routine", "Urine", "EDTA")?.tube, null);
  assert.equal(sampleForTest("XYZ", "Some Test", null, "EDTA"), null);
});

test("samples merge by tube, blood tubes first", () => {
  const merged = mergeSamples([
    sampleForTest("U", "Urine Routine", "Urine")!,
    sampleForTest("A", "Test A", "Blood", "Heparin")!,
    sampleForTest("B", "Test B", "Blood", "EDTA")!,
    sampleForTest("C", "Test C", "Blood", "Heparin")!,
  ]);
  assert.deepEqual(
    merged.map((s) => [s.tube ?? s.specimen, s.tests]),
    [
      ["EDTA", ["Test B"]],
      ["Heparin", ["Test A", "Test C"]],
      ["Urine", ["Urine Routine"]],
    ]
  );
});

test("a VSoft sample type becomes the samples to collect, each part its own", () => {
  const simple = (sampleType: string) => samplesFromVsoft(sampleType, "Test X").map(sampleLabel);
  assert.deepEqual(simple("SERUM"), ["Blood, Serum tube (yellow/red top)"]);
  assert.deepEqual(simple("EDTA whole blood"), ["Blood, EDTA tube (purple top)"]);
  assert.deepEqual(simple("FASTING FLUORIDE"), ["Blood, Fluoride tube (grey top)"]);
  assert.deepEqual(simple("SODIUM HEPARIN"), ["Blood, Heparin tube (green top)"]);
  assert.deepEqual(simple("Citrate Plasma"), ["Blood, Citrate tube (blue top)"]);
  assert.deepEqual(simple("URINE"), ["Urine, sterile container"]);
  assert.deepEqual(simple("FFPE block"), ["FFPE block"]);
  assert.deepEqual(simple("SERUM + EDTA whole blood + URINE + FASTING FLUORIDE"), [
    "Blood, Serum tube (yellow/red top)",
    "Blood, EDTA tube (purple top)",
    "Urine, sterile container",
    "Blood, Fluoride tube (grey top)",
  ]);
  assert.deepEqual(samplesFromVsoft("SERUM", "Test X")[0].tests, ["Test X"]);
  assert.deepEqual(samplesFromVsoft(null, "Test X"), []);
  assert.deepEqual(samplesFromVsoft("  ", "Test X"), []);
});
