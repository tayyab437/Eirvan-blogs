import { ArticleInteractiveTool } from '../types/blog';

export type IeltsTestType = 'academic' | 'general-training';
export type IeltsInputMode = 'raw' | 'band';

export interface IeltsCalculatorInput {
  mode: IeltsInputMode;
  testType: IeltsTestType;
  listening: number;
  reading: number;
  writing: number;
  speaking: number;
  targetOverall?: number;
  targetMinimumSkill?: number;
}

export interface IeltsCalculatorResult {
  listeningBand: number;
  readingBand: number;
  writingBand: number;
  speakingBand: number;
  arithmeticMean: number;
  overallBand: number;
  roundingRule: string;
  cefrLevel: string;
  meetsTarget: boolean | null;
  targetGapSummary: string | null;
  disclaimer: string;
}

const VALID_BANDS_HALF_STEP = [
  0, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9
];

/**
 * Illustrative IELTS Listening raw score (/40) -> band table.
 * Based on publicly documented British Council / IDP benchmark equivalents;
 * individual official test forms may vary by ~1 mark due to test equating.
 */
const LISTENING_RAW_TABLE: ReadonlyArray<{ min: number; max: number; band: number }> = [
  { min: 39, max: 40, band: 9.0 },
  { min: 37, max: 38, band: 8.5 },
  { min: 35, max: 36, band: 8.0 },
  { min: 32, max: 34, band: 7.5 },
  { min: 30, max: 31, band: 7.0 },
  { min: 26, max: 29, band: 6.5 },
  { min: 23, max: 25, band: 6.0 },
  { min: 18, max: 22, band: 5.5 },
  { min: 16, max: 17, band: 5.0 },
  { min: 13, max: 15, band: 4.5 },
  { min: 11, max: 12, band: 4.0 },
  { min: 8, max: 10, band: 3.5 },
  { min: 6, max: 7, band: 3.0 },
  { min: 4, max: 5, band: 2.5 },
  { min: 2, max: 3, band: 2.0 },
  { min: 1, max: 1, band: 1.0 },
  { min: 0, max: 0, band: 0.0 }
];

const ACADEMIC_READING_RAW_TABLE: ReadonlyArray<{ min: number; max: number; band: number }> = [
  { min: 39, max: 40, band: 9.0 },
  { min: 37, max: 38, band: 8.5 },
  { min: 35, max: 36, band: 8.0 },
  { min: 33, max: 34, band: 7.5 },
  { min: 30, max: 32, band: 7.0 },
  { min: 27, max: 29, band: 6.5 },
  { min: 23, max: 26, band: 6.0 },
  { min: 19, max: 22, band: 5.5 },
  { min: 15, max: 18, band: 5.0 },
  { min: 13, max: 14, band: 4.5 },
  { min: 10, max: 12, band: 4.0 },
  { min: 8, max: 9, band: 3.5 },
  { min: 6, max: 7, band: 3.0 },
  { min: 4, max: 5, band: 2.5 },
  { min: 2, max: 3, band: 2.0 },
  { min: 1, max: 1, band: 1.0 },
  { min: 0, max: 0, band: 0.0 }
];

const GENERAL_READING_RAW_TABLE: ReadonlyArray<{ min: number; max: number; band: number }> = [
  { min: 40, max: 40, band: 9.0 },
  { min: 39, max: 39, band: 8.5 },
  { min: 37, max: 38, band: 8.0 },
  { min: 36, max: 36, band: 7.5 },
  { min: 34, max: 35, band: 7.0 },
  { min: 32, max: 33, band: 6.5 },
  { min: 30, max: 31, band: 6.0 },
  { min: 27, max: 29, band: 5.5 },
  { min: 23, max: 26, band: 5.0 },
  { min: 19, max: 22, band: 4.5 },
  { min: 15, max: 18, band: 4.0 },
  { min: 12, max: 14, band: 3.5 },
  { min: 9, max: 11, band: 3.0 },
  { min: 6, max: 8, band: 2.5 },
  { min: 3, max: 5, band: 2.0 },
  { min: 1, max: 2, band: 1.0 },
  { min: 0, max: 0, band: 0.0 }
];

export const IELTS_CALCULATOR_DISCLAIMER =
  'Planning Estimate Only — Not Affiliated With or Endorsed by IELTS Partners: Official raw-to-band thresholds can shift slightly between exam versions via equating. Always rely on your official Test Report Form and confirm exact admission or visa minimums with your institution.';

export function clampRawIeltsScore(raw: number): number {
  if (!Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(40, Math.round(raw)));
}

