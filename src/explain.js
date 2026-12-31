// Plain-English explainers for each value on the recipe card, in a few short sentences.
// test/explain.test.js compares the numbers in "Depth of shade" and "Notebook or precise" with the method.
export const EXPLAIN = {
  hex: { title: 'HEX', body: ['The color as a six-character code, like a name tag for one exact color.', 'Paste it into any design app or website to get the same color back.'] },
  rgb: { title: 'RGB', body: ['How much red, green and blue light a screen mixes, each from 0 to 255.', 'It is how your phone shows the color, not how dye works on wool.'] },
  hsl: { title: 'HSL', body: ['Hue is where the color sits on the color wheel. Saturation is how vivid it is, and lightness is how pale or deep.', 'The method reads S and L from here: lightness sets the dye load, saturation scales it.'] },
  hsv: { title: 'HSV', body: ['Another way to say hue, vividness and brightness, used by many color pickers.', 'Value is how bright the color is at its strongest. It does not change the recipe.'] },
  cmyk: { title: 'CMYK', body: ['Cyan, magenta, yellow and black, the four inks a printer mixes.', 'The method uses these as dye shares: each number becomes the part of the pot for that jar.'] },
  lab: { title: 'CIELAB', body: ['L is lightness from 0 to 100. A runs from green to red and B from blue to yellow.', 'It is built to match how eyes see, so the app uses it to judge how close two colors look.'] },
  lch: { title: 'LCh', body: ['The same as CIELAB, said as lightness, chroma and hue angle.', 'Chroma is how strong the color is. A low chroma means a soft, greyed color.'] },
  name: { title: 'Nearest name', body: ['The closest common color name, so you can talk about it.', 'The words after it say how close the name really is.'] },
  yarn: { title: 'Yarn weight', body: ['The dry weight of the yarn you will dye, in grams.', 'All dye amounts scale with it, so weigh the skein before you start.'] },
  dos: { title: 'Depth of shade', body: ['How strong the color gets: go higher for deeper colors and lower for pastels.', 'Only black gets the full 1 g of dye for 100 g of yarn at 1%. The method takes less for lighter and softer colors, so coral gets 0.30 g.', 'Dye makers count the dye in the pot, so compare their charts with the dye grams in the recipe.'] },
  stock: { title: 'Stock solution', body: ['Dye powder dissolved in water so small amounts are easy to measure. 1% stock is 1 g of powder in 100 g of solution.', 'The recipe gives grams of stock to pour, and the dye grams inside it.'] },
  rounding: { title: 'Notebook or precise', body: ['Notebook cuts each dye percent down to a whole number, as in a calculation by hand: #FF6F61 gives 14 g and 16 g.', 'Precise keeps every decimal. With 100 g of yarn at 1%, that changes a dye by up to about 2 g of 1% stock, and usually much less.', 'More yarn or a deeper shade makes the difference larger.'] },
  de: { title: 'Color difference', body: ['A score for how different two colors look, called delta E (ΔE 2000).', 'Under 2 most people cannot tell them apart. Over 10 it is a different shade.', 'The predicted result is an estimate, so dye a test skein when it is not close.'] },
  conf: { title: 'Light check', body: ['Room light tints every photo. With a white card in the frame the app removes that tint.', 'Without a card it guesses the light, so the color is marked approximate.'] },
  fiber: { title: 'Which yarn takes acid dye', body: ['Acid dye bonds with animal fibers like wool, merino, alpaca, mohair and silk. Nylon takes it too.', 'Cotton, linen, hemp, bamboo viscose, acrylic and polyester do not. In a blend those parts stay pale, so the yarn comes out lighter and speckled (heathered).', 'Superwash wool and nylon grab the dye very fast. Add it slowly and keep stirring for an even color.'] },
  colorway: { title: 'Colorway styles', body: ['Solid is one even color. Semi-solid (tonal) and kettle use one color in lighter and deeper tones.', 'Gradient, variegated, space-dyed and self-striping place several colors along the yarn: a long flow, short repeats, sections, or repeats long enough to knit as stripes.', 'Speckled puts dots of color on a base. Heather or marled twists strands of different colors together.', 'Each color is its own dye pot: its share of the yarn and its own depth of shade set the grams.'] },
  pinch: { title: 'A pinch', body: ['This dye is less than 5% of the pot, so it changes the color very little.', 'Add it for an exact match, or skip it if you do not have that jar.'] },
};

// The words on the two rounding chips, also for the fold line and the explainer.
export const roundingName = (settings) => (settings.rounding === 'precise' ? 'precise' : 'notebook');
