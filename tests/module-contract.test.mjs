import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("session awards list every recipient, including unchanged totals", async () => {
  const source = await readFile(new URL("scripts/hero-bonus-points.js", root), "utf8");
  const body = source.split("static async #sessionStart() {")[1].split("\n  static #toggleCustomAll")[0].replace(/\n  }\s*$/, "");
  const run = new Function("pointMode", "partyMembers", "pointCap", "mythicResource", "game", "announce", "ui", `return async function() { ${body} }`);
  for (const mode of ["hero", "mythic"]) {
    const updates = [];
    const actors = [
      { id: "a", name: "Cassia", system: { resources: { heroPoints: { value: 1 }, mythicPoints: { value: 3 } } }, update: async (v) => updates.push(v) },
      { id: "b", name: "Jade", system: { resources: { heroPoints: { value: 0 }, mythicPoints: { value: 0 } } }, update: async (v) => updates.push(v) }
    ];
    let message = "";
    const action = run(() => mode, () => actors, () => 3, a => a.system.resources.mythicPoints, { actors: { get: id => actors.find(a => a.id === id) } }, async text => { message = text; }, {});
    await action.call({ element: { querySelector: () => ({ value: "b" }) }, render() {} });
    assert.match(message, new RegExp(`Cassia \\(${mode === "hero" ? 1 : 3}\\)`));
    assert.match(message, new RegExp(`Jade \\(${mode === "hero" ? 2 : 3}\\)`));
    assert.equal(updates.length, 1);
  }
});

test("bonus dice announce explicit selections even when already held", async () => {
  const source = await readFile(new URL("scripts/hero-bonus-points.js", root), "utf8");
  const body = source.split("static async #applyBonusDice() {")[1].split("\n  static async #awardMidGameBreak")[0].replace(/\n  }\s*$/, "");
  const run = new Function("game", "heldDie", "DIE_SIZES", "MODULE_ID", "announce", "ui", `return async function() { ${body} }`);
  const updates = [];
  const actors = [{ id: "a", name: "Cassia", die: 6, setFlag: async (...args) => updates.push(args) }, { id: "b", name: "Jade", die: 0, setFlag: async (...args) => updates.push(args) }, { id: "c", name: "Olivia", die: 8, unsetFlag: async (...args) => updates.push(args) }, { id: "d", name: "Dorrik", die: 0 }];
  const rows = [["a", "6"], ["b", "8"], ["c", "clear"], ["d", "clear"]].map(([id, value]) => ({ dataset: { actorId: id }, querySelector: () => ({ value }) }));
  let message = "";
  const action = run({ actors: { get: id => actors.find(a => a.id === id) } }, a => a?.die, [4, 6, 8, 10, 12], "module", async text => { message = text; }, {});
  await action.call({ element: { querySelectorAll: () => rows }, render() {} });
  assert.match(message, /Cassia \(d6\)/);
  assert.match(message, /Jade \(d8\)/);
  assert.match(message, /Olivia \(cleared\)/);
  assert.doesNotMatch(message, /Dorrik/);
  assert.equal(updates.length, 2);
});

test("manifest targets Foundry V14 and both supported systems", async () => {
  const manifest = JSON.parse(await readFile(new URL("module.json", root), "utf8"));
  assert.equal(manifest.id, "hero-bonus-points");
  assert.equal(manifest.title, "Lex's Variant Rules");
  assert.equal(manifest.compatibility.minimum, "14.365");
  assert.equal(manifest.compatibility.verified, "14.370");
  assert.deepEqual(manifest.relationships.systems.map((system) => system.id), ["pf2e", "sf2e"]);
});

test("award panel exposes the required GM workflows", async () => {
  const source = await readFile(new URL("scripts/hero-bonus-points.js", root), "utf8");
  const template = await readFile(new URL("templates/award-panel.hbs", root), "utf8");
  for (const action of ["session-start", "custom-add", "award-mid-game-break", "apply-bonus-dice"]) {
    assert.match(source, new RegExp(`"${action}"`));
  }
  assert.match(source, /Math\.min\(maximum, Math\.max\(minimum, value\)\)/);
  assert.match(source, /function pointMode/);
  assert.match(source, /function pointCap/);
  assert.match(source, /function refreshCustomAddPreview/);
  assert.match(source, /bonusDie === "clear"/);
  assert.match(source, /Session start \$\{label\}/);
  assert.match(source, /Custom \$\{label\} award/);
  assert.match(template, /Session Start/);
  assert.match(template, /Custom Add/);
  assert.match(template, /Mid-Game Break/);
  assert.match(template, /Bonus Dice/);
  assert.match(template, /Session MVP/);
  assert.match(template, /All PCs/);
  assert.doesNotMatch(source, /actor\.sheet\?\.render/);
});