export function normalizeHalfStepBand(band: number): number {
  if (!Number.isFinite(band)) return 0;
  const clamped = Math.max(0, Math.min(9, band));
  const rounded = Math.round(clamped * 2) / 2;
  if (rounded > 0 && rounded < 1) return 1.0;
  return VALID_BANDS_HALF_STEP.includes(rounded) ? rounded : Math.min(9, Math.max(0, rounded));
}

function lookupRawScore(
  raw: number,
  table: ReadonlyArray<{ min: number; max: number; band: number }>
): number {
  const safeRaw = clampRawIeltsScore(raw);
  const hit = table.find(row => safeRaw >= row.min && safeRaw <= row.max);
  return hit ? hit.band : 0.0;
}

export function rawScoreToBandListening(raw: number): number {
  return lookupRawScore(raw, LISTENING_RAW_TABLE);
}

export function rawScoreToBandReading(raw: number, testType: IeltsTestType): number {
  return lookupRawScore(
    raw,
    testType === 'general-training' ? GENERAL_READING_RAW_TABLE : ACADEMIC_READING_RAW_TABLE
  );
}

export function roundIeltsOverallBand(average: number): { overall: number; roundingRule: string } {
  const clamped = Math.max(0, Math.min(9, Number.isFinite(average) ? average : 0));
  const eighths = Math.round(clamped * 8);
  const whole = Math.floor(eighths / 8);
  const rem = eighths % 8;

  let overall: number;
  let roundingRule: string;

  if (rem === 0) {
    overall = whole;
    roundingRule = 'Exact whole band (no rounding required).';
  } else if (rem === 1) {
    overall = whole;
    roundingRule = 'Average ends in .125 — rounds down to the nearest whole band (.0).';
  } else if (rem === 2) {
    overall = whole + 0.5;
    roundingRule = 'Average ends in .25 — IELTS rounding rules round UP to the next half band (.5).';
  } else if (rem === 3) {
    overall = whole + 0.5;
    roundingRule = 'Average ends in .375 — rounds up to the nearest half band (.5).';
  } else if (rem === 4) {
    overall = whole + 0.5;
    roundingRule = 'Exact half band (no rounding required).';
  } else if (rem === 5) {
    overall = whole + 0.5;
    roundingRule = 'Average ends in .625 — rounds down to the nearest half band (.5).';
  } else if (rem === 6) {
    overall = whole + 1.0;
    roundingRule = 'Average ends in .75 — IELTS rounding rules round UP to the next whole band.';
  } else {
    overall = whole + 1.0;
    roundingRule = 'Average ends in .875 — rounds up to the next whole band.';
  }

  overall = Math.min(9.0, Math.max(0.0, overall));
  return { overall, roundingRule };
}

export function getCefrLabelForBand(overallBand: number): string {
  if (overallBand >= 8.5) return 'C2 — Proficient / Expert User';
  if (overallBand >= 7.0) return 'C1 — Operational Proficiency';
  if (overallBand >= 5.5) return 'B2 — Independent / Modest-Competent User';
  if (overallBand >= 4.0) return 'B1 — Limited User';
  if (overallBand >= 3.0) return 'A2 — Extremely Limited User';
  return 'Pre-A2 — Non / Intermittent User';
}

export function calculateIeltsResult(input: IeltsCalculatorInput): IeltsCalculatorResult {
  const listeningBand =
    input.mode === 'raw'
      ? rawScoreToBandListening(input.listening)
      : normalizeHalfStepBand(input.listening);
  const readingBand =
    input.mode === 'raw'
      ? rawScoreToBandReading(input.reading, input.testType)
      : normalizeHalfStepBand(input.reading);
  const writingBand = normalizeHalfStepBand(input.writing);
  const speakingBand = normalizeHalfStepBand(input.speaking);

  const arithmeticMean = Number(
    ((listeningBand + readingBand + writingBand + speakingBand) / 4).toFixed(3)
  );
  const { overall, roundingRule } = roundIeltsOverallBand(arithmeticMean);
  const cefrLevel = getCefrLabelForBand(overall);

  let meetsTarget: boolean | null = null;
  let targetGapSummary: string | null = null;

  if (typeof input.targetOverall === 'number' && Number.isFinite(input.targetOverall) && input.targetOverall > 0) {
    const reqOverall = normalizeHalfStepBand(input.targetOverall);
    const reqMin =
      typeof input.targetMinimumSkill === 'number' && Number.isFinite(input.targetMinimumSkill)
        ? normalizeHalfStepBand(input.targetMinimumSkill)
        : 0;

    const minSkill = Math.min(listeningBand, readingBand, writingBand, speakingBand);
    const overallOk = overall >= reqOverall;
    const minOk = minSkill >= reqMin;
    meetsTarget = overallOk && minOk;

    if (meetsTarget) {
      targetGapSummary = `Meets target Overall ${reqOverall.toFixed(1)}${reqMin > 0 ? ` and minimum ${reqMin.toFixed(1)} per skill` : ''}.`;
    } else {
      const notes: string[] = [];
      if (!overallOk) {
        notes.push(`Overall is ${(reqOverall - overall).toFixed(1)} below target ${reqOverall.toFixed(1)}`);
      }
      if (!minOk) {
        notes.push(`Lowest skill (${minSkill.toFixed(1)}) is below minimum ${reqMin.toFixed(1)}`);
      }
      targetGapSummary = `${notes.join('; ')}.`;
    }
  }

  return {
    listeningBand,
    readingBand,
    writingBand,
    speakingBand,
    arithmeticMean,
    overallBand: overall,
    roundingRule,
    cefrLevel,
    meetsTarget,
    targetGapSummary,
    disclaimer: IELTS_CALCULATOR_DISCLAIMER
  };
}

