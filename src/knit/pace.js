// How sharp the picture is while it moves. Each phone finds its own level: it starts high, goes down when frames come late, and
// tries the better one again after a time. So a slow second (a call, a heavy page) does not make the picture coarse for good.
// The still picture has as many pixels as the screen and the finest stitches. A moving one with them takes too long.
// px: pixels for one point of the screen, each with four samples (engine/live.js). hair 2: all hairs, 1: only the skins, 0: none.
// few: loose hairs only at the edges. bias, cast: simpler stitches in the picture and in the shadow.
export const LEVELS = [
  { px: 2, hair: 2, few: true, bias: 1, cast: 2 },
  { px: 2, hair: 0, few: true, bias: 1, cast: 2 },
  { px: 1.5, hair: 0, few: true, bias: 1, cast: 2 },
];
const FRAME = 1000 / 60;
const LOOK = 10; // frames before it decides
const LATE = 1.25; // a frame that takes this many times the usual time is late
const LOST = 2.5; // so many pictures too few in that time: too slow. A late frame with an early one after it loses none
const WARM = 2; // the first frames of a turn: the graphics card wakes up, so they say nothing
const GOOD = 60; // good frames before it tries one level up
const LONG = 1920; // the most of them, when that level was too slow each time
const DEAD = { ms: 60, frames: 40 }; // so many frames in a row this slow, at the lowest level: this phone cannot do it

// start: the level that this phone had last time for this item.
export function createPace(start = 0) {
  let level = Math.min(start, LEVELS.length - 1);
  let usual = FRAME; // the time of one frame when all is well
  let last = [];
  let good = 0;
  let wait = GOOD; // so many good frames until it tries the next level up. Two times as many after each try that fails
  let warm = WARM;
  let tried = false; // it went up to this level to try it
  let dead = 0;
  let from = null; // the level and the time before it went down
  const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
  const go = (l) => {
    tried = l < level;
    level = l;
    last = [];
    good = 0;
    warm = WARM;
  };
  // ms: the time since the picture before, while something moves.
  function frame(ms) {
    if (warm > 0) return void warm--;
    if (ms > 250) return void (last = []); // a pause, not a slow frame
    last.push(ms);
    dead = ms > DEAD.ms && level === LEVELS.length - 1 ? dead + 1 : 0;
    if (ms < usual * LATE) good++;
    if (last.length < LOOK) return;
    const lost = last.reduce((a, x) => a + Math.min(2, x / usual) - 1, 0);
    const now = median(last);
    if (now < usual * 0.75 && usual > FRAME) {
      usual = Math.max(FRAME, now); // the screen is fast again
      return void (last = []);
    }
    last = last.slice(-LOOK + 1);
    if (lost > LOST) {
      from ||= { level, now };
      if (level < LEVELS.length - 1) {
        if (tried) wait = Math.min(LONG, wait * 2);
        return void go(level + 1);
      }
      // The lowest level is not faster: the screen itself is slow (Low Power Mode holds it at 30). So be beautiful again.
      if (now > from.now * 0.85 && now < 40) {
        usual = now;
        go(from.level);
      }
      from = null;
    } else if (good > wait) {
      from = null;
      if (level) go(level - 1);
      good = 0;
    }
  }
  // Something starts to move after a rest.
  function begin() {
    last = [];
    warm = WARM;
  }
  // Too slow for any level, and not only for a second: the user gets still pictures.
  const weak = () => dead >= DEAD.frames;
  return { frame, begin, weak, get level() { return level; }, get quality() { return LEVELS[level]; } };
}