test("variant settings retain bonus-die state and add only requested PF2e content", async () => {
  const source = await readFile(new URL("scripts/hero-bonus-points.js", root), "utf8");
  assert.match(source, /"bonusDice"/);
  assert.match(source, /"dynamicStride"/);
  assert.match(source, /"midGameBreakHeroPoints"/);
  assert.match(source, /async function ensureDynamicStride/);
  assert.match(source, /game\.items\.some\(isDynamicStride\)/);
  assert.match(source, /Item\.create\(/);
});

test("Critical Initiative uses named effects and combat turn boundaries", async () => {
  const source = await readFile(new URL("scripts/hero-bonus-points.js", root), "utf8");
  assert.match(source, /"Critical Initiative Success"/);
  assert.match(source, /"Critical Initiative Failure"/);
  assert.match(source, /Compendium\.pf2e\.conditionitems\.Item\.nlCjDvLMf2EkV2dl/);
  assert.match(source, /Compendium\.pf2e\.conditionitems\.Item\.AJh5ex99aV6VTggg/);
  assert.match(source, /async function criticalConditionSource/);
  assert.match(source, /nativeCondition\.toObject\(\)/);
  assert.doesNotMatch(source, /key: "GrantItem"/);
  assert.match(source, /async function removeLegacyCriticalInitiativeEffects/);
  assert.match(source, /item\.type === "effect" && item\.getFlag\(MODULE_ID, CRITICAL_INITIATIVE_FLAG\)/);
  assert.match(source, /Hooks\.on\("createChatMessage"/);
  assert.match(source, /Hooks\.on\("updateCombatant"/);
  assert.match(source, /Hooks\.on\("updateCombat"/);
  assert.match(source, /state\.kind === "failure" && current\?\.id === combatant\.id/);
  assert.match(source, /state\.kind === "success" && state\.started && current\?\.id !== combatant\.id/);
});

test("Oracular Warning uses native PF2e effects for nearby non-deafened allies", async () => {
  const source = await readFile(new URL("scripts/hero-bonus-points.js", root), "utf8");
  assert.match(source, /"oracularWarning"/);
  assert.match(source, /Compendium\.pf2e\.feat-effects\.Item\.7XxZ4YJ6c97D9Fc9/);
  assert.match(source, /Compendium\.pf2e\.feat-effects\.Item\.ETZHTCjlOUHHSE0Z/);
  assert.match(source, /function hasOracularWarning/);
  assert.match(source, /token\?\.actor\?\.type === "character"/);
  assert.match(source, /function isDeafened/);
  assert.match(source, /canvas\.grid\.measurePath/);
  assert.match(source, /key: "TempHP"/);
  assert.match(source, /removeAfterRoll: true/);
  assert.match(source, /type: "status"/);
  assert.match(source, /Hooks\.on\("createCombat"/);
  assert.match(source, /Hooks\.on\("createCombatant"/);
});

test("Retributive Strike validates targets, uses the native resistance effect, and resolves the triggering damage", async () => {
  const source = await readFile(new URL("scripts/hero-bonus-points.js", root), "utf8");
  assert.match(source, /"retributiveStrike"/);
  assert.match(source, /Compendium\.pf2e\.feat-effects\.Item\.DawVHfoPKbPJsz4k/);
  assert.match(source, /function retributiveValidation/);
  assert.match(source, /championAuraRadius/);
  assert.match(source, /function triggeringDamageMessage/);
  assert.match(source, /await ally\.actor\.applyDamage/);
  assert.match(source, /await effect\?\.delete\(\)/);
  assert.match(source, /strike\.variants\[0\]\.roll\(\{ target: enemy \}\)/);
  assert.match(source, /game\.socket\.on\(RETRIBUTIVE_STRIKE_SOCKET/);
  assert.doesNotMatch(source, /timestamp\s*\?\?\s*0\)\s*<\s*60_000/);
});

test("mid-game Hero Point awards are deliberate and available during Break Time", async () => {
  const source = await readFile(new URL("scripts/hero-bonus-points.js", root), "utf8");
  assert.match(source, /async function awardMidGameBreakHeroPoints/);
  assert.match(source, /Award HP/);
  assert.match(source, /data-tooltip", "Award Mid-Game Hero Points/);
  assert.match(source, /game\.BreakTime\.showApp/);
  assert.match(source, /app\.addEventListener\("render"/);
});

test("bonus die uses a guarded PF2e card-rebuild compatibility path", async () => {
  const source = await readFile(new URL("scripts/hero-bonus-points.js", root), "utf8");
  assert.match(source, /Add Bonus Die to Roll/);
  assert.match(source, /game\.pf2e\?\.Check/);
  assert.match(source, /foldBonusIntoCheck/);
  assert.match(source, /could not fold bonus die into check/);
  assert.match(source, /"flags\.pf2e\.modifiers": modifiers/);
});

test("held bonus dice use a compact, legible badge beside Hero Points", async () => {
  const source = await readFile(new URL("scripts/hero-bonus-points.js", root), "utf8");
  assert.match(source, /badge\.textContent = `d\$\{die\}`/);
  assert.match(source, /Bonus d\$\{die\}\. Add it to an eligible d20 roll\./);
  assert.match(source, /data-resource="mythic-points"/);
  assert.match(source, /anchor\.insertAdjacentElement\("afterend", readout\)/);
});

test("Recall Knowledge uses scene-aware v14 token targeting and the GM review queue", async () => {
  const source = await readFile(new URL("scripts/hero-bonus-points.js", root), "utf8");
  assert.match(source, /"recallKnowledgeExcludeIncapacitated"/);
  assert.match(source, /"recallKnowledgeQueue"/);
  assert.match(source, /"recallKnowledgeRequests"/);
  assert.match(source, /XDY DO_NOT_IMPORT Recall_Knowledge/);
  assert.match(source, /class RecallKnowledgeQueue/);
  assert.match(source, /token\.actor\?\.isOwner/);
  assert.match(source, /\["dead", "unconscious"\]/);
  assert.match(source, /canvas\.tokens\.setTargets\(target \? \[target\.id\] : \[\], \{ mode: "replace" \}\)/);
  assert.match(source, /game\.user\.setFlag\(MODULE_ID, RECALL_KNOWLEDGE_USER_QUEUE_FLAG/);
  assert.match(source, /Hooks\.on\("updateUser"/);
  assert.doesNotMatch(source, /game\.user\.updateTokenTargets/);
});

test("Recall Knowledge batches Bestiary Tracker reveals without exposing numeric saves", async () => {
  const source = await readFile(new URL("scripts/hero-bonus-points.js", root), "utf8");
  const template = await readFile(new URL("templates/recall-knowledge-queue.hbs", root), "utf8");
  assert.match(source, /BESTIARY_TRACKER_MODULE_ID = "pf2e-bestiary-tracking"/);
  assert.match(source, /function bestiaryTrackerReadiness/);
  assert.match(source, /properties\?\.saves === true/);
  assert.match(source, /settings\?\.simpleSaves === true/);
  assert.match(source, /function saveRelativeDescription/);
  assert.match(source, /function applyRecallKnowledgeTrackerReveals/);
  assert.match(source, /await page\.update\(update\)/);
  assert.match(source, /await ChatMessage\.create/);
  assert.match(template, /Critical Success — choose 2/);
  assert.match(template, /Post revealed facts to public chat/);
  assert.match(template, /Already revealed/);
  assert.doesNotMatch(template, /\+\{\{.*save.*value/i);
});

test("Careful Consumption intercepts only Toolbelt healing-consumable uses", async () => {
  const source = await readFile(new URL("scripts/hero-bonus-points.js", root), "utf8");
  assert.match(source, /pf2e-toolbelt\.preUsePhysicalItem/);
  assert.match(source, /damage\?\.kind === "healing"/);
  assert.match(source, /labelCarefulConsumption/);
  assert.match(source, /PF2E\.ActionsNumber\.Two/);
  assert.match(source, /label: "Careful Consumption"/);
  assert.match(source, /evaluate\(\{ maximize: true \}\)/);
  assert.match(source, /Regular Consumption/);
  assert.match(source, /"system\.uses\.value": Math\.max\(uses\.value - 1, 0\)/);
});
