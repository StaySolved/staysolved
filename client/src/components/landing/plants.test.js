// client/src/components/landing/plants.test.js
// The pictures plants.js names are on disk: a plant whose folder exists under
// client/public/demo holds every picture the landing page asks for, at the size plants.js
// says (the page keeps that much room for it before it loads).

import fs from 'node:fs';
import path from 'node:path';

import { LANDING_SCREENS } from './content';
import { DEMO_PLANTS } from './plants';

const PUBLIC = path.resolve(__dirname, '../../../public');

/** A JPEG's size in pixels, read from its frame header */
function sizeOf(file) {
  const bytes = fs.readFileSync(file);
  let at = 2;
  while (at < bytes.length) {
    const marker = bytes[at + 1];
    // A start-of-frame marker (not the Huffman, arithmetic or JPEG-extension tables beside them)
    if (bytes[at] === 0xff && marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { width: bytes.readUInt16BE(at + 7), height: bytes.readUInt16BE(at + 5) };
    }
    at += 2 + bytes.readUInt16BE(at + 2);
  }
  return null;
}

const folderOf = plant => path.join(PUBLIC, plant.screens.folder);
const onDisk = DEMO_PLANTS.filter(plant => fs.existsSync(folderOf(plant)));

describe('each demo plant\'s pictures', () => {
  test('are named for every plant, one for each of the landing page\'s screens', () => {
    DEMO_PLANTS.forEach((plant) => {
      expect(plant.screens.folder).toBe(`/demo/${plant.key}`);
      expect(Object.keys(plant.screens.shots)).toEqual(LANDING_SCREENS);
    });
  });

  test('are in the plant\'s folder, where the folder exists', () => {
    // The first plant's pictures always ship: without them the check below checks nothing
    expect(onDisk.map(plant => plant.key)).toContain(DEMO_PLANTS[0].key);
    const missing = onDisk.flatMap(plant => Object.values(plant.screens.shots)
      .map(shot => path.join(plant.screens.folder, shot.file))
      .filter(file => !fs.existsSync(path.join(PUBLIC, file))));
    expect(missing).toEqual([]);
  });

  test('are the size plants.js says', () => {
    const wrong = onDisk.flatMap(plant => Object.values(plant.screens.shots)
      .map(shot => ({ shot, file: path.join(folderOf(plant), shot.file) }))
      .filter(({ file }) => fs.existsSync(file))
      .map(({ shot, file }) => ({ file: path.relative(PUBLIC, file), says: `${shot.width}x${shot.height}`, is: Object.values(sizeOf(file) || {}).join('x') }))
      .filter(({ says, is }) => says !== is));
    expect(wrong).toEqual([]);
  });
});
