/* =========================================================================
 *  names.js — procedural naming for systems, planets, species, minerals.
 *  Syllable pools per "culture" so different regions of the galaxy feel
 *  linguistically distinct.
 * ========================================================================= */
(function (SW) {
  "use strict";

  const CULTURES = {
    flowing: {
      start: ["A", "E", "I", "O", "U", "Ae", "Io", "Ei", "Ou", "Ya", "Na", "Le", "Mi", "Sa", "Vi", "Lu", "Re", "Ta"],
      mid: ["la", "ri", "na", "mi", "sa", "ve", "lo", "ra", "ni", "ta", "li", "ma", "se", "no", "vi", "re", "ki", "ne"],
      end: ["a", "ia", "is", "us", "os", "e", "ea", "on", "ar", "or", "ys", "el", "an", "en", "ia Prime"],
    },
    harsh: {
      start: ["Kr", "Vr", "Dr", "Gr", "Thr", "Zk", "Kh", "Gh", "Vok", "Rag", "Dus", "Mor", "Bal", "Tor", "Skar"],
      mid: ["ak", "og", "ur", "ok", "az", "ig", "ug", "ar", "od", "ex", "ax", "un", "or"],
      end: ["th", "k", "g", "x", "z", "d", "gar", "goth", "mar", "dan", "tek", "grad"],
    },
    ancient: {
      start: ["Xel", "Qua", "Zin", "Ophi", "Aster", "Nyx", "Ere", "Ux", "Ilm", "Ost", "Ymir", "Cael", "Umbra", "Vela"],
      mid: ["thi", "quo", "xa", "phi", "zo", "ri", "chi", "the", "nou", "sha"],
      end: ["os", "ion", "eus", "ith", "oth", "ux", "ax", "um", "is", "ael", "yr"],
    },
    trade: {
      start: ["New ", "Port ", "Hub ", "Cor", "Mer", "Sol", "Ven", "Ferro", "Auri", "Lux", "Cash", "Gil", "Ost"],
      mid: ["can", "til", "den", "mar", "ven", "port", "band", "well"],
      end: ["a", "o", "is", "ia", "us", " Reach", " Landing", " Exchange", "town"],
    },
  };

  const GREEK = ["Alpha", "Beta", "Gamma", "Delta", "Epsilon", "Zeta", "Eta", "Theta", "Iota", "Kappa", "Lambda", "Sigma", "Tau", "Omega"];
  const MINERAL_PRE = ["Ferro", "Chryso", "Pyro", "Cryo", "Helio", "Litho", "Aero", "Hydro", "Necro", "Xeno", "Astro", "Geo", "Chromo", "Magno"];
  const MINERAL_END = ["lite", "ite", "ium", "ide", "ase", "ine", "yte", "ore", "crystal", "glass"];

  function word(rng, culture, syl) {
    const c = CULTURES[culture] || CULTURES.flowing;
    let s = rng.pick(c.start);
    const n = syl !== undefined ? syl : rng.int(0, 2);
    for (let i = 0; i < n; i++) s += rng.pick(c.mid);
    s += rng.pick(c.end);
    return s;
  }

  SW.Names = {
    culture(rng) { return rng.pick(Object.keys(CULTURES)); },
    system(rng, culture) {
      let n = word(rng, culture || "flowing", rng.int(0, 1));
      if (rng.chance(0.25)) n += " " + rng.pick(GREEK);
      if (rng.chance(0.18)) n += "-" + rng.int(1, 99);
      return n;
    },
    planet(rng, culture) {
      let n = word(rng, culture || "flowing", rng.int(0, 2));
      if (rng.chance(0.2)) n += " " + rng.pick(["Prime", "Minor", "Major", "II", "III", "IV", "V", "IX", "XI", "XVI"]);
      return n;
    },
    moon(rng, culture) { return word(rng, culture || "flowing", 0); },
    creature(rng, culture) {
      let n = word(rng, culture || "flowing", rng.int(0, 1));
      return n + " " + word(rng, "ancient", 0);
    },
    plant(rng, culture) {
      return word(rng, culture || "flowing", 0) + " " + rng.pick(["Bloom", "Frond", "Stalk", "Root", "Cap", "Bulb", "Reed", "Vine", "Spire", "Weed", "Bell", "Fan"]);
    },
    mineral(rng) { return rng.pick(MINERAL_PRE) + rng.pick(MINERAL_END); },
    station(rng, culture) {
      return word(rng, culture || "trade", rng.int(0, 1)) + " " + rng.pick(["Station", "Terminal", "Anchorage", "Beacon", "Gate", "Haven", "Depot", "Spire"]);
    },
    npc(rng, culture) {
      return word(rng, culture || "harsh", rng.int(0, 1)) + " " + word(rng, culture || "harsh", 0);
    },
  };
})(window.SW = window.SW || {});
