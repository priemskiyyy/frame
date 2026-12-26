/** The client of Home Tiles, as its package exports it. */
export type HomeTiles = {
  /** False on a device without a home screen of ours, such as the web. */
  isSupported: () => boolean;
  /**
   * Stores the lines of a tile and draws it. Resolves with the number of tiles
   * of this kind on the home screen. Rejects when the device could not store
   * or could not draw them.
   */
  write: (kind: string, lines: string[]) => Promise<number>;
  /** Draws the tiles of this kind again with what is stored. */
  redraw: (kind: string) => void;
};
