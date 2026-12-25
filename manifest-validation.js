/* Shared manifest validation; no asset substitutions or writes. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.NPCManifestValidation = api;
})(typeof window === "object" ? window : globalThis, function () {
  const text = v => typeof v === "string" && v.trim().length > 0;
  const vector = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  const slots = new Set(["hand", "handL", "head", "back"]);
  const asset = v => typeof v === "string" && (/^https:\/\//i.test(v) || /^assets\/[\w./%-]+$/i.test(v)) && !v.split("/").includes("..");
  const checkTransform = (entry, errors, label) => {
    if (entry.scale != null && (!Number.isFinite(entry.scale) || entry.scale <= 0)) errors.push(label + ": scale must be positive and finite");
    for (const field of ["offset", "rotation"]) if (entry[field] != null && !vector(entry[field])) errors.push(label + ": " + field + " must be three finite numbers");
  };
  function validateRoster(data) {
    const errors = [], ids = new Set();
    if (!data || !/^https:\/\/.+\/$/i.test(data.assetBase || "")) errors.push("Missing HTTPS asset base");
    if (!Array.isArray(data?.characters) || !data.characters.length) return errors.concat("Roster empty or missing");
    for (const npc of data.characters) {
      if (!npc || !text(npc.id) || !text(npc.name)) { errors.push("NPC needs an ID and name"); continue; }
      if (ids.has(npc.id)) errors.push("Duplicate NPC: " + npc.id);
      ids.add(npc.id);
      for (const field of ["faceUrl", "outfitUrl", "accessoryGlb"]) if (npc[field] != null && npc[field] !== "" && !asset(npc[field])) errors.push(npc.id + ": invalid " + field);
    }
    return errors;
  }
  function validateAccessories(data, npcs) {
    const errors = [], ids = new Set(), keys = new Set(), roster = new Map(npcs.map(n => [n.id,n]));
    if (!Array.isArray(data?.accessories)) return ["Missing accessories array"];
    for (const a of data.accessories) {
      if (!a || !text(a.id)) { errors.push("Accessory needs an ID"); continue; }
      if (ids.has(a.id)) errors.push("Duplicate accessory ID: " + a.id);
      ids.add(a.id);
      if (!roster.has(a.npc)) errors.push(a.id + ": unknown NPC " + a.npc);
      if (!slots.has(a.slot)) errors.push(a.id + ": invalid slot " + a.slot);
      const key = a.npc + "/" + a.slot;
      if (keys.has(key)) errors.push("Duplicate accessory slot: " + key);
      keys.add(key);
      if (!asset(a.file) || !/\.glb(?:\?.*)?$/i.test(a.file)) errors.push(a.id + ": invalid GLB path");
      const npc = roster.get(a.npc);
      if (npc && a.slot === "hand" && npc.accessoryGlb !== a.file) errors.push(a.id + ": hand GLB differs from roster");
      checkTransform(a, errors, a.id);
    }
    return errors;
  }
  function validateOverrides(overrides, accessories) {
    const errors = [], seen = new Set(), byId = new Map(accessories.map(a => [a.id,a]));
    const same = (a,b) => Array.isArray(a) ? vector(b) && a.every((x,i)=>Math.abs(x-b[i])<1e-8) : Number.isFinite(a) && Math.abs(a-b)<1e-8;
    for (const change of overrides) {
      const entry = byId.get(change.id);
      if (!entry || change.npc !== entry.npc || change.slot !== entry.slot) { errors.push(change.id + ": missing or changed assignment"); continue; }
      if (seen.has(change.id)) errors.push(change.id + ": duplicate edit");
      seen.add(change.id);
      checkTransform(change, errors, change.id);
      for (const [field, was, fallback] of [["scale","wasScale",1],["offset","wasOffset",[0,0,0]],["rotation","wasRotation",[0,0,0]]]) {
        if (Object.prototype.hasOwnProperty.call(change,field) && (change[field] == null || !same(change[was],entry[field] ?? fallback))) errors.push(change.id + ": stale or missing " + field + " baseline");
      }
    }
    return errors;
  }
  return {validateRoster,validateAccessories,validateOverrides};
});