export function createIeltsCalculatorTool(): ArticleInteractiveTool {
  const html = `
<section class="eirvan-ielts-calc" aria-labelledby="ielts-calc-heading">
  <header class="calc-head">
    <div>
      <p class="calc-eyebrow">Interactive Planning Estimator</p>
      <h2 id="ielts-calc-heading">IELTS Band Score Calculator</h2>
    </div>
    <button type="button" id="ielts-reset-btn" class="calc-reset-btn">Reset</button>
  </header>

  <div class="calc-toggles" role="group" aria-label="Calculator mode and test module">
    <div class="toggle-group">
      <span class="field-label">Input Mode</span>
      <div class="segmented" role="tablist" aria-label="Score input mode">
        <button type="button" class="seg-btn active" data-mode="raw" aria-pressed="true">Raw Score (/40)</button>
        <button type="button" class="seg-btn" data-mode="band" aria-pressed="false">Component Bands (0–9)</button>
      </div>
      <p class="toggle-help" id="help-mode">Enter raw /40 answers for Listening &amp; Reading, plus 0.5-step bands for Writing &amp; Speaking.</p>
    </div>
    <div class="toggle-group" id="module-group">
      <span class="field-label">Reading Conversion Table</span>
      <div class="segmented" role="tablist" aria-label="IELTS reading module type">
        <button type="button" class="seg-btn active" data-module="academic" aria-pressed="true">Academic Reading</button>
        <button type="button" class="seg-btn" data-module="general-training" aria-pressed="false">General Training</button>
      </div>
      <p class="toggle-help" id="help-module">Listening uses the same table for both modules; only Reading raw thresholds differ.</p>
    </div>
  </div>

  <div class="inputs-grid">
    <div class="input-card" id="card-listening">
      <label for="inp-listening" id="lbl-listening">Listening Raw Score (0–40 correct)</label>
      <div class="input-row">
        <input id="inp-listening" type="number" min="0" max="40" step="1" value="32" inputmode="decimal" />
        <span class="band-chip" id="chip-listening">Band 7.5</span>
      </div>
      <p class="hint" id="hint-listening">32/40 converts to Band 7.5 (identical for Academic &amp; GT)</p>
    </div>

    <div class="input-card" id="card-reading">
      <label for="inp-reading" id="lbl-reading">Academic Reading Raw Score (0–40 correct)</label>
      <div class="input-row">
        <input id="inp-reading" type="number" min="0" max="40" step="1" value="30" inputmode="decimal" />
        <span class="band-chip" id="chip-reading">Band 7.0</span>
      </div>
      <p class="hint" id="hint-reading">Academic 30/40 converts to Band 7.0</p>
    </div>

    <div class="input-card" id="card-writing">
      <label for="inp-writing">Writing Component Band (0.0 or 1.0–9.0)</label>
      <div class="input-row">
        <input id="inp-writing" type="number" min="0" max="9" step="0.5" value="6.5" inputmode="decimal" />
        <span class="band-chip" id="chip-writing">Band 6.5</span>
      </div>
      <p class="hint" id="hint-writing">Examiner-scored in 0.5-band increments (no /40 raw score)</p>
    </div>

    <div class="input-card" id="card-speaking">
      <label for="inp-speaking">Speaking Component Band (0.0 or 1.0–9.0)</label>
      <div class="input-row">
        <input id="inp-speaking" type="number" min="0" max="9" step="0.5" value="7.0" inputmode="decimal" />
        <span class="band-chip" id="chip-speaking">Band 7.0</span>
      </div>
      <p class="hint" id="hint-speaking">Examiner-scored in 0.5-band increments (no /40 raw score)</p>
    </div>
  </div>

  <p class="input-feedback" id="out-input-feedback" role="alert" hidden></p>

  <div class="target-panel">
    <label for="inp-target">Compare against an illustrative target requirement (optional)</label>
    <select id="inp-target">
      <option value="none">No benchmark selected</option>
      <option value="uk-student">UK University Degree Entry (typical Overall 6.5, min 6.0 each)</option>
      <option value="canada-clb7">Canada Express Entry CLB 7 baseline (min 6.0 in all 4 skills)</option>
      <option value="canada-clb9">Canada Express Entry CLB 9 tier (L 8.0, R/W/S min 7.0 each)</option>
      <option value="aus-proficient">Australia Skilled Migration Proficient English (min 7.0 in all 4 skills)</option>
    </select>
    <p class="target-explain">Most institutions verify <strong>both</strong> your rounded Overall band and minimum component floors (e.g., L 7.0, R 7.0, W 6.5, S 6.5 averages 6.75 &rarr; Overall 7.0, yet still misses a 7.0 per-skill rule).</p>
  </div>

  <div class="results-panel" aria-live="polite">
    <div class="overall-box">
      <span class="result-eyebrow">Estimated Overall Band</span>
      <div class="overall-score" id="out-overall">7.0</div>
      <span class="cefr-tag" id="out-cefr">C1 — Operational Proficiency</span>
    </div>
    <div class="breakdown-box">
      <div class="mean-line">
        <span>4-Skill Mean:</span>
        <strong id="out-mean">7.000</strong>
        <span class="round-guide">(.25 &rarr; .5, .75 &rarr; next whole band)</span>
      </div>
      <p class="rounding-note" id="out-rounding">Exact whole band (no rounding required).</p>
      <p class="target-status" id="out-target" hidden></p>
    </div>
  </div>

  <p class="calc-disclaimer">
    <strong>Estimated Planning Tool — Independent Guide:</strong> Official Listening and Reading raw-to-band thresholds can shift slightly across IELTS exam editions due to statistical equating. Confirm your official scores on your Test Report Form and verify current institutional or visa thresholds directly with the receiving authority.
  </p>
</section>
`.trim();

  const css = `
.eirvan-ielts-calc, .eirvan-ielts-calc * {
  box-sizing: border-box;
}
.eirvan-ielts-calc {
  background: #ffffff;
  border: 1px solid #d6d3d1;
  border-radius: 16px;
  padding: 20px;
  color: #1c1917;
  max-width: 100%;
  overflow-x: hidden;
}
.calc-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  flex-wrap: wrap;
  border-bottom: 1px solid #e7e5e4;
  padding-bottom: 14px;
  margin-bottom: 16px;
}
.calc-eyebrow {
  margin: 0 0 4px 0;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #1e3a8a;
}
.calc-head h2 {
  margin: 0;
  font-family: Georgia, "Times New Roman", serif;
  font-size: 22px;
  line-height: 1.25;
  color: #1c1917;
}
.calc-reset-btn {
  border: 1px solid #d6d3d1;
  background: #fafaf9;
  color: #44403c;
  font-size: 12px;
  font-weight: 600;
  padding: 6px 12px;
  border-radius: 8px;
  cursor: pointer;
}
.calc-reset-btn:hover { background: #f5f5f4; color: #1c1917; }
.calc-toggles {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
  gap: 12px;
  margin-bottom: 16px;
}
.toggle-group { min-width: 0; }
.toggle-group.is-muted .segmented { opacity: 0.65; }
.field-label {
  display: block;
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: #57534e;
  margin-bottom: 6px;
}
.segmented {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  background: #f5f5f4;
  padding: 4px;
  border-radius: 10px;
  border: 1px solid #e7e5e4;
}
.seg-btn {
  flex: 1 1 110px;
  border: none;
  background: transparent;
  color: #44403c;
  font-size: 12px;
  font-weight: 600;
  padding: 7px 10px;
  border-radius: 7px;
  cursor: pointer;
  text-align: center;
}
.seg-btn.active {
  background: #1c1917;
  color: #ffffff;
}
.toggle-help {
  margin: 6px 0 0 0;
  font-size: 11px;
  line-height: 1.4;
  color: #57534e;
}
.inputs-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(205px, 1fr));
  gap: 12px;
  margin-bottom: 12px;
}
.input-card {
  background: #faf9f6;
  border: 1px solid #e7e5e4;
  border-radius: 12px;
  padding: 12px;
  min-width: 0;
}
.input-card.has-warning {
  border-color: #f59e0b;
  background: #fffbeb;
}
.input-card label {
  display: block;
  font-size: 12px;
  font-weight: 600;
  color: #292524;
  margin-bottom: 8px;
}
.input-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.input-row input {
  width: 92px;
  max-width: 100%;
  padding: 7px 10px;
  border: 1px solid #d6d3d1;
  border-radius: 8px;
  background: #ffffff;
  color: #1c1917;
  font-size: 15px;
  font-weight: 700;
}
.band-chip {
  font-size: 12px;
  font-weight: 700;
  color: #1e3a8a;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  border-radius: 8px;
  padding: 5px 9px;
}
.hint {
  margin: 6px 0 0 0;
  font-size: 11px;
  line-height: 1.35;
  color: #57534e;
}
.input-feedback {
  margin: 0 0 14px 0;
  padding: 9px 12px;
  border-radius: 10px;
  background: #fffbeb;
  border: 1px solid #fde68a;
  color: #92400e;
  font-size: 12px;
  line-height: 1.45;
  font-weight: 500;
}
.target-panel {
  margin-bottom: 16px;
}
.target-panel label {
  display: block;
  font-size: 12px;
  font-weight: 600;
  color: #44403c;
  margin-bottom: 6px;
}
.target-panel select {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid #d6d3d1;
  border-radius: 8px;
  background: #ffffff;
  font-size: 13px;
  color: #1c1917;
}
.target-explain {
  margin: 6px 0 0 0;
  font-size: 11px;
  line-height: 1.45;
  color: #57534e;
}
.results-panel {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
  background: #faf9f6;
  border: 1px solid #d6d3d1;
  border-radius: 12px;
  padding: 16px;
  margin-bottom: 12px;
}
.overall-box {
  min-width: 160px;
}
.result-eyebrow {
  display: block;
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: #57534e;
}
.overall-score {
  font-family: Georgia, "Times New Roman", serif;
  font-size: 38px;
  font-weight: 700;
  line-height: 1.1;
  color: #1e3a8a;
  margin: 4px 0;
}
.cefr-tag {
  display: inline-block;
  font-size: 11px;
  font-weight: 600;
  color: #065f46;
  background: #ecfdf5;
  border: 1px solid #a7f3d0;
  padding: 3px 8px;
  border-radius: 6px;
}
.breakdown-box {
  flex: 1;
  min-width: 200px;
}
.mean-line {
  font-size: 13px;
  color: #292524;
  margin-bottom: 4px;
}
.round-guide {
  font-size: 11px;
  color: #57534e;
}
.rounding-note {
  margin: 0;
  font-size: 12px;
  color: #44403c;
}
.target-status {
  margin: 8px 0 0 0;
  padding: 7px 10px;
  border-radius: 8px;
  font-size: 12px;
  line-height: 1.4;
  font-weight: 600;
}
.target-status.pass {
  background: #ecfdf5;
  color: #065f46;
  border: 1px solid #a7f3d0;
}
.target-status.miss {
  background: #fffbeb;
  color: #92400e;
  border: 1px solid #fde68a;
}
.calc-disclaimer {
  margin: 0;
  font-size: 11px;
  line-height: 1.45;
  color: #57534e;
}
@media (max-width: 480px) {
  .eirvan-ielts-calc { padding: 14px; }
  .calc-head h2 { font-size: 19px; }
  .calc-toggles, .inputs-grid { grid-template-columns: 1fr; }
}
`.trim();

  const js = `
var mode = 'raw';
var moduleType = 'academic';

var LISTENING_TABLE = [
  [39,40,9.0],[37,38,8.5],[35,36,8.0],[32,34,7.5],[30,31,7.0],
  [26,29,6.5],[23,25,6.0],[18,22,5.5],[16,17,5.0],[13,15,4.5],
  [11,12,4.0],[8,10,3.5],[6,7,3.0],[4,5,2.5],[2,3,2.0],[1,1,1.0],[0,0,0.0]
];
var READING_AC_TABLE = [
  [39,40,9.0],[37,38,8.5],[35,36,8.0],[33,34,7.5],[30,32,7.0],
  [27,29,6.5],[23,26,6.0],[19,22,5.5],[15,18,5.0],[13,14,4.5],
  [10,12,4.0],[8,9,3.5],[6,7,3.0],[4,5,2.5],[2,3,2.0],[1,1,1.0],[0,0,0.0]
];
var READING_GT_TABLE = [
  [40,40,9.0],[39,39,8.5],[37,38,8.0],[36,36,7.5],[34,35,7.0],
  [32,33,6.5],[30,31,6.0],[27,29,5.5],[23,26,5.0],[19,22,4.5],
  [15,18,4.0],[12,14,3.5],[9,11,3.0],[6,8,2.5],[3,5,2.0],[1,2,1.0],[0,0,0.0]
];

function validateRaw(rawStr, label) {
  var trimmed = String(rawStr == null ? '' : rawStr).trim();
  if (trimmed === '') {
    return { val: 0, note: label + ': blank input treated as 0/40.' };
  }
  var n = Number(trimmed);
  if (!isFinite(n)) {
    return { val: 0, note: label + ': invalid number treated as 0/40.' };
  }
  var rounded = Math.round(n);
  if (n < 0 || n > 40) {
    var clamped = Math.max(0, Math.min(40, rounded));
    return { val: clamped, note: label + ': valid raw scores are 0–40 (adjusted ' + n + ' to ' + clamped + '/40).' };
  }
  if (Math.abs(n - rounded) > 0.001) {
    return { val: rounded, note: label + ': raw scores must be whole integers (rounded ' + n + ' to ' + rounded + '/40).' };
  }
  return { val: rounded, note: '' };
}

function validateBand(rawStr, label) {
  var trimmed = String(rawStr == null ? '' : rawStr).trim();
  if (trimmed === '') {
    return { val: 0, note: label + ': blank input treated as 0.0 (Did not attempt).' };
  }
  var n = Number(trimmed);
  if (!isFinite(n)) {
    return { val: 0, note: label + ': invalid band treated as 0.0.' };
  }
  var c = Math.max(0, Math.min(9, n));
  var r = Math.round(c * 2) / 2;
  if (r > 0 && r < 1) r = 1.0;
  if (n < 0 || n > 9) {
    return { val: r, note: label + ': bands range from 0.0 or 1.0–9.0 (adjusted ' + n + ' to ' + r.toFixed(1) + ').' };
  }
  if (Math.abs(n - 0.5) < 0.01) {
    return { val: 1.0, note: label + ': Band 0.5 is not awarded by IELTS (adjusted to minimum Band 1.0 or use 0.0).' };
  }
  if (Math.abs(n - r) > 0.001) {
    return { val: r, note: label + ': component bands step by 0.5 (adjusted ' + n + ' to ' + r.toFixed(1) + ').' };
  }
  return { val: r, note: '' };
}

function lookup(safeRaw, table) {
  for (var i = 0; i < table.length; i++) {
    if (safeRaw >= table[i][0] && safeRaw <= table[i][1]) return table[i][2];
  }
  return 0.0;
}

function roundOverall(avg) {
  var eighths = Math.round(Math.max(0, Math.min(9, avg)) * 8);
  var whole = Math.floor(eighths / 8);
  var rem = eighths % 8;
  var overall = whole;
  var rule = 'Exact whole band (no rounding required).';
  if (rem === 1) { overall = whole; rule = 'Average ends in .125 — rounds down to ' + overall.toFixed(1) + '.'; }
  else if (rem === 2) { overall = whole + 0.5; rule = 'Average ends in .25 — IELTS rounding rules round UP to ' + overall.toFixed(1) + '.'; }
  else if (rem === 3) { overall = whole + 0.5; rule = 'Average ends in .375 — rounds up to ' + overall.toFixed(1) + '.'; }
  else if (rem === 4) { overall = whole + 0.5; rule = 'Exact half band (no rounding required).'; }
  else if (rem === 5) { overall = whole + 0.5; rule = 'Average ends in .625 — rounds down to ' + overall.toFixed(1) + '.'; }
  else if (rem === 6) { overall = whole + 1.0; rule = 'Average ends in .75 — IELTS rounding rules round UP to ' + overall.toFixed(1) + '.'; }
  else if (rem === 7) { overall = whole + 1.0; rule = 'Average ends in .875 — rounds up to ' + overall.toFixed(1) + '.'; }
  return { overall: Math.min(9.0, Math.max(0.0, overall)), rule: rule };
}

function cefrLabel(b) {
  if (b >= 8.5) return 'C2 — Proficient / Expert User';
  if (b >= 7.0) return 'C1 — Operational Proficiency';
  if (b >= 5.5) return 'B2 — Independent User';
  if (b >= 4.0) return 'B1 — Limited User';
  if (b >= 3.0) return 'A2 — Extremely Limited User';
  return 'Pre-A2 — Non / Intermittent User';
}

var inpL = document.getElementById('inp-listening');
var inpR = document.getElementById('inp-reading');
var inpW = document.getElementById('inp-writing');
var inpS = document.getElementById('inp-speaking');
var inpTarget = document.getElementById('inp-target');
var moduleGroup = document.getElementById('module-group');

function syncInputAttributes() {
  var lblL = document.getElementById('lbl-listening');
  var lblR = document.getElementById('lbl-reading');
  var helpMode = document.getElementById('help-mode');
  var helpMod = document.getElementById('help-module');
  var modName = moduleType === 'general-training' ? 'General Training Reading' : 'Academic Reading';
  if (mode === 'raw') {
    lblL.textContent = 'Listening Raw Score (0–40 correct)';
    lblR.textContent = modName + ' Raw Score (0–40 correct)';
    inpL.min = '0'; inpL.max = '40'; inpL.step = '1';
    inpR.min = '0'; inpR.max = '40'; inpR.step = '1';
    moduleGroup.classList.remove('is-muted');
    helpMode.textContent = 'Enter raw /40 answers for Listening & Reading, plus 0.5-step bands for Writing & Speaking.';
    helpMod.textContent = 'Listening is identical across modules; Academic vs General Training changes Reading raw thresholds.';
  } else {
    lblL.textContent = 'Listening Component Band (0.0 or 1.0–9.0)';
    lblR.textContent = 'Reading Component Band (0.0 or 1.0–9.0)';
    inpL.min = '0'; inpL.max = '9'; inpL.step = '0.5';
    inpR.min = '0'; inpR.max = '9'; inpR.step = '0.5';
    moduleGroup.classList.add('is-muted');
    helpMode.textContent = 'Averaging four component bands directly in 0.5-band increments.';
    helpMod.textContent = 'Component Bands apply after conversion; Reading module toggle only affects Raw Score (/40) mode.';
  }
}

function updateDisplay() {
  var feedbackNotes = [];
  var lCheck = mode === 'raw' ? validateRaw(inpL.value, 'Listening') : validateBand(inpL.value, 'Listening');
  var rCheck = mode === 'raw' ? validateRaw(inpR.value, 'Reading') : validateBand(inpR.value, 'Reading');
  var wCheck = validateBand(inpW.value, 'Writing');
  var sCheck = validateBand(inpS.value, 'Speaking');

  [
    ['card-listening', lCheck],
    ['card-reading', rCheck],
    ['card-writing', wCheck],
    ['card-speaking', sCheck]
  ].forEach(function(pair) {
    var card = document.getElementById(pair[0]);
    var note = pair[1].note;
    card.classList.toggle('has-warning', Boolean(note));
    if (note) feedbackNotes.push(note);
  });

  var fbEl = document.getElementById('out-input-feedback');
  if (feedbackNotes.length > 0) {
    fbEl.hidden = false;
    fbEl.textContent = feedbackNotes.join(' ');
  } else {
    fbEl.hidden = true;
    fbEl.textContent = '';
  }

  var lBand = mode === 'raw' ? lookup(lCheck.val, LISTENING_TABLE) : lCheck.val;
  var rBand = mode === 'raw'
    ? lookup(rCheck.val, moduleType === 'general-training' ? READING_GT_TABLE : READING_AC_TABLE)
    : rCheck.val;
  var wBand = wCheck.val;
  var sBand = sCheck.val;

  document.getElementById('chip-listening').textContent = 'Band ' + lBand.toFixed(1);
  document.getElementById('chip-reading').textContent = 'Band ' + rBand.toFixed(1);
  document.getElementById('chip-writing').textContent = 'Band ' + wBand.toFixed(1);
  document.getElementById('chip-speaking').textContent = 'Band ' + sBand.toFixed(1);

  document.getElementById('hint-listening').textContent = mode === 'raw'
    ? (lCheck.val + '/40 converts to Band ' + lBand.toFixed(1) + ' (identical for Academic & GT)')
    : 'Entered directly in 0.5-band steps';
  document.getElementById('hint-reading').textContent = mode === 'raw'
    ? ((moduleType === 'general-training' ? 'General Training ' : 'Academic ') + rCheck.val + '/40 converts to Band ' + rBand.toFixed(1))
    : 'Entered directly in 0.5-band steps';

  var mean = (lBand + rBand + wBand + sBand) / 4;
  var res = roundOverall(mean);
  document.getElementById('out-overall').textContent = res.overall.toFixed(1);
  document.getElementById('out-cefr').textContent = cefrLabel(res.overall);
  document.getElementById('out-mean').textContent = mean.toFixed(3);
  document.getElementById('out-rounding').textContent = res.rule;

  var targetEl = document.getElementById('out-target');
  var tKey = inpTarget.value;
  if (tKey === 'none') {
    targetEl.hidden = true;
  } else {
    var skills = [
      { name: 'Listening', val: lBand },
      { name: 'Reading', val: rBand },
      { name: 'Writing', val: wBand },
      { name: 'Speaking', val: sBand }
    ];
    function listBelow(floors) {
      return skills.filter(function(sk, idx) { return sk.val < floors[idx]; })
        .map(function(sk, idx) { return sk.name + ' (' + sk.val.toFixed(1) + ' < ' + floors[idx].toFixed(1) + ')'; });
    }
    var ok = false;
    var msg = '';
    if (tKey === 'uk-student') {
      var gapsUk = listBelow([6.0, 6.0, 6.0, 6.0]);
      ok = res.overall >= 6.5 && gapsUk.length === 0;
      msg = ok
        ? 'Meets illustrative UK Degree target (Overall ' + res.overall.toFixed(1) + ' >= 6.5 and all skills >= 6.0).'
        : 'Below illustrative UK Degree target (needs Overall >= 6.5 & all skills >= 6.0' + (gapsUk.length ? '; low: ' + gapsUk.join(', ') : '') + ').';
    } else if (tKey === 'canada-clb7') {
      var gapsC7 = listBelow([6.0, 6.0, 6.0, 6.0]);
      ok = gapsC7.length === 0;
      msg = ok
        ? 'Meets Canada CLB 7 minimum (6.0+ in every skill).'
        : 'Below Canada CLB 7 minimum (low: ' + gapsC7.join(', ') + ').';
    } else if (tKey === 'canada-clb9') {
      var gapsC9 = listBelow([8.0, 7.0, 7.0, 7.0]);
      ok = gapsC9.length === 0;
      msg = ok
        ? 'Meets Canada CLB 9 tier (L 8.0+, R/W/S 7.0+).'
        : 'Below Canada CLB 9 tier (low: ' + gapsC9.join(', ') + ').';
    } else if (tKey === 'aus-proficient') {
      var gapsAu = listBelow([7.0, 7.0, 7.0, 7.0]);
      ok = gapsAu.length === 0;
      msg = ok
        ? 'Meets Australia Proficient English benchmark (7.0+ in all 4 skills).'
        : 'Below Australia Proficient English benchmark (low: ' + gapsAu.join(', ') + ').';
    }
    targetEl.hidden = false;
    targetEl.className = 'target-status ' + (ok ? 'pass' : 'miss');
    targetEl.textContent = msg;
  }
}

document.querySelectorAll('[data-mode]').forEach(function(btn) {
  btn.addEventListener('click', function() {
    var nextMode = btn.getAttribute('data-mode');
    if (nextMode === mode) return;
    mode = nextMode;
    document.querySelectorAll('[data-mode]').forEach(function(b) {
      var act = b.getAttribute('data-mode') === mode;
      b.classList.toggle('active', act);
      b.setAttribute('aria-pressed', act ? 'true' : 'false');
    });
    if (mode === 'band') {
      var lRaw = validateRaw(inpL.value, 'Listening').val;
      var rRaw = validateRaw(inpR.value, 'Reading').val;
      inpL.value = lookup(lRaw, LISTENING_TABLE).toFixed(1);
      inpR.value = lookup(rRaw, moduleType === 'general-training' ? READING_GT_TABLE : READING_AC_TABLE).toFixed(1);
    } else {
      inpL.value = '32';
      inpR.value = '30';
    }
    syncInputAttributes();
    updateDisplay();
  });
});

document.querySelectorAll('[data-module]').forEach(function(btn) {
  btn.addEventListener('click', function() {
    var nextMod = btn.getAttribute('data-module');
    if (nextMod === moduleType) return;
    moduleType = nextMod;
    document.querySelectorAll('[data-module]').forEach(function(b) {
      var act = b.getAttribute('data-module') === moduleType;
      b.classList.toggle('active', act);
      b.setAttribute('aria-pressed', act ? 'true' : 'false');
    });
    syncInputAttributes();
    updateDisplay();
  });
});

[inpL, inpR, inpW, inpS, inpTarget].forEach(function(el) {
  el.addEventListener('input', updateDisplay);
  el.addEventListener('change', updateDisplay);
});

document.getElementById('ielts-reset-btn').addEventListener('click', function() {
  mode = 'raw';
  moduleType = 'academic';
  document.querySelectorAll('[data-mode]').forEach(function(b) {
    var act = b.getAttribute('data-mode') === 'raw';
    b.classList.toggle('active', act);
    b.setAttribute('aria-pressed', act ? 'true' : 'false');
  });
  document.querySelectorAll('[data-module]').forEach(function(b) {
    var act = b.getAttribute('data-module') === 'academic';
    b.classList.toggle('active', act);
    b.setAttribute('aria-pressed', act ? 'true' : 'false');
  });
  inpL.value = '32';
  inpR.value = '30';
  inpW.value = '6.5';
  inpS.value = '7.0';
  inpTarget.value = 'none';
  syncInputAttributes();
  updateDisplay();
});

syncInputAttributes();
updateDisplay();
`.trim();

  const timestamp = '2026-12-13T00:00:00.000Z';
  return {
    id: 'ielts-band-score-calculator',
    title: 'IELTS Band Score Calculator (Academic & General Training)',
    description:
      'Convert Listening and Reading raw scores (/40) or enter component bands directly to compute your estimated overall IELTS band using official .25/.75 rounding.',
    instructions:
      'Choose Raw Score (/40) mode to estimate Listening & Academic/General Reading bands, or Component Bands (0–9) to average four examiner/converted scores.',
    html,
    css,
    js,
    position: 'after-intro',
    isEnabled: true,
    createdAt: timestamp,
    updatedAt: timestamp
  };
}
