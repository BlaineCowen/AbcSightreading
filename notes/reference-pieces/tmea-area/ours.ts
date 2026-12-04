// Our TMEA Level IV Soprano in the format of melodies.abc (L:1/8, letters only), ties merged and counted.
import { createNewSr } from "../../../src/lib/generateUnison";
import { tmeaPartLevel, tmeaGenerationParams } from "../../../src/lib/tmea-presets";
const N = Number(process.env.N ?? 15);
const l = tmeaPartLevel(Number(process.env.LEVEL ?? 4), "Soprano");
let ties = 0, ex = 0;
const out: string[] = [];
for (const key of l.keys) for (const meter of ["4/4", "3/4"]) for (let i = 0; i < N; i++) {
  const s = { log: console.log, warn: console.warn }; Object.assign(console, { log() {}, warn() {} });
  let abc = ""; try { abc = String((createNewSr(tmeaGenerationParams(l, { key, meter }) as any)[0])); } catch { continue; } finally { Object.assign(console, s); }
  ex++;
  const body = abc.split("\n").filter((x) => !/^[A-Za-z%]:|^%|^w:/.test(x) && x.trim()).join(" ").replace(/"[^"]*"/g, "").replace(/![^!]*!/g, "");
  const bars = body.split("|").map((b) => b.trim()).filter((b) => b && b !== "]");
  let carry = false;
  const conv = bars.map((b) => {
    const toks = b.match(/[\^_=]*[A-Ga-gz][,']*\d+-?/g) ?? [];
    const res: string[] = [];
    for (const t of toks) {
      const m = t.match(/[\^_=]*([A-Ga-gz][,']*)(\d+)(-?)/)!;
      const d = Number(m[2]) / 4; // 32nds -> eighths
      const dur = Number.isInteger(d) ? String(d) : d === 0.5 ? "/2" : `${d * 2}/2`;
      if (carry) { res.push(`(tie)${m[1]}${dur}`); ties++; } else res.push(`${m[1]}${dur}`);
      carry = m[3] === "-";
    }
    return res.join(" ");
  });
  out.push(`gen${ex}|${key}|${meter}|${conv.join(" | ")}`);
}
console.log(out.join("\n"));
console.error(`ties ${ties} in ${ex}`);
