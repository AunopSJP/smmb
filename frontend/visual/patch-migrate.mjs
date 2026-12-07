import { readFileSync, writeFileSync } from 'node:fs';
let s = readFileSync('visual/migrate.mjs', 'utf8');
const rep = (a, b) => { if (!s.includes(a)) throw new Error('missing: ' + a.slice(0, 60)); s = s.replace(a, b); };
rep("return out.filter((c) => !usedClassTokens.has(c));", "return out;");
rep("      let conflict = false, conflictText = '';\n      for (const u of users) {", "      let conflict = false, conflictText = '', lower = false, higher = false;\n      for (const u of users) {");
rep("          if (cmp(r.spec, ours) <= 0) { conflict = true; conflictText = r.text; break; }\n        }\n        if (conflict) break;\n      }\n      if (conflict) {",
    "          if (cmp(r.spec, ours) <= 0) { lower = true; conflictText = r.text; } else higher = true;\n        }\n      }\n      // เดิมกฎนี้ชนะกฎ specificity ต่ำกว่า: ถ้าไม่มีกฎ specificity สูงกว่าที่ตั้ง property เดียวกัน ใช้ utility แบบ ! (important) ให้ผลเท่าเดิม\n      conflict = lower && higher;\n      const bang = lower && !higher;\n      if (conflict) {");
rep("      done.push(d);\n    }", "      done.push(Object.assign(d, { __bang: bang }));\n    }");
rep("      for (const c of candidates(d.prop, d.value)) {\n        if (await verify(c, d.prop, d.value)) { chosen = c; break; }\n      }",
    "      for (const c0 of candidates(d.prop, d.value)) {\n        const c = d.__bang ? c0 + '!' : c0;\n        if (await verify(c, d.prop, d.value)) { chosen = c; break; }\n      }");
s = s.replace(/if \(WRITE\) writeFileSync\('visual\/\.theme\.css'[^\n]*\n/, '');
s = s.replace(/if \(WRITE\) writeFileSync\('visual\/\.migrated-classes\.txt'[^\n]*\n/, '');
writeFileSync('visual/migrate.mjs', s);
console.log('patched');
