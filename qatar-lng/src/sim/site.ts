/**
 * Fixed points of the terminal that the process model, the pipe routes and
 * the scene all share. Plant coordinates: x east, y up, z south, site grade
 * at y = 0.
 */
export const SITE = {
  /** Still-water level. */
  seaY: -3,
  /** Crest of the shore protection. Everything south of it is water. */
  shoreZ: 228,
  /** LNG storage tanks: centres along x, and their common z. */
  tankX: [-70, 22, 114] as const,
  tankZ: 162,
  tankR: 36,
  tankWall: 38,
  /** Jetty: centre line of the trestle, deck level, centre of the loading platform, and the berth line. */
  jettyX: 206,
  deckY: 4,
  headZ: 324,
  berthZ: 364,
  /** Site fence. */
  fence: { x0: -142, x1: 284, z0: -92, z1: 221 },
}
