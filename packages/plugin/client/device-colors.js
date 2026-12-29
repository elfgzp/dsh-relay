// Paired light/dark shades keep the device hue legible on both sidebar themes.
const palette = [
  ['#be335c','#ff84a7'], ['#7641c5','#bc9afa'], ['#2464c8','#77b4ff'], ['#b64d0c','#ffa15b'],
  ['#08775e','#4ed6ac'], ['#087490','#57d5ef'], ['#896000','#e4c356'], ['#a32e9d','#ee98df'],
];

export function deviceColors(peers) {
  const colors = new Map();
  const used = new Set();
  // Resolve collisions in ID order, independent of local-first ranking, display
  // names, connection state, page order or the order in which peers replied.
  const ids = [...new Set(peers.map(p=>p.id))].sort();
  for (const id of ids) {
    let hash = 0;
    for (const ch of id) hash = (Math.imul(hash,31)+ch.codePointAt(0))>>>0;
    let light, dark;
    if (used.size < palette.length) {
      let slot = hash % palette.length;
      while (used.has(slot)) slot = (slot+1) % palette.length;
      used.add(slot);
      [light,dark] = palette[slot];
    } else {
      // Continue around the color wheel without cycling back through the palette.
      const hue = ((colors.size-palette.length)*137.508)%360;
      light = 'hsl('+hue+' 68% 37%)';
      dark = 'hsl('+hue+' 78% 71%)';
    }
    colors.set(id,{'--rm-light':light,'--rm-dark':dark});
  }
  return colors;
}
