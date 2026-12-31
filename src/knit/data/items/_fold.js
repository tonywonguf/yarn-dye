// Folds a flat cloth over a line. The line is `line` cm from the middle in the direction `angle`, and the cloth goes
// around a soft roll. Gives (x, y) -> [x, y, height].
export const foldOver = (angle, line, roll) => {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return (x, y) => {
    const d = x * c + y * s - line;
    const a = Math.min(Math.PI, Math.max(0, d) / roll);
    const back = Math.max(0, d - Math.PI * roll);
    const on = Math.min(d, 0) + roll * Math.sin(a) - back - d;
    return [x + c * on, y + s * on, roll * (1 - Math.cos(a)) + back * 0.045];
  };
};
